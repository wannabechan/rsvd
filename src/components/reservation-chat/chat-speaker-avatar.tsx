"use client";

import { useEffect, useState } from "react";
import { avatarToneForEmail, emailInitial } from "@/domain/auth";

type ChatSpeakerAvatarProps = {
  /** Preferred photo URL (profile / store hero). */
  imageUrl?: string | null;
  /** Email for letter+tone fallback when no usable image. */
  email?: string | null;
  /** Brand / store glyph when there is no photo or email. */
  fallbackSrc?: string | null;
  className?: string;
};

/**
 * Circular speaker glyph for reservation-chat labels.
 * Photo → email initial → brand/store fallback.
 */
export function ChatSpeakerAvatar({
  imageUrl,
  email,
  fallbackSrc,
  className = "h-5 w-5",
}: ChatSpeakerAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const photoSrc = imageUrl?.trim() || "";
  const fallbackSrcValue = fallbackSrc?.trim() || "";

  useEffect(() => {
    setImageFailed(false);
  }, [photoSrc]);

  useEffect(() => {
    setFallbackFailed(false);
  }, [fallbackSrcValue]);

  const photo = !imageFailed && photoSrc ? photoSrc : "";
  const fallback = !fallbackFailed && fallbackSrcValue ? fallbackSrcValue : "";

  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt=""
        onError={() => setImageFailed(true)}
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }

  const normalizedEmail = (email ?? "").trim().toLowerCase();
  if (normalizedEmail.includes("@")) {
    const tone = avatarToneForEmail(normalizedEmail);
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full text-[0.65rem] font-medium leading-none ${className}`}
        style={{ backgroundColor: tone.background, color: tone.foreground }}
      >
        {emailInitial(normalizedEmail)}
      </span>
    );
  }

  if (fallback) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fallback}
        alt=""
        onError={() => setFallbackFailed(true)}
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-rsvd-tint text-[0.65rem] font-medium text-rsvd-brand ${className}`}
    >
      ·
    </span>
  );
}
