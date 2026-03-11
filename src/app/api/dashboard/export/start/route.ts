import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { startExport } from "@/app/actions/start-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ExportFormat = "csv" | "xlsx" | "json";

function isExportFormat(value: unknown): value is ExportFormat {
  return value === "csv" || value === "xlsx" || value === "json";
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, code: "INVALID_BODY", error: "Geçersiz istek gövdesi." }, { status: 400 });
  }

  const placeIds = Array.isArray(body?.placeIds) ? body.placeIds.filter(Boolean).map(String) : [];
  const format = body?.format;
  const includeEmails = Boolean(body?.includeEmails);

  if (!isExportFormat(format)) {
    return NextResponse.json({ ok: false, code: "INVALID_FORMAT", error: "Geçersiz export formatı." }, { status: 400 });
  }
  if (placeIds.length === 0) {
    return NextResponse.json({ ok: false, code: "NO_PLACE_IDS", error: "placeIds gerekli." }, { status: 400 });
  }

  try {
    const data = await startExport({ placeIds, format, includeEmails });
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "EXPORT_START_FAILED", error: error?.message || "Export başlatılamadı." },
      { status: 500 }
    );
  }
}
