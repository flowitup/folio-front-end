"use client";

/**
 * True from 1024 px wide, where the week fits as a grid (one row per task,
 * one column per day). Below that the board is a list of cards. True on the
 * server, so a desktop never flashes the list; false where the width cannot
 * be asked.
 */

import { useSyncExternalStore } from "react";

export const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function snapshot(): boolean {
  return typeof window.matchMedia === "function" ? window.matchMedia(DESKTOP_QUERY).matches : false;
}

export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
