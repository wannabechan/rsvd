"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

type OwnerExitContextValue = {
  /** SiteHeader registers the choreographed ← leave (header back only). */
  setLeaveHandler: (handler: (() => void) | null) => void;
  /** Same as the owner-page header ← — not used by edit cancel (→ 사장님홈). */
  leaveToProfile: () => void;
}

const OwnerExitContext = createContext<OwnerExitContextValue>({
  setLeaveHandler: () => {},
  leaveToProfile: () => {},
});

export function useOwnerExit() {
  return useContext(OwnerExitContext);
}

export function OwnerExitProvider({ children }: { children: ReactNode }) {
  const handlerRef = useRef<(() => void) | null>(null);

  const setLeaveHandler = useCallback((handler: (() => void) | null) => {
    handlerRef.current = handler;
  }, []);

  const leaveToProfile = useCallback(() => {
    handlerRef.current?.();
  }, []);

  const value = useMemo(
    () => ({ setLeaveHandler, leaveToProfile }),
    [setLeaveHandler, leaveToProfile],
  );

  return (
    <OwnerExitContext.Provider value={value}>
      {children}
    </OwnerExitContext.Provider>
  );
}
