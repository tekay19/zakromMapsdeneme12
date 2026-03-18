import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { startExport } from "@/app/actions/start-export";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ExportFormat = "csv" | "xlsx" | "json";

function isExportFormat(value: unknown): value is ExportFormat {
  return value === "csv" || value === "xlsx" || value === "json";
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return jsonBadRequest("Gecersiz istek govdesi.", "INVALID_BODY");
  }

  const placeIds = Array.isArray(body?.placeIds) ? body.placeIds.filter(Boolean).map(String) : [];
  const format = body?.format;
  const includeEmails = Boolean(body?.includeEmails);

  if (!isExportFormat(format)) {
    return jsonBadRequest("Gecersiz export formati.", "INVALID_FORMAT");
  }

  if (placeIds.length === 0) {
    return jsonBadRequest("placeIds gerekli.", "NO_PLACE_IDS");
  }

  try {
    const data = await startExport({ placeIds, format, includeEmails });
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "EXPORT_START_FAILED",
      fallbackMessage: "Export baslatilamadi.",
    });
  }
}
