import {
  createJob,
  MAX_BYTES,
  PublicError,
  publicJob,
  reserve,
} from "@/lib/jobs";
import { parseSettings } from "@/lib/filters";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  let release: (() => void) | undefined;
  try {
    const origin = request.headers.get("origin");
    if (
      request.headers.get("sec-fetch-site") === "cross-site" ||
      (origin && new URL(origin).host !== request.headers.get("host"))
    )
      throw new PublicError("Upload from this app's own page.", 403);
    if (!request.headers.get("content-type")?.startsWith("multipart/form-data"))
      throw new PublicError("Upload an audio or video file.");
    release = reserve();
    // Read with a real byte limit, including requests without Content-Length.
    const limit = MAX_BYTES + 1024 * 1024;
    if (Number(request.headers.get("content-length")) > limit)
      throw new PublicError("Files must be 100 MB or smaller.", 413);
    if (!request.body) throw new PublicError("Choose a file first.");
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      void reader.cancel().catch(() => {});
    }, 120_000);
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw new PublicError("Files must be 100 MB or smaller.", 413);
        }
        chunks.push(value);
      }
    } finally {
      clearTimeout(timer);
      reader.releaseLock();
    }
    if (timedOut)
      throw new PublicError("The upload timed out. Please try again.", 408);
    let data: FormData;
    try {
      data = await new Response(Buffer.concat(chunks), {
        headers: { "content-type": request.headers.get("content-type")! },
      }).formData();
    } catch {
      throw new PublicError("The upload was incomplete. Try again.");
    }
    const file = data.get("file");
    if (!(file instanceof File) || !file.size)
      throw new PublicError("Choose a non-empty audio or video file.");
    if (file.size > MAX_BYTES)
      throw new PublicError("Files must be 100 MB or smaller.", 413);
    let settings;
    try {
      settings = parseSettings(data);
    } catch (e) {
      throw new PublicError((e as Error).message);
    }
    const job = await createJob(file, settings, release);
    release = undefined; // Worker now owns the slot.
    return Response.json(publicJob(job), {
      status: 202,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    release?.();
    const known = e instanceof PublicError;
    if (!known) console.error(e);
    return Response.json(
      { error: known ? e.message : "Upload failed. Please try again." },
      { status: known ? e.status : 500 },
    );
  }
}
