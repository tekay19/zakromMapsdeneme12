import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const prismaMock = {
  auditLog: { updateMany: jest.fn(async () => ({ count: 1 })) },
  creditTransaction: { deleteMany: jest.fn(async () => ({ count: 3 })) },
  user: { delete: jest.fn(async () => ({ id: "user-1" })) },
  $transaction: jest.fn(async (operations: Array<Promise<unknown>>) => Promise.all(operations)),
};

jest.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { deleteUserAccount } from "../delete-user";

describe("deleteUserAccount (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("detaches audit actors, removes the credit ledger and deletes the user in one transaction", async () => {
    await deleteUserAccount("user-1");

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.auditLog.updateMany).toHaveBeenCalledWith({
      where: { actorUserId: "user-1" },
      data: { actorUserId: null },
    });
    expect(prismaMock.creditTransaction.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-1" } });
    expect(prismaMock.user.delete).toHaveBeenCalledWith({ where: { id: "user-1" } });
  });
});
