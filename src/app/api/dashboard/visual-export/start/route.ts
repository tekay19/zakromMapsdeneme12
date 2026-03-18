import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { startVisualExport } from "@/app/actions/start-visual-export";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type VisualExportFormat = "png" | "pdf";

function isVisualExportFormat(value: unknown): value is VisualExportFormat {
  return value === "png" || value === "pdf";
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

  if (!isVisualExportFormat(format)) {
    return jsonBadRequest("Gecersiz gorsel export formati.", "INVALID_FORMAT");
  }

  if (placeIds.length === 0) {
    return jsonBadRequest("placeIds gerekli.", "NO_PLACE_IDS");
  }

  try {
    const data = await startVisualExport({ placeIds, format });
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "VISUAL_EXPORT_START_FAILED",
      fallbackMessage: "Gorsel export baslatilamadi.",
    });
  }
}
