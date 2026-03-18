import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  IMPERSONATION_COOKIE_ALIASES,
  isImpersonationSessionValid,
  verifyImpersonationToken,
} from "@/lib/auth/impersonation";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";
import { requireValidatedSessionActor } from "@/lib/auth/session-token";
import { jsonUnauthorized } from "@/lib/api/responses";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const validatedSession = await requireValidatedSessionActor();

  let impersonationPayload = null;
  for (const alias of IMPERSONATION_COOKIE_ALIASES) {
    const cookie = cookieStore.get(alias);
    if (!cookie?.value) {
      continue;
    }

    impersonationPayload = await verifyImpersonationToken(cookie.value);
    if (impersonationPayload) {
      break;
    }
  }

  for (const alias of IMPERSONATION_COOKIE_ALIASES) {
    cookieStore.delete(alias);
  }

  if (!validatedSession || !impersonationPayload) {
    return jsonUnauthorized("Gecerli bir impersonation oturumu bulunamadi.");
  }

  const activeSession = {
    userId: validatedSession.actor.id,
    role: validatedSession.actor.role,
    sessionNonce: validatedSession.actor.sessionNonce,
    jwtValidFrom: Math.floor(validatedSession.actor.jwtValidFrom.getTime() / 1000),
  };

  if (!isImpersonationSessionValid(impersonationPayload, activeSession)) {
    return jsonUnauthorized("Impersonation oturumu gecersiz veya suresi dolmus.");
  }

  const requestMeta = await getRequestMeta(request);
  await logAuditEvent({
    actorUserId: validatedSession.actor.id,
    actorRole: validatedSession.actor.role,
    action: "ADMIN_IMPERSONATE_STOP",
    targetType: "user",
    targetId: impersonationPayload.sub,
    ip: requestMeta.ip,
    userAgent: requestMeta.userAgent,
    requestId: requestMeta.requestId,
    route: requestMeta.route,
    result: "success",
    metadata: {
      targetUserId: impersonationPayload.sub,
      impersonationId: impersonationPayload.impersonationId,
    },
  });

  return NextResponse.json({ ok: true, redirectUrl: "/admin/users" });
}
