import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/auth/admin-guard";
import { readAdminFeatureFlags } from "@/lib/admin/feature-flags";

import { FeatureFlagsClient } from "./FeatureFlagsClient";

export default async function FeatureFlagsPage() {
  try {
    await requireAdmin("manage_feature_flags");
  } catch {
    notFound();
  }

  const flags = await readAdminFeatureFlags();

  return <FeatureFlagsClient flags={flags} />;
}
