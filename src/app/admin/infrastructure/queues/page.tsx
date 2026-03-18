import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/auth/admin-guard";

import { QueuesExplorerClient } from "./QueuesExplorerClient";

export const metadata = {
    title: "Kuyruk Yonetimi | Super Admin Paneli",
};

export default async function AdminQueuesPage() {
    let admin;
    try {
        admin = await requireAdmin("manage_background_queues");
    } catch {
        notFound();
    }

    return <QueuesExplorerClient adminRole={admin.role} />;
}
