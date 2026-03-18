import { notFound } from "next/navigation";

import { getDatabaseBackupConfig } from "@/lib/admin/database-backups";
import { requireAdmin } from "@/lib/auth/admin-guard";

import { InfrastructureClient } from "./InfrastructureClient";

export const metadata = {
    title: "Altyapi | Super Admin Paneli",
};

export default async function AdminInfrastructurePage() {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
        notFound();
    }

  const backupConfig = getDatabaseBackupConfig();

  return <InfrastructureClient adminRole={admin.role} backupConfig={backupConfig} />;
}
