import { isAdminSubscriptionTier } from "@/lib/admin/constants";
import { getDefaultCreditsForTier } from "@/lib/admin/user-management";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;

    const body = await request.json();
    const { tier, resetCreditsToPlanDefault } = body;

    if (!isAdminSubscriptionTier(tier)) {
      return Response.json({ error: "Gecersiz paket secimi." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: { subscriptionTier: true, credits: true, email: true },
    });

    if (!user) {
      return Response.json({ error: "Kullanici bulunamadi." }, { status: 404 });
    }

    const nextCredits = resetCreditsToPlanDefault ? getDefaultCreditsForTier(tier) : user.credits;

    await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: {
          subscriptionTier: tier,
          ...(resetCreditsToPlanDefault ? { credits: nextCredits } : {}),
        },
      }),
      prisma.auditLog.create({
        data: {
          userId: admin.userId,
          action: "ADMIN_TIER_CHANGE",
          ip: request.headers.get("x-forwarded-for") || "",
          metadata: {
            targetUserId: id,
            targetEmail: user.email,
            previousValue: user.subscriptionTier,
            newValue: tier,
            previousCredits: user.credits,
            newCredits: nextCredits,
            resetCreditsToPlanDefault: Boolean(resetCreditsToPlanDefault),
          },
        },
      }),
    ]);

    return Response.json({ success: true, newTier: tier, credits: nextCredits });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
