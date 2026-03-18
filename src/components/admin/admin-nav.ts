import {
  LayoutDashboard,
  Users,
  CreditCard,
  Database,
  Server,
  ScrollText,
  Coins,
  Webhook,
  RotateCcw,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type AdminTabKey =
  | "overview"
  | "users"
  | "billing"
  | "refunds"
  | "credits"
  | "webhooks"
  | "cache"
  | "infrastructure"
  | "audit-log";

export type AdminNavItem = {
  name: string;
  key: AdminTabKey;
  icon: LucideIcon;
};

export const ADMIN_NAVIGATION: readonly AdminNavItem[] = [
  { name: "Genel Bakış", key: "overview", icon: LayoutDashboard },
  { name: "Kullanıcılar", key: "users", icon: Users },
  { name: "Finans", key: "billing", icon: CreditCard },
  { name: "Refunds", key: "refunds", icon: RotateCcw },
  { name: "Kredi Hareketleri", key: "credits", icon: Coins },
  { name: "Stripe Webhooks", key: "webhooks", icon: Webhook },
  { name: "Cache", key: "cache", icon: Database },
  { name: "Altyapı", key: "infrastructure", icon: Server },
  { name: "Audit Log", key: "audit-log", icon: ScrollText },
];
