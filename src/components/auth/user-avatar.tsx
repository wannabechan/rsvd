"use client";

import { avatarToneForEmail, emailInitial, type AuthUser } from "@/domain/auth";

type AvatarRingUser = Pick<
  AuthUser,
  "email" | "avatarUrl" | "role" | "ownerVerified" | "hasActiveStaffDesk"
>;

type UserAvatarProps = {
  user: Pick<AuthUser, "email" | "avatarUrl" | "role" | "ownerVerified"> &
    Partial<Pick<AuthUser, "hasActiveStaffDesk">>;
  sizeClassName?: string;
  textClassName?: string;
};

/** admin / ownerVerified / active staff get a privilege ring. */
export function hasPrivilegeAvatarRing(
  user: Pick<AuthUser, "role" | "ownerVerified"> &
    Partial<Pick<AuthUser, "hasActiveStaffDesk">>,
): boolean {
  return (
    user.role === "admin" ||
    user.ownerVerified ||
    Boolean(user.hasActiveStaffDesk)
  );
}

/**
 * admin → success; owner(ownerVerified) → accent; active staff → text-muted;
 * others → none. Higher privilege wins.
 */
function privilegeRingClass(
  user: Pick<AuthUser, "role" | "ownerVerified"> &
    Partial<Pick<AuthUser, "hasActiveStaffDesk">>,
): string {
  if (user.role === "admin") {
    return "ring-[3px] ring-rsvd-success";
  }
  if (user.ownerVerified) {
    return "ring-[3px] ring-rsvd-accent";
  }
  if (user.hasActiveStaffDesk) {
    return "ring-[3px] ring-rsvd-text-muted";
  }
  return "";
}

export function UserAvatar({
  user,
  sizeClassName = "h-8 w-8",
  textClassName = "text-sm",
}: UserAvatarProps) {
  const tone = avatarToneForEmail(user.email);
  const initial = emailInitial(user.email);
  const ringUser: AvatarRingUser = {
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role,
    ownerVerified: user.ownerVerified,
    hasActiveStaffDesk: Boolean(user.hasActiveStaffDesk),
  };
  const ringClass = privilegeRingClass(ringUser);

  if (user.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.avatarUrl}
        alt=""
        loading="lazy"
        decoding="async"
        className={`shrink-0 rounded-full object-cover ${sizeClassName} ${ringClass}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-medium leading-none ${sizeClassName} ${textClassName} ${ringClass}`}
      style={{ backgroundColor: tone.background, color: tone.foreground }}
    >
      {initial}
    </span>
  );
}
