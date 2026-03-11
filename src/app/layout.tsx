
import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Providers } from "@/components/providers";
import { initWorkers } from "@/lib/worker-init";
import { auth } from "@/auth";
import { ImpersonationBanner } from "@/components/admin/ImpersonationBanner";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });

export const metadata: Metadata = {
  title: "Zakrom - Marketing Leads",
  description: "Find high-quality B2B leads globally.",
};

if (typeof window === "undefined") {
  initWorkers();
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") || undefined;
  const session = await auth();

  return (
    <html lang="en" className="scroll-smooth" suppressHydrationWarning>
      <body
        data-csp-nonce={nonce}
        className={cn(
          inter.variable,
          outfit.variable,
          "min-h-screen bg-background font-sans antialiased text-foreground"
        )}
      >
        {(session?.user as any)?.isImpersonating && (
          <ImpersonationBanner email={session?.user?.email || "Bilinmeyen Kullanıcı"} />
        )}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
