
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import DashboardLayoutClient from "./DashboardLayoutClient";

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await auth();
    if (!session?.user?.id) {
        redirect("/auth/signin?reason=session_expired&callbackUrl=%2Fdashboard");
    }

    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { id: true, banned: true },
    });

    if (!user || user.banned) {
        redirect("/auth/restricted?reason=banned");
    }

    return <DashboardLayoutClient>{children}</DashboardLayoutClient>;
}
