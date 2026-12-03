"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { isAdminPath, routes } from "@/lib/routes";

const BODY_NAV_TIMEOUT_MS = 10_000;

type ChromeBodyNavContextValue = {
  /** True from tab/nav intent until the destination body is ready. */
  isChromeBodyLoading: boolean;
  /** Target href passed to beginChromeBodyNav (may update mid-flight). */
  pendingHref: string | null;
  /**
   * Immediately cover the body with “불러오는 중…” then navigate.
   * Call before router.push/replace for profile chrome / owner / admin tabs.
   */
  beginChromeBodyNav: (href: string) => void;
  /** Destination page finished its initial body render/load. */
  endChromeBodyNav: () => void;
};

const ChromeBodyNavContext = createContext<ChromeBodyNavContextValue>({
  isChromeBodyLoading: false,
  pendingHref: null,
  beginChromeBodyNav: () => {},
  endChromeBodyNav: () => {},
});

export function useChromeBodyNav() {
  return useContext(ChromeBodyNavContext);
}

function normalizePath(path: string): string {
  // usePathname() omits query/hash, so strip them from target hrefs
  // (e.g. /owner/edit?spaceId=...) before comparing.
  const withoutHash = path.split("#", 1)[0] ?? "";
  const withoutQuery = withoutHash.split("?", 1)[0] ?? "";
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || "/";
}

/** True when `pathname` is the navigated destination (or admin subtree). */
export function chromeBodyNavPathMatches(
  pathname: string,
  target: string,
): boolean {
  const path = normalizePath(pathname);
  const dest = normalizePath(target);
  if (path === dest) {
    return true;
  }
  if (dest === routes.admin && isAdminPath(path)) {
    return true;
  }
  if (dest !== "/" && path.startsWith(`${dest}/`)) {
    return true;
  }
  return false;
}

/**
 * Call from destination pages when the first meaningful body paint is ready.
 * No-ops unless a chrome body nav is in flight and the path matches.
 */
export function useEndChromeBodyNavWhen(ready: boolean) {
  const pathname = usePathname();
  const { isChromeBodyLoading, pendingHref, endChromeBodyNav } =
    useChromeBodyNav();

  useEffect(() => {
    if (!isChromeBodyLoading || !ready) {
      return;
    }
    if (pendingHref && !chromeBodyNavPathMatches(pathname, pendingHref)) {
      return;
    }
    endChromeBodyNav();
  }, [
    ready,
    isChromeBodyLoading,
    pendingHref,
    pathname,
    endChromeBodyNav,
  ]);
}

export function ChromeBodyNavProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [isChromeBodyLoading, setIsChromeBodyLoading] = useState(false);
  const timeoutRef = useRef<number | null>(null);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const clearTimeoutRef = useCallback(() => {
    if (timeoutRef.current != null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const endChromeBodyNav = useCallback(() => {
    clearTimeoutRef();
    setIsChromeBodyLoading(false);
    setPendingHref(null);
  }, [clearTimeoutRef]);

  const beginChromeBodyNav = useCallback(
    (href: string) => {
      const dest = normalizePath(href.trim() || "/");
      if (!dest) {
        return;
      }
      // Already on the destination with no pending nav — skip flash.
      if (
        !isChromeBodyLoading &&
        chromeBodyNavPathMatches(pathnameRef.current, dest)
      ) {
        return;
      }
      clearTimeoutRef();
      setPendingHref(dest);
      setIsChromeBodyLoading(true);
      timeoutRef.current = window.setTimeout(() => {
        setIsChromeBodyLoading(false);
        setPendingHref(null);
        timeoutRef.current = null;
      }, BODY_NAV_TIMEOUT_MS);
    },
    [clearTimeoutRef, isChromeBodyLoading],
  );

  useEffect(() => () => clearTimeoutRef(), [clearTimeoutRef]);

  const value = useMemo(
    () => ({
      isChromeBodyLoading,
      pendingHref,
      beginChromeBodyNav,
      endChromeBodyNav,
    }),
    [
      isChromeBodyLoading,
      pendingHref,
      beginChromeBodyNav,
      endChromeBodyNav,
    ],
  );

  return (
    <ChromeBodyNavContext.Provider value={value}>
      {children}
    </ChromeBodyNavContext.Provider>
  );
}

/**
 * Covers the body (below mobile header, or full viewport for admin) while
 * chrome tab navigation is in flight — hides the previous page immediately.
 */
export function ChromeBodyNavOverlay() {
  const pathname = usePathname();
  const { isChromeBodyLoading, pendingHref } = useChromeBodyNav();
  if (!isChromeBodyLoading) {
    return null;
  }

  const adminTransition =
    (pendingHref != null && isAdminPath(pendingHref)) || isAdminPath(pathname);

  if (adminTransition) {
    return (
      <div className="fixed inset-0 z-[200] bg-rsvd-bg">
        <ChromeBodyLoadingMessage className="flex min-h-dvh items-center justify-center px-6" />
      </div>
    );
  }

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[200] mx-auto max-w-[480px] bg-rsvd-surface pt-[env(safe-area-inset-top)]"
      style={{ top: "calc(env(safe-area-inset-top, 0px) + 4.5rem)" }}
    >
      <ChromeBodyLoadingMessage />
    </div>
  );
}
