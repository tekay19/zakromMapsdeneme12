import { PrismaClient } from "@prisma/client";
import {
    type DatabaseRuntimeRole,
    getPrismaGlobalCache,
    resolveDatabaseRuntimeRole,
    resolvePrismaDatasourceOverride,
    validateDatabaseRoleConfig,
} from "@/lib/db/role-separated-prisma";

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClient | undefined;
};

function createPrismaClient(role: DatabaseRuntimeRole) {
    validateDatabaseRoleConfig(role);
    return new PrismaClient({
        log: process.env.PRISMA_QUERY_LOG === "true" ? ["query", "warn", "error"] : ["warn", "error"],
        datasources: resolvePrismaDatasourceOverride(role),
    });
}

const defaultRole = resolveDatabaseRuntimeRole("web");
const roleClientCache: Partial<Record<DatabaseRuntimeRole, PrismaClient>> = {};

export const prisma = globalForPrisma.prisma ?? createPrismaClient(defaultRole);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma as any;

export function getPrismaForRole(role: DatabaseRuntimeRole): PrismaClient {
    if (role === defaultRole) {
        return prisma;
    }

    if (roleClientCache[role]) {
        return roleClientCache[role]!;
    }

    if (process.env.NODE_ENV === "production") {
        roleClientCache[role] = createPrismaClient(role);
        return roleClientCache[role]!;
    }

    const cache = getPrismaGlobalCache();
    cache.__prismaByRole = cache.__prismaByRole || {};
    if (!cache.__prismaByRole[role]) {
        cache.__prismaByRole[role] = createPrismaClient(role);
    }
    return cache.__prismaByRole[role]!;
}
