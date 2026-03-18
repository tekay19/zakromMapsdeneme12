import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/auth/admin-guard";

import { AdminLayoutClient } from "./AdminLayoutClient";

export const metadata = {
    title: "Super Admin Paneli | Zakrom",
};

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        notFound();
    }

    return (
        <AdminLayoutClient userRole={admin.role} userEmail={admin.email} userName={admin.name}>
            {children}
        </AdminLayoutClient>
    );
}
