export const ADMIN_CSRF_COOKIE_NAME = "zakrom.admin.csrf";
export const ADMIN_CSRF_HEADER_NAME = "x-csrf-token";

export const ADMIN_MUTATION_METHODS = ["POST", "PUT", "PATCH", "DELETE"] as const;

export const ADMIN_STEP_UP_METHODS = ["password", "totp"] as const;

export type AdminStepUpMethod = (typeof ADMIN_STEP_UP_METHODS)[number];

export type AdminStepUpPayload = {
  method: AdminStepUpMethod;
  value: string;
};

export const ADMIN_CRITICAL_MUTATION_ACTIONS = [
  "user_ban",
  "user_credits",
  "impersonation_start",
  "webhook_replay",
  "role_change",
  "tier_change",
  "refund_mutation",
  "database_backup_manage",
  "cache_evict",
  "feature_flag_update",
] as const;

export type AdminCriticalMutationAction = (typeof ADMIN_CRITICAL_MUTATION_ACTIONS)[number];

type MutationMethod = (typeof ADMIN_MUTATION_METHODS)[number];

type AdminCriticalMutationRule = {
  action: AdminCriticalMutationAction;
  methods: readonly MutationMethod[];
  pattern: RegExp;
};

const ADMIN_CRITICAL_MUTATION_RULES: readonly AdminCriticalMutationRule[] = [
  {
    action: "user_ban",
    methods: ["POST", "DELETE"],
    pattern: /^\/api\/admin\/users\/[^/]+\/ban$/,
  },
  {
    action: "user_credits",
    methods: ["POST"],
    pattern: /^\/api\/admin\/users\/[^/]+\/credits$/,
  },
  {
    action: "impersonation_start",
    methods: ["POST"],
    pattern: /^\/api\/admin\/users\/[^/]+\/impersonate$/,
  },
  {
    action: "webhook_replay",
    methods: ["POST"],
    pattern: /^\/api\/admin\/webhooks\/[^/]+\/replay$/,
  },
  {
    action: "role_change",
    methods: ["PUT", "PATCH", "POST", "DELETE"],
    pattern: /^\/api\/admin\/users\/[^/]+\/role$/,
  },
  {
    action: "tier_change",
    methods: ["POST"],
    pattern: /^\/api\/admin\/users\/[^/]+\/tier$/,
  },
  {
    action: "refund_mutation",
    methods: ["POST", "PUT", "PATCH", "DELETE"],
    pattern: /^\/api\/admin\/refunds(?:\/.*)?$/,
  },
  {
    action: "database_backup_manage",
    methods: ["POST"],
    pattern: /^\/api\/admin\/backups$/,
  },
  {
    action: "database_backup_manage",
    methods: ["DELETE"],
    pattern: /^\/api\/admin\/backups\/[^/]+$/,
  },
  {
    action: "database_backup_manage",
    methods: ["POST"],
    pattern: /^\/api\/admin\/backups\/[^/]+\/download$/,
  },
  {
    action: "cache_evict",
    methods: ["POST"],
    pattern: /^\/api\/admin\/cache\/evict$/,
  },
  {
    action: "feature_flag_update",
    methods: ["POST"],
    pattern: /^\/api\/admin\/flags$/,
  },
  {
    action: "feature_flag_update",
    methods: ["POST"],
    pattern: /^\/api\/admin\/infrastructure\/flags$/,
  },
];

export function isAdminMutationMethod(method: string | null | undefined): method is MutationMethod {
  return ADMIN_MUTATION_METHODS.includes((method || "").toUpperCase() as MutationMethod);
}

export function resolveAdminCriticalMutationAction(
  pathname: string,
  method: string | null | undefined
): AdminCriticalMutationAction | null {
  const normalizedMethod = (method || "").toUpperCase() as MutationMethod;

  for (const rule of ADMIN_CRITICAL_MUTATION_RULES) {
    if (rule.methods.includes(normalizedMethod) && rule.pattern.test(pathname)) {
      return rule.action;
    }
  }

  return null;
}

export function validateStrictAdminOrigin(options: {
  requestUrl: string;
  originHeader: string | null;
  secFetchSiteHeader?: string | null;
}) {
  const { requestUrl, originHeader, secFetchSiteHeader } = options;

  if (!originHeader) {
    return {
      ok: false as const,
      code: "ORIGIN_REQUIRED",
      message: "Origin basligi zorunludur.",
    };
  }

  let expectedOrigin: string;
  let receivedOrigin: string;

  try {
    expectedOrigin = new URL(requestUrl).origin;
    receivedOrigin = new URL(originHeader).origin;
  } catch {
    return {
      ok: false as const,
      code: "INVALID_ORIGIN",
      message: "Origin basligi gecersiz.",
    };
  }

  if (expectedOrigin !== receivedOrigin) {
    return {
      ok: false as const,
      code: "CROSS_ORIGIN_BLOCKED",
      message: "Sadece same-origin isteklerine izin verilir.",
    };
  }

  if (secFetchSiteHeader && secFetchSiteHeader !== "same-origin") {
    return {
      ok: false as const,
      code: "CROSS_SITE_BLOCKED",
      message: "Cross-site mutasyon istekleri reddedildi.",
    };
  }

  return {
    ok: true as const,
    expectedOrigin,
  };
}

export function validateAdminCsrfToken(options: {
  cookieToken: string | null | undefined;
  headerToken: string | null | undefined;
}) {
  const cookieToken = options.cookieToken?.trim() || "";
  const headerToken = options.headerToken?.trim() || "";

  if (!cookieToken || !headerToken) {
    return {
      ok: false as const,
      code: "CSRF_TOKEN_REQUIRED",
      message: "CSRF dogrulamasi basarisiz.",
    };
  }

  if (cookieToken !== headerToken) {
    return {
      ok: false as const,
      code: "CSRF_TOKEN_MISMATCH",
      message: "CSRF token eslesmiyor.",
    };
  }

  return {
    ok: true as const,
  };
}
