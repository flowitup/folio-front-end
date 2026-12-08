"use client";

import { usePathname } from "next/navigation";

/** The Dự toán page keeps its frozen layout (L0-01): no right lane there. */
const NO_RIGHT_LANE = /\/projects\/[^/]+\/chiffrage(\/|$)/;

/**
 * The scaled desktop content box of the (app) layout (`.app-zoom`). From
 * 1360 px wide it keeps a 96 px lane on the right (globals.css), so the
 * floating chat button never sits on the last column of a page (design-spec
 * §4, J1-009, J3-005). The lane follows client navigation, which the server
 * layout does not re-render on.
 */
export function ZoomContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  return (
    <div className="app-zoom h-full" data-right-lane={NO_RIGHT_LANE.test(pathname) ? "off" : "on"}>
      {children}
    </div>
  );
}
