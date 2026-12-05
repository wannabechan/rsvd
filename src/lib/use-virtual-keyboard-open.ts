"use client";

import { useEffect, useState } from "react";

/**
 * True while the mobile virtual keyboard is likely open.
 * Uses visualViewport shrinkage vs the layout viewport (iOS Safari / Chrome).
 */
export function useVirtualKeyboardOpen(minOcclusionPx = 120): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      return;
    }

    const sync = () => {
      const occlusion = Math.round(window.innerHeight - vv.height - vv.offsetTop);
      setOpen(occlusion >= minOcclusionPx);
    };

    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [minOcclusionPx]);

  return open;
}
