
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Providers } from "@/components/providers";
import { initWorkers } from "@/lib/worker-init";
import { auth } from "@/auth";
import { ImpersonationBanner } from "@/components/admin/ImpersonationBanner";

const appFont = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});
const headingFont = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-heading",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Zakrom",
  description: "AI destekli scraping, enrichment ve lead generation platformu.",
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
    <html lang="tr" className="scroll-smooth" suppressHydrationWarning>
      <body
        data-csp-nonce={nonce}
        className={cn(
          appFont.variable,
          headingFont.variable,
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
