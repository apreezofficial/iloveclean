import { test, expect, type APIRequestContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
let dir: string, audio: Buffer, video: Buffer, silent: Buffer;
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
test.beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "iloveclean-test-"));
  execFileSync(ffmpeg, [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "anoisesrc=color=white:amplitude=0.04:duration=5:sample_rate=48000:seed=42",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=3:sample_rate=48000",
    "-filter_complex",
    "[1:a]adelay=1000|1000[tone];[0:a][tone]amix=inputs=2:duration=first:normalize=0",
    path.join(dir, "noisy.wav"),
  ]);
  execFileSync(ffmpeg, [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=green:s=160x120:d=2",
    "-i",
    path.join(dir, "noisy.wav"),
    "-shortest",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    path.join(dir, "noisy.mp4"),
  ]);
  execFileSync(ffmpeg, [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=black:s=160x120:d=1",
    "-c:v",
    "libx264",
    path.join(dir, "silent.mp4"),
  ]);
  audio = readFileSync(path.join(dir, "noisy.wav"));
  video = readFileSync(path.join(dir, "noisy.mp4"));
  silent = readFileSync(path.join(dir, "silent.mp4"));
});
test.afterAll(() => rmSync(dir, { recursive: true, force: true }));
async function waitForJob(request: APIRequestContext, id: string) {
  let job: { state: string; error?: string } = { state: "processing" };
  await expect
    .poll(async () => {
      job = await (await request.get(`/api/jobs/${id}`)).json();
      return job.state;
    })
    .not.toBe("processing");
  return job;
}
function rms(input: Buffer, start = "0.3") {
  // Use a seekable file: Linux can report EPIPE when FFmpeg exits after
  // a short sample while Node is still writing the full recording to stdin.
  const sample = path.join(dir, "rms-input.wav");
  writeFileSync(sample, input);
  const pcm = execFileSync(ffmpeg, [
    "-v",
    "error",
    "-i",
    sample,
    "-ss",
    start,
    "-t",
    "0.5",
    "-f",
    "s16le",
    "-ac",
    "1",
    "pipe:1",
  ]);
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 2) sum += pcm.readInt16LE(i) ** 2;
  return Math.sqrt(sum / (pcm.length / 2));
}
test("cleans real audio, reduces noise, streams ranges, and deletes files", async ({
  request,
}) => {
  const result = await request.post("/api/jobs", {
    multipart: {
      file: { name: "noisy.wav", mimeType: "audio/wav", buffer: audio },
      level: "5",
      rumble: "true",
      gate: "true",
    },
  });
  expect(result.status()).toBe(202);
  const job = await result.json();
  expect((await waitForJob(request, job.id)).state).toBe("done");
  const clean = await request.get(`/api/jobs/${job.id}/file?download=1`);
  expect(clean.headers()["content-type"]).toBe("audio/wav");
  expect(clean.headers()["content-disposition"]).toContain("attachment");
  const cleaned = await clean.body();
  expect(rms(cleaned)).toBeLessThan(rms(audio) * 0.8);
  // Reduction must not be achieved just by silencing the entire recording.
  expect(rms(cleaned, "1.5")).toBeGreaterThan(rms(audio, "1.5") * 0.5);
  const range = await request.get(`/api/jobs/${job.id}/file`, {
    headers: { Range: "bytes=0-99" },
  });
  expect(range.status()).toBe(206);
  expect((await range.body()).length).toBe(100);
  expect(
    (
      await request.get(`/api/jobs/${job.id}/file`, {
        headers: { Range: "bytes=999999999-" },
      })
    ).status(),
  ).toBe(416);
  await request.delete(`/api/jobs/${job.id}`);
  expect((await request.get(`/api/jobs/${job.id}/file`)).status()).toBe(404);
});
test("preserves video and rejects a file without audio", async ({
  request,
}) => {
  const result = await request.post("/api/jobs", {
    multipart: {
      file: { name: "noisy.mp4", mimeType: "video/mp4", buffer: video },
      level: "2",
      rumble: "false",
      gate: "false",
    },
  });
  const job = await result.json();
  expect((await waitForJob(request, job.id)).state).toBe("done");
  const output = await request.get(`/api/jobs/${job.id}/file`);
  expect(output.headers()["content-type"]).toBe("video/mp4");
  const exportedVideo = path.join(dir, "exported.mp4");
  writeFileSync(exportedVideo, await output.body());
  const probe = JSON.parse(
    execFileSync(process.env.FFPROBE_PATH || "ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      exportedVideo,
    ]).toString(),
  );
  expect(
    probe.streams.map((s: { codec_type: string }) => s.codec_type),
  ).toEqual(expect.arrayContaining(["audio", "video"]));
  await request.delete(`/api/jobs/${job.id}`);
  const bad = await request.post("/api/jobs", {
    multipart: {
      file: { name: "silent.mp4", mimeType: "video/mp4", buffer: silent },
      level: "2",
      rumble: "false",
      gate: "false",
    },
  });
  const badJob = await bad.json();
  const status = await waitForJob(request, badJob.id);
  expect(status.state).toBe("error");
  expect(status.error).toContain("no audio track");
  await request.delete(`/api/jobs/${badJob.id}`);
});
test("validates settings, corrupt media, and cross-origin uploads", async ({
  request,
}) => {
  const invalid = await request.post("/api/jobs", {
    multipart: {
      file: { name: "test.wav", mimeType: "audio/wav", buffer: audio },
      level: "6",
      rumble: "true",
      gate: "false",
    },
  });
  expect(invalid.status()).toBe(400);
  expect(
    (
      await request.post("/api/jobs", {
        headers: {
          origin: "https://untrusted.example",
          "content-type": "multipart/form-data",
        },
        data: "bad",
      })
    ).status(),
  ).toBe(403);
  const corrupt = await request.post("/api/jobs", {
    multipart: {
      file: {
        name: "bad.wav",
        mimeType: "audio/wav",
        buffer: Buffer.from("not media"),
      },
      level: "1",
      rumble: "true",
      gate: "false",
    },
  });
  const job = await corrupt.json();
  expect((await waitForJob(request, job.id)).state).toBe("error");
  await request.delete(`/api/jobs/${job.id}`);
});
test("studio uploads, processes, compares, exports, and works on mobile", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const studio = page.getByRole("region", { name: "Noise reduction studio" });
  await expect(studio).toBeVisible();
  await expect(
    page.getByText("Your original file stays unchanged."),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "What gets cleaner?" }),
  ).toHaveCount(0);
  const layout = await page.evaluate(() => ({
    zoom: getComputedStyle(document.querySelector(".drer-snap-home")!).zoom,
    studioWidth: document.querySelector("#studio")!.getBoundingClientRect()
      .width,
    studioLeft: document.querySelector("#studio")!.getBoundingClientRect().left,
    viewportWidth: window.innerWidth,
  }));
  expect(Number(layout.zoom)).toBe(1);
  expect(layout.studioWidth / layout.viewportWidth).toBeCloseTo(0.75, 2);
  expect(layout.studioLeft).toBeCloseTo(
    (layout.viewportWidth - layout.studioWidth) / 2,
    0,
  );
  await expect(
    page.getByRole("link", { name: "Check out DRER" }),
  ).toHaveAttribute("href", "https://drer.apcodesphere.xyz");
  await page.screenshot({
    path: "test-results/screenshots/studio.png",
    fullPage: true,
  });
  await page
    .getByLabel("Upload audio or video")
    .setInputFiles({ name: "noisy.wav", mimeType: "audio/wav", buffer: audio });
  await page.getByRole("button", { name: "Maximum", exact: true }).click();
  await page.getByRole("button", { name: "Clean my recording" }).click();
  await expect(page.getByRole("link", { name: "Download WAV" })).toBeVisible({
    timeout: 30000,
  });
  await expect(
    page.getByRole("button", { name: "Cleaned", exact: false }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Original", exact: true }).click();
  await page.getByRole("button", { name: "Play recording" }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cleaned", exact: false }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download WAV" }).click();
  expect((await downloadEvent).suggestedFilename()).toBe(
    "iloveclean-level-5.wav",
  );
  await page
    .getByRole("button", { name: "Remove file and cancel processing" })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", {
      name: "Drop your audio or video here.",
      exact: false,
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/screenshots/mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
