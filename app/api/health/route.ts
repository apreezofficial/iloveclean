import { execFile } from "node:child_process";
import { promisify } from "node:util";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const exec = promisify(execFile);
    const [filters] = await Promise.all([
      exec(process.env.FFMPEG_PATH || "ffmpeg", ["-hide_banner", "-filters"], {
        timeout: 5000,
      }),
      exec(process.env.FFPROBE_PATH || "ffprobe", ["-version"], {
        timeout: 5000,
      }),
    ]);
    if (!filters.stdout.includes("afftdn")) throw new Error("Missing denoiser");
    return Response.json(
      { ready: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        ready: false,
        error: "Install FFmpeg on this server to start cleaning.",
      },
      { status: 503 },
    );
  }
}
