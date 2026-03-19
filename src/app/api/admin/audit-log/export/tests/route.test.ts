import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const requireAdminMock = jest.fn();
const adminErrorResponseMock = jest.fn((error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : "admin error" },
    { status: 500 }
  )
);

const findManyMock = jest.fn();

jest.mock("@/lib/auth/admin-guard", () => ({
  requireAdmin: (...args: any[]) => requireAdminMock(...args),
  adminErrorResponse: (...args: any[]) => adminErrorResponseMock(...args),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: {
      findMany: (...args: any[]) => findManyMock(...args),
    },
  },
}));

import { GET } from "../route";

function makeLog(id: string, action: string) {
  return {
    id,
    createdAt: new Date("2026-03-19T10:00:00.000Z"),
    actorUserId: "admin-1",
    actorRole: "SUPER_ADMIN",
    action,
    targetType: "user",
    targetId: `target-${id}`,
    result: "success",
    requestId: `req-${id}`,
    ip: "127.0.0.1",
    route: "/api/admin/users",
    actor: {
      email: "admin@example.com",
      name: "Admin",
    },
    diff: { before: null, after: { id } },
    metadata: { source: "test" },
  };
}

describe("admin audit log export route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      userId: "admin-1",
      role: "SUPER_ADMIN",
    });
  });

  it("returns the CSV header row", async () => {
    findManyMock.mockResolvedValueOnce([]);

    const response = await GET(new Request("http://localhost/api/admin/audit-log/export"));
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text.split("\n")[0]).toBe(
      "createdAt,actorUserId,actorEmail,actorRole,action,targetType,targetId,result,requestId,ip,route,diff,metadata"
    );
  });

  it("merges multiple batches into a single streamed response", async () => {
    const firstBatch = Array.from({ length: 250 }, (_, index) =>
      makeLog(`batch1-${index}`, `ACTION_BATCH_ONE_${index}`)
    );
    const secondBatch = [makeLog("batch2-1", "ACTION_BATCH_TWO_1"), makeLog("batch2-2", "ACTION_BATCH_TWO_2")];

    findManyMock
      .mockResolvedValueOnce(firstBatch)
      .mockResolvedValueOnce(secondBatch);

    const response = await GET(new Request("http://localhost/api/admin/audit-log/export"));
    const text = await response.text();

    expect(text).toContain("ACTION_BATCH_ONE_0");
    expect(text).toContain("ACTION_BATCH_TWO_1");
    expect(findManyMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        cursor: { id: "batch1-249" },
        skip: 1,
      })
    );
  });

  it("returns a streaming response body", async () => {
    findManyMock.mockResolvedValueOnce([makeLog("single-1", "ACTION_SINGLE")]).mockResolvedValueOnce([]);

    const response = await GET(new Request("http://localhost/api/admin/audit-log/export"));

    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.body).not.toBeNull();
    expect(typeof response.body?.getReader).toBe("function");
  });

  it("stops querying when the last batch is smaller than the batch size", async () => {
    findManyMock.mockResolvedValueOnce([makeLog("short-1", "ACTION_SHORT")]);

    const response = await GET(new Request("http://localhost/api/admin/audit-log/export"));
    await response.text();
    expect(findManyMock).toHaveBeenCalledTimes(1);
  });
});
