import {
  readClientErrorCode,
  readClientErrorMessage,
} from "@/lib/api/client-errors";

export function isAdminStepUpErrorCode(code: unknown) {
  return code === "STEP_UP_REQUIRED" || code === "STEP_UP_FAILED" || code === "STEP_UP_UNAVAILABLE";
}

export function getAdminMutationError(data: unknown, fallback: string) {
  return readClientErrorMessage(data, fallback);
}

export function getAdminMutationCode(data: unknown) {
  return readClientErrorCode(data);
}
