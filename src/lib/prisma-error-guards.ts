import { Prisma } from "@prisma/client";

type PrismaLikeError = {
  code?: unknown;
  message?: unknown;
  meta?: unknown;
};

function getPrismaErrorCode(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code;
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as PrismaLikeError).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

function flattenMeta(meta: unknown): string {
  if (typeof meta === "string") return meta;
  if (Array.isArray(meta)) return meta.map((v) => String(v)).join(" ");
  if (meta && typeof meta === "object") {
    return Object.values(meta as Record<string, unknown>)
      .map((v) => String(v))
      .join(" ");
  }
  return "";
}

export function isPrismaMissingTableError(error: unknown): boolean {
  return getPrismaErrorCode(error) === "P2021";
}

export function isMissingSearchReportTableError(error: unknown): boolean {
  if (!isPrismaMissingTableError(error)) return false;

  const message = typeof (error as PrismaLikeError | null)?.message === "string"
    ? ((error as PrismaLikeError).message as string)
    : "";
  const metaText = flattenMeta((error as PrismaLikeError | null)?.meta);
  const haystack = `${message} ${metaText}`.toLowerCase();

  return haystack.includes("searchreport");
}
