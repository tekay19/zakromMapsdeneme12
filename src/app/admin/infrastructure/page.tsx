import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { InfrastructureClient } from "./InfrastructureClient";

export const metadata = {
    title: "Altyapı | Admin Panel"
};

export default async function AdminInfrastructurePage() {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    return <InfrastructureClient adminRole={admin.role} />;
}
