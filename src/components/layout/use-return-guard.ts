"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  LAST_ACTIVE_STORAGE_KEY,
  parseLastActiveAt,
  resolveReturnGuard,
} from "@/domain/return-guard";
import { isHomePathname, majorEditCancelPath, routes } from "@/lib/routes";

/** While the app is visible, stamp activity this often (keeps the 1h rule honest). */
const HEARTBEAT_MS = 30_000;

function readLastActive(): number | null {
  try {
    return parseLastActiveAt(window.localStorage.getItem(LAST_ACTIVE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeLastActive(at: number) {
  try {
    window.localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(at));
  } catch {
    // Private mode / storage disabled — the guard simply skips.
  }
}

/**
 * Return guard (user-confirmed): away 1h+ → default home (`/space`);
 * away 5min+ on a major store-edit form → that form's cancel destination.
 * Silent navigation — no toast/modal.
 *
 * "Away" = the tab loses visibility (app switch, minimize, tab switch,
 * browser close). The leave instant is persisted in localStorage, so a cold
 * reopen (browser restart) is judged the same way as an in-page return.
 */
export function useReturnGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    function checkAndStamp() {
      const now = Date.now();
      const current = pathnameRef.current;
      const cancelPath = majorEditCancelPath(current);
      const decision = resolveReturnGuard({
        now,
        lastActiveAt: readLastActive(),
        isHome: isHomePathname(current),
        isMajorEdit: cancelPath !== null,
      });
      if (decision === "cancel-edit" && cancelPath) {
        router.replace(cancelPath);
      } else if (decision === "home") {
        router.replace(routes.spaceList);
      }
      writeLastActive(now);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        // Stamp the leave instant precisely; heartbeat stops while hidden.
        writeLastActive(Date.now());
        return;
      }
      if (document.visibilityState === "visible") {
        checkAndStamp();
      }
    }

    function onFocus() {
      checkAndStamp();
    }

    function onPageShow() {
      // Covers bfcache restore and cold reopen.
      checkAndStamp();
    }

    // Cold load / reopen: judge the stored leave instant immediately.
    checkAndStamp();

    const heartbeat = window.setInterval(() => {
      if (!document.hidden) {
        writeLastActive(Date.now());
      }
    }, HEARTBEAT_MS);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
}
