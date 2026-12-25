"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const INITIAL = 40;
const CHUNK = 24;

export function useProgressiveCount(total: number, epoch: string, floor = INITIAL): {
  count: number;
  sentinelRef: RefObject<HTMLDivElement | null>;
} {
  const start = Math.min(Math.max(total, 0), Math.max(floor, INITIAL));
  const [count, setCount] = useState(() => (total <= 0 ? 0 : start || Math.min(INITIAL, total)));
  const epochRef = useRef(epoch);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (epochRef.current !== epoch) {
      epochRef.current = epoch;
      setCount(total <= floor ? total : Math.min(total, Math.max(floor, INITIAL)));
      return;
    }
    setCount((prev) => {
      if (total <= floor) return total;
      if (prev <= 0) return Math.min(total, Math.max(floor, INITIAL));
      return Math.min(total, Math.max(prev, Math.min(total, Math.max(floor, INITIAL))));
    });
  }, [epoch, total, floor]);

  useEffect(() => {
    if (count >= total) return;
    const bump = () => {
      setCount((prev) => (prev >= total ? prev : Math.min(total, prev + CHUNK)));
    };
    const node = sentinelRef.current;
    const observer = typeof IntersectionObserver === "undefined" || !node
      ? null
      : new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) bump();
      }, { rootMargin: "480px 0px" });
    if (node && observer) observer.observe(node);
    return () => {
      observer?.disconnect();
    };
  }, [count, total]);

  useEffect(() => {
    if (total <= Math.max(floor, INITIAL)) return;
    const idle = window.setTimeout(() => {
      setCount((prev) => (prev >= total ? prev : Math.min(total, Math.max(prev, Math.max(floor, INITIAL)) + CHUNK)));
    }, 220);
    return () => window.clearTimeout(idle);
  }, [epoch, total, floor]);

  return { count: Math.min(count, total), sentinelRef };
}
