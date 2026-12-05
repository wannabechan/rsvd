"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Size a `position:fixed` overlay to the visual viewport so iOS Safari's
 * keyboard pan does not leave the dialog (and the page behind it) offset.
 */
export function useVisualViewportOverlay<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof window === "undefined") {
      return;
    }

    const vv = window.visualViewport;

    const sync = () => {
      if (!vv) {
        node.style.top = "0px";
        node.style.left = "0px";
        node.style.width = "";
        node.style.height = "";
        return;
      }
      node.style.top = `${Math.round(vv.offsetTop)}px`;
      node.style.left = `${Math.round(vv.offsetLeft)}px`;
      node.style.width = `${Math.round(vv.width)}px`;
      node.style.height = `${Math.round(vv.height)}px`;
    };

    node.style.right = "auto";
    node.style.bottom = "auto";
    sync();
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);

    return () => {
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      node.style.top = "";
      node.style.left = "";
      node.style.right = "";
      node.style.bottom = "";
      node.style.width = "";
      node.style.height = "";
    };
  }, []);

  return ref;
}
