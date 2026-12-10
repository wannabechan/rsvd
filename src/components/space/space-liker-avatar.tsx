import type { CSSProperties } from "react";
import {
  avatarToneForEmail,
  emailFromUserId,
  emailInitial,
} from "@/domain/auth";
import type { SpaceReserver } from "@/domain/space";

type SpaceLikerAvatarProps = {
  reserver: SpaceReserver;
  className: string;
  textClassName?: string;
  /** Negative margin overlap for list stacks. */
  style?: CSSProperties;
};

/**
 * Liked-user avatar in stacks. Real photo when present; otherwise the same
 * email-initial glyph as the header profile (never a random stock photo).
 */
export function SpaceLikerAvatar({
  reserver,
  className,
  textClassName = "text-[0.65rem]",
  style,
}: SpaceLikerAvatarProps) {
  if (reserver.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={reserver.imageUrl}
        alt=""
        loading="lazy"
        decoding="async"
        className={`rounded-full object-cover ${className}`}
        style={style}
      />
    );
  }

  const email = emailFromUserId(reserver.id);
  if (email) {
    const tone = avatarToneForEmail(email);
    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center rounded-full font-medium leading-none ${className} ${textClassName}`}
        style={{
          ...style,
          backgroundColor: tone.background,
          color: tone.foreground,
        }}
      >
        {emailInitial(email)}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full bg-rsvd-tint font-medium text-rsvd-brand ${className} ${textClassName}`}
      style={style}
    >
      ·
    </span>
  );
}
