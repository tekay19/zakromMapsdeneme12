import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/auth/admin-guard";

import { CacheExplorerClient } from "./CacheExplorerClient";

export const metadata = {
    title: "Cache Yonetimi | Super Admin Paneli",
};

export default async function AdminCachePage() {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        notFound();
    }

    return <CacheExplorerClient adminRole={admin.role} />;
}
