import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { CacheExplorerClient } from "./CacheExplorerClient";

export const metadata = {
    title: "Cache Yönetimi | Admin Panel"
};

export default async function AdminCachePage() {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    return <CacheExplorerClient adminRole={admin.role} />;
}
