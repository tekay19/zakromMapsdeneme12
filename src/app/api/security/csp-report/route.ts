import { NextRequest, NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/auth/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const reportPayload =
      (body && typeof body === "object" && (body as any)["csp-report"]) ||
      body ||
      null;

    await logAuditEvent({
      action: "CSP_REPORT",
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip"),
      userAgent: req.headers.get("user-agent"),
      requestId: req.headers.get("x-request-id"),
      route: "/api/security/csp-report",
      riskScore: 30,
      metadata: {
        report: reportPayload,
      },
    }).catch(() => {});
  } catch {
    // keep report endpoint best-effort
  }

  return new NextResponse(null, { status: 204 });
}

