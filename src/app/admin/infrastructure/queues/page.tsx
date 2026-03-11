import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { QueuesExplorerClient } from "./QueuesExplorerClient";

export const metadata = {
    title: "Kuyruk Yönetimi | Admin Panel"
};

export default async function AdminQueuesPage() {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    return <QueuesExplorerClient adminRole={admin.role} />;
}
