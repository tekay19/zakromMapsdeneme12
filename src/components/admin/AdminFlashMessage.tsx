"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  message: {
    type: "success" | "error";
    text: string;
  } | null;
};

export function AdminFlashMessage({ message }: Props) {
  if (!message) return null;

  const Icon = message.type === "success" ? CheckCircle2 : AlertTriangle;

  return (
    <div
      className={cn(
        "rounded-2xl border px-4 py-3 text-sm font-semibold flex items-center gap-3",
        message.type === "success"
          ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
          : "border-red-500/20 bg-red-500/10 text-red-300",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span>{message.text}</span>
    </div>
  );
}
