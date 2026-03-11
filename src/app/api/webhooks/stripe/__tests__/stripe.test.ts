import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { NextRequest } from "next/server";

const mockStripeConstructEvent = jest.fn();
jest.mock("@/lib/stripe", () => ({
    getStripe: () => ({
        webhooks: {
            constructEvent: mockStripeConstructEvent,
        },
        subscriptions: {
            retrieve: jest.fn().mockResolvedValue({
                id: "sub_123",
                customer: "cus_123",
                current_period_end: 1700000000,
                items: { data: [{ price: { id: "price_pro" } }] },
            }),
        },
    }),
}));

const prismaTxMock = {
    user: { update: jest.fn() },
    creditTransaction: { create: jest.fn() },
};

const prismaMock = {
    stripeWebhookEvent: {
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
    },
    user: {
        update: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
    },
    creditTransaction: {
        findFirst: jest.fn(),
    },
    $transaction: jest.fn(async (cb: any) => cb(prismaTxMock)),
};

jest.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

jest.mock("@/lib/plans", () => ({
    PLANS: {
        FREE: { credits: 100 },
        STARTER: { credits: 200 },
        PRO: { credits: 500 },
        BUSINESS: { credits: 1000 },
    },
    resolveSubscriptionTier: (t: string) => t || "FREE",
}));

import { POST } from "../route";

// Utility to create a mock request
function createMockRequest(body: any, signature: string = "test_sig") {
    return {
        text: async () => JSON.stringify(body),
        headers: {
            get: (key: string) => (key === "stripe-signature" ? signature : null),
        },
    } as unknown as NextRequest;
}

