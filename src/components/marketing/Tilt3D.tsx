"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

type Tilt3DProps = {
  children: React.ReactNode;
  className?: string;
  wrapperClassName?: string;
  maxTilt?: number;
  disabled?: boolean;
};

function supportsFineHover() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function Tilt3D({
  children,
  className,
  wrapperClassName,
  maxTilt = 7,
  disabled = false,
}: Tilt3DProps) {
  const frameRef = useRef<number | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);

  const setVars = (rx: number, ry: number, gx: number, gy: number) => {
    const node = nodeRef.current;
    if (!node) return;
    node.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    node.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
    node.style.setProperty("--gx", `${gx.toFixed(2)}%`);
    node.style.setProperty("--gy", `${gy.toFixed(2)}%`);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !supportsFineHover()) return;
    const node = nodeRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;

    const ry = (px - 0.5) * (maxTilt * 2);
    const rx = (0.5 - py) * (maxTilt * 2);
    const gx = px * 100;
    const gy = py * 100;

    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
    }

    frameRef.current = requestAnimationFrame(() => {
      setVars(rx, ry, gx, gy);
      frameRef.current = null;
    });
  };

  const handlePointerLeave = () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    setVars(0, 0, 50, 50);
  };

  return (
    <div className={cn("public-perspective", wrapperClassName)}>
      <div
        ref={nodeRef}
        className={cn("tilt-shell gpu-layer", className)}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {children}
        <span className="tilt-gloss" aria-hidden="true" />
      </div>
    </div>
  );
}
