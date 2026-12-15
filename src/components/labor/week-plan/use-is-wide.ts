"use client";

/**
 * True from 860 px wide, where a day's jobs fit on one line (planned, actual,
 * result, workers). Below that the tracking view puts today first and keeps
 * the other days closed. True on the server, so a desktop never flashes the
 * phone layout.
 */

import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 860px)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function snapshot(): boolean {
  return typeof window.matchMedia === "function" ? window.matchMedia(QUERY).matches : true;
}

export function useIsWide(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
