import { BarChart3, LayoutDashboard, Settings, Users } from "lucide-react";

export const DASHBOARD_NAVIGATION = [
  { name: "Kesfet", href: "/dashboard", icon: LayoutDashboard },
  { name: "Potansiyel Musteriler", href: "/dashboard/leads", icon: Users },
  { name: "Analizler", href: "/dashboard/analytics", icon: BarChart3 },
  { name: "Ayarlar", href: "/dashboard/settings", icon: Settings },
] as const;

export function isDashboardRouteActive(pathname: string, href: string) {
  if (href === "/dashboard") {
    return pathname === href;
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}
