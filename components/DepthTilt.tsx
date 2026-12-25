"use client";

import type { PointerEvent } from "react";

function finePointer() {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function depthTiltHandlers() {
  return {
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (event.pointerType !== "mouse" || !finePointer()) return;
      const node = event.currentTarget;
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      node.style.setProperty("--tilt-x", `${(-y * 6).toFixed(2)}deg`);
      node.style.setProperty("--tilt-y", `${(x * 6).toFixed(2)}deg`);
      node.style.setProperty("--glow-x", `${((x + 0.5) * 100).toFixed(1)}%`);
      node.style.setProperty("--glow-y", `${((y + 0.5) * 100).toFixed(1)}%`);
    },
    onPointerLeave(event: PointerEvent<HTMLElement>) {
      const node = event.currentTarget;
      node.style.removeProperty("--tilt-x");
      node.style.removeProperty("--tilt-y");
      node.style.removeProperty("--glow-x");
      node.style.removeProperty("--glow-y");
    },
  };
}
