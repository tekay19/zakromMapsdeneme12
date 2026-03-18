import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-guard";
import { extractAdminStepUpPayload, requireAdminStepUp } from "@/lib/admin/step-up";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";
import {
  isAdminFeatureFlagKey,
  readAdminFeatureFlags,
  writeAdminFeatureFlag,
} from "@/lib/admin/feature-flags";

function toFlagResponse(flag: Awaited<ReturnType<typeof readAdminFeatureFlags>>[number]) {
  return {
    ...flag,
    name: flag.key,
  };
}

export async function GET() {
  try {
    await requireAdmin("manage_feature_flags");

    const flags = await readAdminFeatureFlags();
    return Response.json({ flags: flags.map(toFlagResponse) });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin("manage_feature_flags");
    const body = await request.json().catch(() => ({}));

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "feature_flag_update",
      payload: extractAdminStepUpPayload(body),
      request,
    });
    const candidateKey =
      typeof body.key === "string"
        ? body.key.trim()
        : typeof body.name === "string"
          ? body.name.trim()
          : "";

    if (!candidateKey) {
      return Response.json({ error: "Feature flag anahtari zorunludur." }, { status: 400 });
    }

    if (typeof body.enabled !== "boolean") {
      return Response.json({ error: "enabled boolean olmalidir." }, { status: 400 });
    }

    if (!isAdminFeatureFlagKey(candidateKey)) {
      return Response.json({ error: "Gecersiz feature flag." }, { status: 400 });
    }

    const { previous, next } = await writeAdminFeatureFlag(candidateKey, body.enabled);
    const requestMeta = await getRequestMeta(request);

    await logAuditEvent({
      actorUserId: admin.userId,
      actorRole: admin.role,
      action: "ADMIN_FEATURE_FLAG_UPDATE",
      targetType: "feature_flag",
      targetId: candidateKey,
      diff: {
        before: { enabled: previous.enabled },
        after: { enabled: next.enabled },
      },
      ip: requestMeta.ip,
      userAgent: requestMeta.userAgent,
      requestId: requestMeta.requestId,
      route: requestMeta.route,
      metadata: {
        key: next.key,
        label: next.label,
        description: next.description,
        previousEnabled: previous.enabled,
        enabled: next.enabled,
      },
      result: "success",
    });

    return Response.json({
      success: true,
      flag: toFlagResponse(next),
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
