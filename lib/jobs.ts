import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, writeFile, rm, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { buildFilter, type Settings } from "./filters";

export const MAX_BYTES = 100 * 1024 * 1024;
export const MAX_SECONDS = 15 * 60;
const FORMATS =
  "mov,mp3,wav,matroska,webm,ogg,flac,aac,aiff,avi,asf,mpeg,mpegts,amr,ac3";
const TTL = 60 * 60 * 1000;
const ROOT = process.env.CLEAN_TEMP_DIR || path.join(tmpdir(), "iloveclean");
export type Job = {
  id: string;
  state: "processing" | "done" | "error";
  progress: number;
  created: number;
  directory: string;
  output?: string;
  filename?: string;
  mime?: string;
  error?: string;
  duration?: number;
  settings: Settings;
  child?: ChildProcess;
  cancelled?: boolean;
};
type Store = { jobs: Map<string, Job>; active: number; timer?: NodeJS.Timeout };
const globalStore = globalThis as typeof globalThis & { cleanStore?: Store };
const store: Store = (globalStore.cleanStore ??= {
  jobs: new Map(),
  active: 0,
});
export class PublicError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function reserve() {
  if (store.active >= 2)
    throw new PublicError("The studio is busy. Try again in a moment.", 429);
  store.active++;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      store.active--;
    }
  };
}
export function getJob(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const job = store.jobs.get(id);
  if (job && Date.now() - job.created < TTL) return job;
}
export function publicJob(job: Job) {
  return {
    id: job.id,
    state: job.state,
    progress: job.progress,
    error: job.error,
    filename: job.filename,
    mime: job.mime,
    duration: job.duration,
    settings: job.settings,
  };
}
function run(
  binary: string,
  args: string[],
  job: Job,
  onProgress?: (s: string) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    job.child = child;
    let output = "",
      error = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 10 * 60 * 1000);
    child.stdout?.on("data", (chunk) => {
      const s = String(chunk);
      output = (output + s).slice(-65536);
      onProgress?.(s);
    });
    child.stderr?.on("data", (chunk) => {
      error = (error + String(chunk)).slice(-4000);
    });
    child.on("error", () => {
      clearTimeout(timer);
      reject(
        new PublicError(
          "FFmpeg is unavailable. Install FFmpeg on the server.",
          503,
        ),
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      job.child = undefined;
      if (job.cancelled) return reject(new Error("Cancelled"));
      if (code === 0) resolve(output);
      else {
        console.error("Media process failed:", binary, code, error);
        reject(
          new PublicError(
            "This file could not be processed. Try another audio or video file.",
            422,
          ),
        );
      }
    });
  });
}
async function processJob(job: Job, input: string) {
  const raw = await run(
    process.env.FFPROBE_PATH || "ffprobe",
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-format_whitelist",
      FORMATS,
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      input,
    ],
    job,
  );
  const info = JSON.parse(raw) as {
    streams: {
      index: number;
      codec_type: string;
      codec_name: string;
      disposition?: { attached_pic?: number };
    }[];
    format: { duration: string };
  };
  if (!info.streams?.some((s) => s.codec_type === "audio"))
    throw new PublicError("This file has no audio track.", 422);
  const duration = Number(info.format.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_SECONDS)
    throw new PublicError("Choose a file up to 15 minutes long.", 422);
  job.duration = duration;
  const video = info.streams.find(
    (s) => s.codec_type === "video" && !s.disposition?.attached_pic,
  );
  const ext = video ? "mp4" : "wav";
  job.output = path.join(job.directory, `clean.${ext}`);
  job.filename = `iloveclean-level-${job.settings.level}.${ext}`;
  job.mime = video ? "video/mp4" : "audio/wav";
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-y",
    "-protocol_whitelist",
    "file,pipe",
    "-format_whitelist",
    FORMATS,
    "-i",
    input,
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
  ];
  if (video) {
    args.push("-map", `0:${video.index}`, "-map", "0:a:0");
    if (["h264", "hevc"].includes(video.codec_name)) args.push("-c:v", "copy");
    else
      args.push(
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
      );
    if (video.codec_name === "hevc") args.push("-tag:v", "hvc1");
    args.push("-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart");
  } else args.push("-map", "0:a:0", "-vn", "-c:a", "pcm_s16le");
  args.push(
    "-threads",
    "2",
    "-filter_threads",
    "2",
    "-af",
    buildFilter(job.settings),
    "-progress",
    "pipe:1",
    "-nostats",
    job.output,
  );
  await run(process.env.FFMPEG_PATH || "ffmpeg", args, job, (chunk) => {
    for (const match of chunk.matchAll(/out_time_us=(\d+)/g))
      job.progress = Math.min(
        99,
        Math.round((Number(match[1]) / 1e6 / duration) * 100),
      );
  });
  job.state = "done";
  job.progress = 100;
  await rm(input, { force: true });
}
export async function createJob(
  file: File,
  settings: Settings,
  release: () => void,
) {
  const id = randomUUID();
  const directory = path.join(ROOT, id);
  const job: Job = {
    id,
    state: "processing",
    progress: 0,
    created: Date.now(),
    directory,
    settings,
  };
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const input = path.join(directory, "source");
    await writeFile(input, Buffer.from(await file.arrayBuffer()), {
      mode: 0o600,
    });
    store.jobs.set(id, job);
    void processJob(job, input)
      .catch(async (error: unknown) => {
        job.state = "error";
        job.error =
          error instanceof PublicError
            ? error.message
            : "Something went wrong while cleaning this file.";
        await rm(directory, { recursive: true, force: true }).catch(() => {});
      })
      .finally(release);
    return job;
  } catch (e) {
    release();
    await rm(directory, { recursive: true, force: true });
    throw e;
  }
}
export async function deleteJob(id: string) {
  const job = getJob(id);
  if (!job) return;
  job.cancelled = true;
  job.child?.kill("SIGKILL");
  store.jobs.delete(id);
  await rm(job.directory, { recursive: true, force: true });
}
async function sweep() {
  for (const [id, job] of store.jobs) {
    if (Date.now() - job.created >= TTL) {
      job.cancelled = true;
      job.child?.kill("SIGKILL");
      store.jobs.delete(id);
      await rm(job.directory, { recursive: true, force: true }).catch(() => {});
    }
  }
  // Also remove abandoned directories left after a server restart.
  for (const entry of await readdir(/* turbopackIgnore: true */ ROOT).catch(
    () => [],
  )) {
    if (!/^[0-9a-f-]{36}$/.test(entry) || store.jobs.has(entry)) continue;
    const directory = path.join(ROOT, entry);
    const metadata = await stat(directory).catch(() => null);
    if (metadata && Date.now() - metadata.mtimeMs >= TTL)
      await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
if (!store.timer) {
  store.timer = setInterval(() => {
    void sweep().catch(console.error);
  }, 60_000);
  store.timer.unref();
  void sweep().catch(console.error);
}