describe("Stripe Webhook Integration Tests", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
        process.env.STRIPE_PRO_PRICE_ID = "price_pro";

        // Default mocks
        (prismaMock.stripeWebhookEvent.create as any).mockResolvedValue({ id: 1 });
        (prismaMock.stripeWebhookEvent.update as any).mockResolvedValue({ id: 1 });
    });

    it("IT-STRIPE-001 checkout.session.completed (Credit Topup)", async () => {
        const mockEvent = {
            id: "evt_topup",
            type: "checkout.session.completed",
            livemode: false,
            data: {
                object: {
                    id: "cs_123",
                    mode: "payment",
                    customer: "cus_topup",
                    metadata: {
                        userId: "user_topup",
                        kind: "CREDIT_TOPUP",
                        credits: "50",
                    },
                },
            },
        };
        mockStripeConstructEvent.mockReturnValue(mockEvent);

        // Act
        const req = createMockRequest(mockEvent);
        const res = await POST(req);

        // Assert
        expect(res.status).toBe(200);
        expect(prismaMock.stripeWebhookEvent.create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ eventId: "evt_topup" }) })
        );

        expect(prismaMock.$transaction).toHaveBeenCalled();
        expect(prismaTxMock.user.update).toHaveBeenCalledWith({
            where: { id: "user_topup" },
            data: {
                credits: { increment: 50 },
                stripeCustomerId: "cus_topup",
            },
        });
        expect(prismaTxMock.creditTransaction.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    userId: "user_topup",
                    amount: 50,
                    type: "PURCHASE",
                }),
            })
        );
    });

    it("IT-STRIPE-001 checkout.session.completed (Subscription Created)", async () => {
        const mockEvent = {
            id: "evt_sub",
            type: "checkout.session.completed",
            livemode: false,
            data: {
                object: {
                    id: "cs_sub",
                    mode: "subscription",
                    subscription: "sub_123",
                    metadata: {
                        userId: "user_sub",
                    },
                },
            },
        };
        mockStripeConstructEvent.mockReturnValue(mockEvent);

        const req = createMockRequest(mockEvent);
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(prismaMock.user.update).toHaveBeenCalledWith({
            where: { id: "user_sub" },
            data: expect.objectContaining({
                subscriptionTier: "PRO", // resolved from price_pro
                stripeSubscriptionId: "sub_123",
                credits: 500, // PRO credits
            }),
        });
    });

    it("IT-STRIPE-002 invoice.payment_succeeded (Subscription Renewal)", async () => {
        const mockEvent = {
            id: "evt_invoice",
            type: "invoice.payment_succeeded",
            livemode: false,
            data: {
                object: {
                    id: "in_123",
                    subscription: "sub_123",
                },
            },
        };
        mockStripeConstructEvent.mockReturnValue(mockEvent);

        (prismaMock.user.findFirst as any).mockResolvedValue({ id: "user_renew", subscriptionTier: "PRO" });
        (prismaMock.creditTransaction.findFirst as any).mockResolvedValue(null);

        const req = createMockRequest(mockEvent);
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(prismaMock.$transaction).toHaveBeenCalled();
        expect(prismaTxMock.user.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "user_renew" },
                data: expect.objectContaining({ credits: 500 }), // Monthly refill
            })
        );
        expect(prismaTxMock.creditTransaction.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    type: "SUBSCRIPTION_RENEWAL",
                    amount: 500,
                }),
            })
        );
    });

    it("IT-STRIPE-003 & CT-WEBHOOK-001 Webhook Idempotency (Duplicate event concurrent delivery) & sub deleted", async () => {
        const mockEvent = {
            id: "evt_del",
            type: "customer.subscription.deleted",
            livemode: false,
            data: {
                object: { id: "sub_123" },
            },
        };
        mockStripeConstructEvent.mockReturnValue(mockEvent);

        const req = createMockRequest(mockEvent);
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
            where: { stripeSubscriptionId: "sub_123" },
            data: expect.objectContaining({
                subscriptionTier: "FREE",
                stripeSubscriptionId: null,
            }),
        });

        // TEST IDEMPOTENCY: Simulate Prisma Unique Violation (P2002) on create Event
        jest.clearAllMocks();
        (prismaMock.stripeWebhookEvent.create as any).mockRejectedValue({ code: "P2002" });

        const reqDuplicate = createMockRequest(mockEvent);
        const resDuplicate = await POST(reqDuplicate);

        // Should return 200 OK immediately and NOT process event again
        expect(resDuplicate.status).toBe(200);
        expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
    });

    it("CT-WEBHOOK-002 Invoice + subscription.updated concurrent ordering execution", async () => {
        process.env.STRIPE_BUSINESS_PRICE_ID = "price_business";

        const mockInvoiceEvent = {
            id: "evt_inv_conc", type: "invoice.payment_succeeded", livemode: false,
            data: { object: { id: "in_conc", subscription: "sub_conc" } },
        };
        const mockUpdateEvent = {
            id: "evt_upd_conc", type: "customer.subscription.updated", livemode: false,
            data: { object: { id: "sub_conc", items: { data: [{ price: { id: process.env.STRIPE_BUSINESS_PRICE_ID || "price_business" } }] } } },
        };

        let constructCalls = 0;
        mockStripeConstructEvent.mockImplementation(() => {
            constructCalls++;
            return constructCalls === 1 ? mockInvoiceEvent : mockUpdateEvent;
        });

        (prismaMock.user.findFirst as any).mockResolvedValue({ id: "user_conc", subscriptionTier: "PRO" });
        (prismaMock.creditTransaction.findFirst as any).mockResolvedValue(null);

        const resList = await Promise.all([
            POST(createMockRequest(mockInvoiceEvent)),
            POST(createMockRequest(mockUpdateEvent))
        ]);

        expect(resList[0].status).toBe(200);
        expect(resList[1].status).toBe(200);

        // Verification that both paths invoked DB without colliding natively
        // 1. Invoice
        expect(prismaTxMock.creditTransaction.create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ type: "SUBSCRIPTION_RENEWAL" }) })
        );
        // 2. Sub Updated
        expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ subscriptionTier: "BUSINESS" }) })
        );
    });
});
