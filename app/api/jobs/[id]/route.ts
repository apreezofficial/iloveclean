import { deleteJob, getJob, publicJob } from "@/lib/jobs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  const job = getJob((await context.params).id);
  return job
    ? Response.json(publicJob(job), {
        headers: { "Cache-Control": "no-store" },
      })
    : Response.json(
        { error: "This session expired. Upload your file again." },
        { status: 404 },
      );
}
export async function DELETE(_request: Request, context: Context) {
  await deleteJob((await context.params).id);
  return new Response(null, { status: 204 });
}
