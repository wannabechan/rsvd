"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { isOwnerPath, routes } from "@/lib/routes";

type ProfileEnterContextValue = {
  /** Profile header should slide down from the top. */
  headerEntering: boolean;
  /** Profile settings body may render (after header enter finishes). */
  showProfileBody: boolean;
  completeHeaderEnter: () => void;
};

const ProfileEnterContext = createContext<ProfileEnterContextValue>({
  headerEntering: false,
  showProfileBody: true,
  completeHeaderEnter: () => {},
});

export function useProfileEnter() {
  return useContext(ProfileEnterContext);
}

/**
 * External → /profile: header slides down, then body shows.
 * /owner* → /profile: no header enter (submenu return).
 * Refresh/deep-link on /profile: no enter anim.
 */
export function ProfileEnterProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);
  const [headerEntering, setHeaderEntering] = useState(false);
  const [showProfileBody, setShowProfileBody] = useState(true);

  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;

    if (pathname !== routes.profile) {
      setHeaderEntering(false);
      setShowProfileBody(true);
      return;
    }

    // First paint on /profile (refresh / deep link) — show immediately.
    if (prev === null) {
      setHeaderEntering(false);
      setShowProfileBody(true);
      return;
    }

    if (prev === routes.profile) {
      return;
    }

    // Returning from owner submenu — keep header as-is, show body.
    if (isOwnerPath(prev)) {
      setHeaderEntering(false);
      setShowProfileBody(true);
      return;
    }

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setHeaderEntering(false);
      setShowProfileBody(true);
      return;
    }

    setHeaderEntering(true);
    setShowProfileBody(false);
  }, [pathname]);

  const completeHeaderEnter = useCallback(() => {
    setHeaderEntering(false);
    setShowProfileBody(true);
  }, []);

  // Fallback if animationend is skipped (tab background, reduced motion race, etc.).
  useEffect(() => {
    if (!headerEntering) {
      return;
    }
    const timer = window.setTimeout(() => {
      completeHeaderEnter();
    }, 520);
    return () => window.clearTimeout(timer);
  }, [headerEntering, completeHeaderEnter]);

  return (
    <ProfileEnterContext.Provider
      value={{ headerEntering, showProfileBody, completeHeaderEnter }}
    >
      {children}
    </ProfileEnterContext.Provider>
  );
}
