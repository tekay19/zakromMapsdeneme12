import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const requireAdminMock = jest.fn();
const adminErrorResponseMock = jest.fn((error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : "admin error" },
    { status: 500 }
  )
);
const readAdminQueueMetricsMock = jest.fn();

jest.mock("@/lib/auth/admin-guard", () => ({
  requireAdmin: (...args: any[]) => requireAdminMock(...args),
  adminErrorResponse: (...args: any[]) => adminErrorResponseMock(...args),
}));

jest.mock("@/lib/admin/queue-monitoring", () => ({
  readAdminQueueMetrics: (...args: any[]) => readAdminQueueMetricsMock(...args),
}));

import { GET } from "../route";

describe("admin queue route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      userId: "admin-1",
      role: "SUPER_ADMIN",
    });
  });

  it("returns queue metrics through the guarded monitoring route", async () => {
    readAdminQueueMetricsMock.mockResolvedValue([
      {
        name: "search-queue",
        waiting: 2,
        active: 1,
        completed: 10,
        failed: 0,
        delayed: 0,
        isPaused: false,
      },
    ]);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      queues: [
        {
          name: "search-queue",
          waiting: 2,
          active: 1,
          completed: 10,
          failed: 0,
          delayed: 0,
          isPaused: false,
        },
      ],
    });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_background_queues");
  });
});
