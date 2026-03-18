import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-guard";
import { readAdminQueueMetrics } from "@/lib/admin/queue-monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "cache-control": "no-store",
};

export async function GET() {
  try {
    await requireAdmin("manage_background_queues");

    const queues = await readAdminQueueMetrics();
    return Response.json({ queues }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
