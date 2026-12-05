"use client";

import { useEffect, useState } from "react";

/**
 * True while the mobile virtual keyboard is likely open.
 *
 * Compares visualViewport height to a resting baseline. Using
 * `window.innerHeight - vv.height` fails on Chrome Android when
 * `interactive-widget: resizes-content` shrinks both together.
 */
export function useVirtualKeyboardOpen(minOcclusionPx = 120): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const vv = window.visualViewport;

    const readHeight = () =>
      Math.round(vv?.height ?? window.innerHeight);

    let baseline = readHeight();

    const sync = () => {
      const height = readHeight();
      const occlusion = baseline - height;
      if (occlusion < minOcclusionPx / 2) {
        // Resting (or URL-bar tweak): keep baseline fresh while closed.
        baseline = Math.max(baseline, height);
        setOpen(false);
        return;
      }
      setOpen(true);
    };

    sync();
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [minOcclusionPx]);

  return open;
}
