"use client";

import { useEffect } from "react";

export const RSVD_SHELL_MAIN_ATTR = "data-rsvd-shell-main";

/**
 * Freeze the mobile shell's scrolling `<main>` while a modal with inputs is
 * open. iOS Safari otherwise pans/scrolls the page behind `position:fixed`
 * dialogs on focus and often leaves the header clipped after the keyboard
 * dismisses.
 */
export function useLockShellScroll(active = true) {
  useEffect(() => {
    if (!active || typeof window === "undefined") {
      return;
    }

    const main = document.querySelector<HTMLElement>(`[${RSVD_SHELL_MAIN_ATTR}]`);
    const scrollTop = main?.scrollTop ?? 0;
    const previousOverflow = main?.style.overflow ?? "";

    if (main) {
      main.style.overflow = "hidden";
      main.scrollTop = scrollTop;
    }

    const pin = () => {
      if (main && main.scrollTop !== scrollTop) {
        main.scrollTop = scrollTop;
      }
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    pin();
    main?.addEventListener("scroll", pin);
    window.addEventListener("scroll", pin, { passive: true });
    window.visualViewport?.addEventListener("resize", pin);
    window.visualViewport?.addEventListener("scroll", pin);

    return () => {
      main?.removeEventListener("scroll", pin);
      window.removeEventListener("scroll", pin);
      window.visualViewport?.removeEventListener("resize", pin);
      window.visualViewport?.removeEventListener("scroll", pin);

      const restore = () => {
        if (main) {
          main.style.overflow = previousOverflow;
          main.scrollTop = scrollTop;
        }
        window.scrollTo(0, 0);
      };
      restore();
      // Keyboard dismiss animation finishes after unmount on iOS Safari.
      window.setTimeout(restore, 50);
      window.setTimeout(restore, 300);
    };
  }, [active]);
}
