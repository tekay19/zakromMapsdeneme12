import { jest } from "@jest/globals";

export type PaymentTestUser = {
  id: string;
  email: string;
  credits: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
};

export const paymentBaseEnv = {
  NEXTAUTH_URL: "http://localhost:3000",
  NEXT_PUBLIC_ENABLE_STRIPE_MOCK: "false",
  STRIPE_STARTER_PRICE_ID: "",
  STRIPE_PRO_PRICE_ID: "",
  STRIPE_BUSINESS_PRICE_ID: "",
  STRIPE_TOPUP_1000_PRICE_ID: "",
  STRIPE_TOPUP_5000_PRICE_ID: "",
  STRIPE_TOPUP_20000_PRICE_ID: "",
};

export function applyPaymentEnv(overrides: Partial<Record<string, string | undefined>> = {}) {
  process.env.NEXTAUTH_URL = paymentBaseEnv.NEXTAUTH_URL;
  process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK = paymentBaseEnv.NEXT_PUBLIC_ENABLE_STRIPE_MOCK;
  process.env.STRIPE_STARTER_PRICE_ID = paymentBaseEnv.STRIPE_STARTER_PRICE_ID;
  process.env.STRIPE_PRO_PRICE_ID = paymentBaseEnv.STRIPE_PRO_PRICE_ID;
  process.env.STRIPE_BUSINESS_PRICE_ID = paymentBaseEnv.STRIPE_BUSINESS_PRICE_ID;
  process.env.STRIPE_TOPUP_1000_PRICE_ID = paymentBaseEnv.STRIPE_TOPUP_1000_PRICE_ID;
  process.env.STRIPE_TOPUP_5000_PRICE_ID = paymentBaseEnv.STRIPE_TOPUP_5000_PRICE_ID;
  process.env.STRIPE_TOPUP_20000_PRICE_ID = paymentBaseEnv.STRIPE_TOPUP_20000_PRICE_ID;

  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

export function makePaymentUser(overrides: Partial<PaymentTestUser> = {}): PaymentTestUser {
  return {
    id: "user-1",
    email: "user@test.com",
    credits: 0,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    ...overrides,
  };
}

export function resetMockFns(...fns: Array<jest.Mock>) {
  for (const fn of fns) fn.mockReset();
}
