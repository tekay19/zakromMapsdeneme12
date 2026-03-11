import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { AdminLayoutClient } from "./AdminLayoutClient";

export const metadata = {
    title: "Admin Panel | Zakrom",
};

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await auth();

    if (!session?.user?.id) {
        redirect("/auth/signin");
    }

    // Server-side role check (defense in depth — middleware already checks login)
    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, banned: true, email: true, name: true },
    });

    if (!user || user.banned) {
        redirect("/dashboard");
    }

    // Only SUPER_ADMIN can access
    if (user.role !== "SUPER_ADMIN") {
        redirect("/dashboard");
    }

    return (
        <AdminLayoutClient userRole={user.role} userEmail={user.email} userName={user.name}>
            {children}
        </AdminLayoutClient>
    );
}
