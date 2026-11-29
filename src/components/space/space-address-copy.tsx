"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import {
  formatSpaceAddressClipboardText,
  SPACE_ADDRESS_COPIED_MESSAGE,
} from "@/domain/space";
import { routes } from "@/lib/routes";

const COPIED_FLASH_MS = 1000;

type SpaceAddressCopyProps = {
  spaceId: string;
  name: string;
  address: string;
  className?: string;
};

/** Clickable address line — copies `[name] address | detailUrl`, flashes confirm. */
export function SpaceAddressCopy({
  spaceId,
  name,
  address,
  className = "",
}: SpaceAddressCopyProps) {
  const { user, isLoggedIn } = useAuth();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!address.trim()) {
    return null;
  }

  async function handleCopy() {
    const pageUrl = new URL(routes.spaceDetail(spaceId), window.location.origin);
    const sharerNickname = user?.nickname?.trim();
    if (isLoggedIn && sharerNickname) {
      pageUrl.searchParams.set("from", sharerNickname);
    }
    const text = formatSpaceAddressClipboardText({
      name,
      address,
      pageUrl: pageUrl.toString(),
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setCopied(true);
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, COPIED_FLASH_MS);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`${name} 주소 복사`}
      className={`max-w-full text-left transition ${className}`}
    >
      {copied ? SPACE_ADDRESS_COPIED_MESSAGE : address}
    </button>
  );
}
