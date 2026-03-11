"use client";

import { useEffect, useState } from "react";

export type MotionBudget = "full" | "lite";

function shouldUseLiteBudget() {
  if (typeof window === "undefined") return true;

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const canHoverFine = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
  const narrowViewport = window.innerWidth < 1024;
  const lowCpu = typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
    ? navigator.hardwareConcurrency <= 4
    : false;

  return reducedMotion || !canHoverFine || narrowViewport || lowCpu;
}

export function useMotionBudget() {
  const [budget, setBudget] = useState<MotionBudget>("lite");

  useEffect(() => {
    const apply = () => {
      setBudget(shouldUseLiteBudget() ? "lite" : "full");
    };
    apply();

    const onResize = () => apply();
    window.addEventListener("resize", onResize, { passive: true });

    const reduceMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hoverMedia = window.matchMedia("(hover: hover) and (pointer: fine)");
    const onMediaChange = () => apply();

    reduceMedia.addEventListener?.("change", onMediaChange);
    hoverMedia.addEventListener?.("change", onMediaChange);

    return () => {
      window.removeEventListener("resize", onResize);
      reduceMedia.removeEventListener?.("change", onMediaChange);
      hoverMedia.removeEventListener?.("change", onMediaChange);
    };
  }, []);

  return {
    budget,
    isLite: budget === "lite",
    isFull: budget === "full",
  };
}
