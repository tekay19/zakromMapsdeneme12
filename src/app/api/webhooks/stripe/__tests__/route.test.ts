import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const constructEventMock = jest.fn();
const persistIncomingStripeWebhookEventMock = jest.fn();
const processStripeEventMock = jest.fn();
const finalizeStripeWebhookSuccessMock = jest.fn();
const finalizeStripeWebhookFailureMock = jest.fn();

jest.mock("@/lib/stripe", () => ({
  getStripe: jest.fn(() => ({
    webhooks: {
      constructEvent: constructEventMock,
    },
  })),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: jest.fn(async () => ({
    ip: "127.0.0.1",
    userAgent: "jest",
    requestId: "req_test",
    route: "/api/webhooks/stripe",
  })),
}));

jest.mock("@/lib/billing/stripe-webhooks", () => ({
  persistIncomingStripeWebhookEvent: (...args: any[]) => persistIncomingStripeWebhookEventMock(...args),
  processStripeEvent: (...args: any[]) => processStripeEventMock(...args),
  finalizeStripeWebhookSuccess: (...args: any[]) => finalizeStripeWebhookSuccessMock(...args),
  finalizeStripeWebhookFailure: (...args: any[]) => finalizeStripeWebhookFailureMock(...args),
}));

import { POST } from "../route";

function createWebhookRequest() {
  return new Request("http://localhost/api/webhooks/stripe", {
    method: "POST",
    headers: { "stripe-signature": "sig" },
    body: "{}",
  }) as any;
}

describe("POST /api/webhooks/stripe", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  });

  it("returns 400 when stripe signature validation fails", async () => {
    constructEventMock.mockImplementation(() => {
      throw new Error("bad sig");
    });

    const response = await POST(createWebhookRequest());

    expect(response.status).toBe(400);
    await expect(response.text()).resolves.toContain("Webhook Error: bad sig");
  });

  it("returns 200 without processing duplicate events", async () => {
    constructEventMock.mockReturnValue({ id: "evt_duplicate", type: "noop", livemode: false, data: { object: {} } });
    persistIncomingStripeWebhookEventMock.mockResolvedValue({ duplicate: true, event: null });

    const response = await POST(createWebhookRequest());

    expect(response.status).toBe(200);
    expect(processStripeEventMock).not.toHaveBeenCalled();
    expect(finalizeStripeWebhookSuccessMock).not.toHaveBeenCalled();
  });

  it("persists, processes, and finalizes successful webhook events", async () => {
    const event = { id: "evt_success", type: "checkout.session.completed", livemode: false, data: { object: {} } };
    constructEventMock.mockReturnValue(event);
    persistIncomingStripeWebhookEventMock.mockResolvedValue({ duplicate: false, event: { id: "db_evt" } });
    processStripeEventMock.mockResolvedValue(undefined);
    finalizeStripeWebhookSuccessMock.mockResolvedValue(undefined);

    const response = await POST(createWebhookRequest());

    expect(response.status).toBe(200);
    expect(processStripeEventMock).toHaveBeenCalledWith(event, { requestId: "req_test" });
    expect(finalizeStripeWebhookSuccessMock).toHaveBeenCalledWith("evt_success");
    expect(finalizeStripeWebhookFailureMock).not.toHaveBeenCalled();
  });

  it("stores failure details when processing throws", async () => {
    const event = { id: "evt_fail", type: "customer.subscription.updated", livemode: false, data: { object: {} } };
    constructEventMock.mockReturnValue(event);
    persistIncomingStripeWebhookEventMock.mockResolvedValue({ duplicate: false, event: { id: "db_evt" } });
    processStripeEventMock.mockRejectedValue(new Error("db down"));
    finalizeStripeWebhookFailureMock.mockResolvedValue(undefined);

    const response = await POST(createWebhookRequest());

    expect(response.status).toBe(500);
    expect(finalizeStripeWebhookFailureMock).toHaveBeenCalledWith("evt_fail", expect.any(Error));
    expect(finalizeStripeWebhookSuccessMock).not.toHaveBeenCalled();
  });
});
