"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AdminAddressSearchField } from "@/components/admin/admin-address-search-field";
import { AdminSpaceImageField } from "@/components/admin/admin-space-image-field";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useAuth } from "@/components/auth/auth-context";
import { UserAvatar } from "@/components/auth/user-avatar";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  ADMIN_SPACE_REQUIRED_FIELD_MESSAGE,
  adminSpaceMissingRequiredFields,
  isAdditionalOwnerStore,
  noticesToEditableText,
  SPACE_HERO_IMAGE_MAX,
  SPACE_INVITE_CHANNEL_DEFAULT,
  SPACE_INVITE_HANDLE_ADDITIONAL_PLACEHOLDER,
  SPACE_MENU_IMAGES_MAX,
  SPACE_NAME_PLACEHOLDER,
  SPACE_NOTICE_PLACEHOLDER,
  SPACE_OTHER_IMAGES_MAX,
  type AdminSpace,
  type AdminSpaceRequiredFieldKey,
  type WeekdayKey,
  type WeekdaySchedule,
} from "@/domain/admin-space";
import { BusinessRegistrationField } from "@/components/space/business-registration-field";
import {
  businessRegistrationFormFromStored,
  businessRegistrationPayload,
  businessRegistrationSaveError,
  emptyBusinessRegistrationForm,
} from "@/domain/business-registration";
import { prepareAvatarWebp } from "@/lib/prepare-avatar-image";
import { routes } from "@/lib/routes";

const BUSINESS_REGISTRATION_DOM_ID = "owner-space-field-businessRegistration";

const PROFILE_IMAGE_BUTTON =
  "inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border px-4 text-sm font-medium transition disabled:border-rsvd-disabled-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg";

type FieldErrors = Partial<Record<AdminSpaceRequiredFieldKey, string>>;

type FormSnapshot = {
  name: string;
  address: string;
  addressDetail: string;
  contact: string;
  adminEmail: string;
  inviteChannel: string;
  inviteHandle: string;
  noticesText: string;
  profileImage: string;
  heroImages: string[];
  menuImages: string[];
  otherImages: string[];
  bookingBufferDays: string;
  maxBookingDays: string;
  minPartySize: string;
  maxPartySize: string;
  active: boolean;
};

function fieldDomId(key: AdminSpaceRequiredFieldKey): string {
  return `owner-space-field-${key}`;
}

function snapshotFromSpace(space: AdminSpace): FormSnapshot {
  return {
    name: space.name,
    address: space.address,
    addressDetail: space.addressDetail || "",
    contact: space.contact,
    adminEmail: space.adminEmail,
    inviteChannel: space.inviteChannel || SPACE_INVITE_CHANNEL_DEFAULT,
    inviteHandle: space.inviteHandle || "",
    noticesText: noticesToEditableText(space.notices),
    profileImage: space.profileImage ?? "",
    heroImages: space.heroImage ? [space.heroImage] : [],
    menuImages: [...space.menuImages],
    otherImages: [...space.otherImages],
    bookingBufferDays: String(space.bookingBufferDays),
    maxBookingDays: String(space.maxBookingDays),
    minPartySize: String(space.minPartySize),
    maxPartySize: String(space.maxPartySize),
    active: space.active,
  };
}

function applySnapshot(
  snap: FormSnapshot,
  setters: {
    setName: (v: string) => void;
    setAddress: (v: string) => void;
    setAddressDetail: (v: string) => void;
    setContact: (v: string) => void;
    setAdminEmail: (v: string) => void;
    setInviteChannel: (v: string) => void;
    setInviteHandle: (v: string) => void;
    setNoticesText: (v: string) => void;
    setProfileImage: (v: string) => void;
    setHeroImages: (v: string[]) => void;
    setMenuImages: (v: string[]) => void;
    setOtherImages: (v: string[]) => void;
    setBookingBufferDays: (v: string) => void;
    setMaxBookingDays: (v: string) => void;
    setMinPartySize: (v: string) => void;
    setMaxPartySize: (v: string) => void;
    setActive: (v: boolean) => void;
  },
) {
  setters.setName(snap.name);
  setters.setAddress(snap.address);
  setters.setAddressDetail(snap.addressDetail);
  setters.setContact(snap.contact);
  setters.setAdminEmail(snap.adminEmail);
  setters.setInviteChannel(snap.inviteChannel);
  setters.setInviteHandle(snap.inviteHandle);
  setters.setNoticesText(snap.noticesText);
  setters.setProfileImage(snap.profileImage);
  setters.setHeroImages([...snap.heroImages]);
  setters.setMenuImages([...snap.menuImages]);
  setters.setOtherImages([...snap.otherImages]);
  setters.setBookingBufferDays(snap.bookingBufferDays);
  setters.setMaxBookingDays(snap.maxBookingDays);
  setters.setMinPartySize(snap.minPartySize);
  setters.setMaxPartySize(snap.maxPartySize);
  setters.setActive(snap.active);
}

/**
 * Mobile 매장정보관리 — one attribute per row; cancel/save → 사장님홈.
 * mode="new" is the complete-info entry for "+" (POST /api/owner/spaces).
 */
export function OwnerSpaceEditForm({ mode = "edit" }: { mode?: "edit" | "new" }) {
  const isNew = mode === "new";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const spaceIdParam = isNew ? "" : (searchParams.get("spaceId") ?? "");
  const { user, isReady, isLoggedIn } = useAuth();
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [addressDetail, setAddressDetail] = useState("");
  const [contact, setContact] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [inviteChannel, setInviteChannel] = useState(
    SPACE_INVITE_CHANNEL_DEFAULT,
  );
  const [inviteHandle, setInviteHandle] = useState("");
  const [noticesText, setNoticesText] = useState("");
  // "" = follow the owner account's personal profile image.
  const [profileImage, setProfileImage] = useState("");
  const [profileImageBusy, setProfileImageBusy] = useState(false);
  const [profileImageError, setProfileImageError] = useState<string | null>(
    null,
  );
  const profileImageInputRef = useRef<HTMLInputElement | null>(null);
  const [heroImages, setHeroImages] = useState<string[]>([]);
  const [menuImages, setMenuImages] = useState<string[]>([]);
  const [otherImages, setOtherImages] = useState<string[]>([]);
  const [bookingBufferDays, setBookingBufferDays] = useState("0");
  const [maxBookingDays, setMaxBookingDays] = useState("30");
  const [minPartySize, setMinPartySize] = useState("1");
  const [maxPartySize, setMaxPartySize] = useState("4");
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  // 사업자등록증: verification lives only in this page state until 저장.
  const [businessForm, setBusinessForm] = useState(
    emptyBusinessRegistrationForm,
  );
  const [businessError, setBusinessError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // 내 매장 전체 (최근 등록순). 첫 행 = "이전 매장 정보 복사" 대상.
  const [ownedSpaces, setOwnedSpaces] = useState<AdminSpace[]>([]);
  const previousSpace = isNew ? (ownedSpaces[0] ?? null) : null;
  // 복사 시에만 영업시간을 함께 가져옵니다 (예외일은 제외).
  const [copiedWeeklyHours, setCopiedWeeklyHours] = useState<
    Record<WeekdayKey, WeekdaySchedule> | null
  >(null);

  const setters = {
    setName,
    setAddress,
    setAddressDetail,
    setContact,
    setAdminEmail,
    setInviteChannel,
    setInviteHandle,
    setNoticesText,
    setProfileImage,
    setHeroImages,
    setMenuImages,
    setOtherImages,
    setBookingBufferDays,
    setMaxBookingDays,
    setMinPartySize,
    setMaxPartySize,
    setActive,
  };

  // Owned stores: copy source (new) + 2nd+ store detection (invite id hint).
  useEffect(() => {
    if (!isReady || !isLoggedIn || !user?.email || !user.ownerVerified) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/owner/spaces", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok?: boolean;
          spaces?: AdminSpace[];
        };
        if (!cancelled && response.ok && data.ok && data.spaces) {
          setOwnedSpaces(data.spaces);
        }
      } catch {
        // Optional — the form still works without it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, user?.email, user?.ownerVerified]);

  // 새 매장 화면은 나갔다가 다시 들어오면 빈 폼으로 초기화합니다.
  // (라우터 캐시가 이전 화면 상태를 복원하는 경우에도 보장합니다.)
  const leftNewFormRef = useRef(false);
  useEffect(() => {
    if (!isNew) {
      return;
    }
    if (pathname !== routes.ownerNewSpace) {
      leftNewFormRef.current = true;
      return;
    }
    if (!leftNewFormRef.current) {
      return;
    }
    leftNewFormRef.current = false;
    setName("");
    setAddress("");
    setAddressDetail("");
    setContact("");
    setAdminEmail(user?.email ?? "");
    setInviteChannel(SPACE_INVITE_CHANNEL_DEFAULT);
    setInviteHandle("");
    setNoticesText("");
    setProfileImage("");
    setProfileImageError(null);
    setHeroImages([]);
    setMenuImages([]);
    setOtherImages([]);
    setBookingBufferDays("0");
    setMaxBookingDays("30");
    setMinPartySize("1");
    setMaxPartySize("4");
    setActive(true);
    setError(null);
    setFieldErrors({});
    setBusinessForm(emptyBusinessRegistrationForm());
    setBusinessError(null);
    setCopiedWeeklyHours(null);
    setConfirmOpen(false);
  }, [isNew, pathname, user?.email]);

  useEffect(() => {
    // No ownerVerified gate here: a just-verified user can mount before the
    // profile state catches up, and an early return would strand the form on
    // its loading state forever. The server enforces owner session (403 when
    // unverified → proper error), and the deps retry when verification flips.
    if (!isReady || !isLoggedIn || !user?.email) {
      return;
    }
    if (isNew) {
      // Fresh form: 사장님 계정의 프로필 이미지가 기본으로 보입니다.
      // Defer to avoid sync setState-in-effect lint noise.
      const timer = window.setTimeout(() => {
        setAdminEmail(user.email);
        setInviteChannel(SPACE_INVITE_CHANNEL_DEFAULT);
        setActive(true);
        setLoading(false);
      }, 0);
      return () => {
        window.clearTimeout(timer);
      };
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const response = await fetch(
          spaceIdParam
            ? `/api/owner/space?spaceId=${encodeURIComponent(spaceIdParam)}`
            : "/api/owner/space",
          { credentials: "same-origin" },
        );
        const data = (await response.json()) as {
          ok: boolean;
          space?: AdminSpace;
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok || !data.space) {
          setLoadError(data.error ?? "매장 정보를 불러오지 못했습니다.");
          setLoading(false);
          return;
        }
        const snap = snapshotFromSpace(data.space);
        setSpaceId(data.space.id);
        applySnapshot(snap, setters);
        // Stored values were verified when saved → open as 확인 완료.
        setBusinessForm(
          businessRegistrationFormFromStored(data.space.businessRegistration),
        );
        setLoading(false);
      } catch {
        if (!cancelled) {
          setLoadError("네트워크 오류가 발생했습니다.");
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
    // Load once per authenticated owner email.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isReady,
    isLoggedIn,
    user?.email,
    user?.ownerVerified,
    isNew,
    spaceIdParam,
  ]);

  /** Square-crop → upload now; persisted with the form's 저장. */
  async function handleProfileImageSelected(file: File | null) {
    if (!file) {
      return;
    }
    setProfileImageError(null);
    setProfileImageBusy(true);
    try {
      if (!file.type.startsWith("image/")) {
        setProfileImageError("이미지 파일만 업로드할 수 있습니다.");
        return;
      }
      const webp = await prepareAvatarWebp(file);
      const form = new FormData();
      form.set("image", webp, "store-profile.webp");
      const response = await fetch("/api/admin/space-images", {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      const data = (await response.json()) as {
        ok: boolean;
        url?: string;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.url) {
        setProfileImageError(data.error ?? "이미지 업로드에 실패했습니다.");
        return;
      }
      setProfileImage(data.url);
    } catch {
      setProfileImageError(
        "이미지를 처리할 수 없습니다. 다른 파일을 선택해 주세요.",
      );
    } finally {
      setProfileImageBusy(false);
      if (profileImageInputRef.current) {
        profileImageInputRef.current.value = "";
      }
    }
  }

  /** Fill every field from the most recently created store. */
  function copyPreviousSpace() {
    if (!previousSpace) {
      return;
    }
    const snap = snapshotFromSpace(previousSpace);
    applySnapshot(
      {
        ...snap,
        // Invite id is derived from the (editable) name on save.
        inviteHandle: "",
      },
      setters,
    );
    setCopiedWeeklyHours(
      previousSpace.weeklyHours
        ? (Object.fromEntries(
            Object.entries(previousSpace.weeklyHours).map(([day, schedule]) => [
              day,
              { slots: [...schedule.slots] },
            ]),
          ) as Record<WeekdayKey, WeekdaySchedule>)
        : null,
    );
    setFieldErrors({});
    setError(null);
  }

  function clearFieldError(key: AdminSpaceRequiredFieldKey) {
    setFieldErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  // 2nd+ store: the invite id is auto-managed (first id + 5-digit sequence).
  const inviteHandleAuto = isAdditionalOwnerStore(
    ownedSpaces,
    isNew ? null : spaceId,
  );

  function requiredFieldValues() {
    return {
      name,
      address,
      contact,
      adminEmail,
      inviteChannel,
      // New stores get their invite id on the server.
      inviteHandle: isNew ? "auto" : inviteHandle,
      notices: noticesText,
      heroImage: heroImages[0] ?? "",
      bookingBufferDays,
      maxBookingDays,
      minPartySize,
      maxPartySize,
    };
  }

  function showRequiredFieldErrors(): boolean {
    const values = requiredFieldValues();
    const missing = adminSpaceMissingRequiredFields(values);
    const next: FieldErrors = {};
    for (const key of missing) {
      next[key] = ADMIN_SPACE_REQUIRED_FIELD_MESSAGE;
    }
    const min = Number(values.minPartySize);
    const max = Number(values.maxPartySize);
    if (
      Number.isFinite(min) &&
      Number.isFinite(max) &&
      min >= 1 &&
      max >= 1 &&
      min > max
    ) {
      next.minPartySize = "최소 인원은 최대 인원보다 클 수 없습니다.";
      next.maxPartySize = "최대 인원은 최소 인원보다 작을 수 없습니다.";
    }
    const businessMessage = businessRegistrationSaveError(
      businessForm,
      ADMIN_SPACE_REQUIRED_FIELD_MESSAGE,
    );
    setBusinessError(businessMessage);
    if (Object.keys(next).length === 0 && !businessMessage) {
      setFieldErrors({});
      return false;
    }
    setFieldErrors(next);
    // 사업자등록증 sits right below 주소 in the form.
    const aboveBusiness = missing.find(
      (key) => key === "name" || key === "address",
    );
    const firstId = aboveBusiness
      ? fieldDomId(aboveBusiness)
      : businessMessage
        ? BUSINESS_REGISTRATION_DOM_ID
        : fieldDomId(
            missing[0] ??
              ("minPartySize" in next ? "minPartySize" : "maxPartySize"),
          );
    window.requestAnimationFrame(() => {
      document
        .getElementById(firstId)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return true;
  }

  function handleCancel() {
    // Stay in owner chrome — go to 사장님홈 (header ← still leaves to profile).
    router.replace(routes.owner);
  }

  function scrollEditPageToTop() {
    const main = document.querySelector("main");
    if (main instanceof HTMLElement) {
      main.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  /** Validate first; confirm modal before writing. */
  function requestSave() {
    if (!user?.email || (!isNew && !spaceId)) {
      return;
    }
    setError(null);
    if (showRequiredFieldErrors()) {
      return;
    }
    setConfirmOpen(true);
  }

  function handleCloseConfirm() {
    setConfirmOpen(false);
    scrollEditPageToTop();
  }

  async function confirmSave() {
    if (!user?.email || (!isNew && !spaceId)) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(
        isNew ? "/api/owner/spaces" : "/api/owner/space",
        {
          method: isNew ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            ...(isNew ? {} : { id: spaceId }),
            ...(isNew && copiedWeeklyHours
              ? { weeklyHours: copiedWeeklyHours }
              : {}),
          name,
          address,
          addressDetail,
          contact,
          adminEmail,
          businessRegistration: businessRegistrationPayload(businessForm),
          notices: noticesText,
          profileImage,
          heroImage: heroImages[0] ?? "",
          menuImages,
          otherImages,
          bookingBufferDays: Number(bookingBufferDays),
          maxBookingDays: Number(maxBookingDays),
          minPartySize: Number(minPartySize),
          maxPartySize: Number(maxPartySize),
          active,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        space?: AdminSpace;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.space) {
        setConfirmOpen(false);
        setError(data.error ?? "저장에 실패했습니다.");
        setSaving(false);
        return;
      }
      applySnapshot(snapshotFromSpace(data.space), setters);
      setConfirmOpen(false);
      setSaving(false);
      router.replace(routes.owner);
    } catch {
      setConfirmOpen(false);
      setError("네트워크 오류가 발생했습니다.");
      setSaving(false);
    }
  }

  if (!isReady || loading) {
    return <ChromeBodyLoadingMessage className="px-0 py-0" />;
  }

  if (loadError) {
    return (
      <p className="text-sm text-rsvd-danger" role="alert">
        {loadError}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {isNew ? (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <h2
              id="owner-new-space-heading"
              className="mt-[3px] text-sm font-medium text-rsvd-text"
            >
              새 매장 정보를 입력하세요.
            </h2>
            <button
              type="button"
              disabled={!previousSpace}
              onClick={copyPreviousSpace}
              className="shrink-0 px-0 text-right text-xs font-normal text-rsvd-text-muted disabled:text-rsvd-disabled-text"
            >
              *이전 매장 정보 복사
            </button>
          </div>
          <hr className="-mt-[5px] mb-1 border-0 border-t border-rsvd-border" />
        </>
      ) : null}
      <Field
        id={fieldDomId("name")}
        label="매장명칭"
        required
        error={fieldErrors.name}
      >
        <input
          value={name}
          onChange={(event) => {
            clearFieldError("name");
            setName(event.target.value);
          }}
          placeholder={SPACE_NAME_PLACEHOLDER}
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
        />
      </Field>

      <section aria-labelledby="owner-space-profile-image-heading">
        <span
          id="owner-space-profile-image-heading"
          className="mb-1.5 block text-sm font-medium text-rsvd-text"
        >
          프로필 이미지{" "}
          <span className="text-xs font-normal text-rsvd-text-muted">*필수</span>
        </span>
        <div className="mt-3 flex items-center gap-3">
          {/* Default (no store image) shows the owner account's own image. */}
          <UserAvatar
            user={{
              email: adminEmail || user?.email || "",
              avatarUrl: profileImage || user?.avatarUrl || null,
              role: "member",
              ownerVerified: false,
            }}
            sizeClassName="h-20 w-20"
            textClassName="text-2xl"
          />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input
              ref={profileImageInputRef}
              id="owner-space-profile-image-input"
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={profileImageBusy || saving}
              onChange={(event) => {
                void handleProfileImageSelected(event.target.files?.[0] ?? null);
              }}
            />
            <button
              type="button"
              disabled={profileImageBusy || saving}
              onClick={() => profileImageInputRef.current?.click()}
              className={`${PROFILE_IMAGE_BUTTON} bg-rsvd-surface text-rsvd-text hover:bg-rsvd-bg`}
            >
              {profileImageBusy ? <ButtonSpinner /> : null}
              이미지 등록
            </button>
            <button
              type="button"
              disabled={profileImageBusy || saving || !profileImage}
              onClick={() => {
                setProfileImageError(null);
                setProfileImage("");
              }}
              className={`${PROFILE_IMAGE_BUTTON} bg-rsvd-bg text-rsvd-text-muted hover:bg-rsvd-tint`}
            >
              이미지 삭제
            </button>
          </div>
        </div>
        {profileImageError ? (
          <p className="mt-1.5 text-sm text-rsvd-danger" role="alert">
            {profileImageError}
          </p>
        ) : null}
      </section>

      <div id={fieldDomId("address")}>
        <span className="mb-1.5 block text-sm font-medium text-rsvd-text">
          주소{" "}
          <span className="text-xs font-normal text-rsvd-text-muted">*필수</span>
        </span>
        <AdminAddressSearchField
          address={address}
          addressDetail={addressDetail}
          onChange={(next) => {
            clearFieldError("address");
            setAddress(next.address);
            setAddressDetail(next.addressDetail);
          }}
        />
        {fieldErrors.address ? (
          <p className="mt-1.5 text-sm text-rsvd-danger" role="alert">
            {fieldErrors.address}
          </p>
        ) : null}
      </div>

      <BusinessRegistrationField
        id={BUSINESS_REGISTRATION_DOM_ID}
        state={businessForm}
        error={businessError ?? undefined}
        targetAdminEmail={user?.email}
        onChange={(next) => {
          setBusinessError(null);
          setBusinessForm(next);
        }}
      />

      <Field
        id={fieldDomId("contact")}
        label="연락처"
        required
        error={fieldErrors.contact}
      >
        <input
          value={contact}
          onChange={(event) => {
            clearFieldError("contact");
            setContact(event.target.value);
          }}
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("adminEmail")}
        label="관리자 이메일"
        required
        error={fieldErrors.adminEmail}
      >
        <input
          type="email"
          value={adminEmail}
          readOnly
          tabIndex={-1}
          aria-readonly="true"
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-bg px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("inviteChannel")}
        label="초대채널"
        required
        error={fieldErrors.inviteChannel}
      >
        <input
          value={inviteChannel}
          readOnly
          tabIndex={-1}
          aria-readonly="true"
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-bg px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("inviteHandle")}
        label="초대아이디"
        required
        error={fieldErrors.inviteHandle}
      >
        <input
          value={inviteHandleAuto ? "" : inviteHandle}
          placeholder={
            inviteHandleAuto
              ? SPACE_INVITE_HANDLE_ADDITIONAL_PLACEHOLDER
              : undefined
          }
          readOnly
          tabIndex={-1}
          aria-readonly="true"
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-bg px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("notices")}
        label="공지사항"
        required
        error={fieldErrors.notices}
      >
        <textarea
          value={noticesText}
          onChange={(event) => {
            clearFieldError("notices");
            setNoticesText(event.target.value);
          }}
          rows={6}
          placeholder={SPACE_NOTICE_PLACEHOLDER}
          className="auth-input w-full whitespace-pre-wrap rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
        />
      </Field>

      <div id={fieldDomId("heroImage")}>
        <AdminSpaceImageField
          label="대표 이미지"
          required
          urls={heroImages}
          maxCount={SPACE_HERO_IMAGE_MAX}
          onChange={(urls) => {
            clearFieldError("heroImage");
            setHeroImages(urls);
          }}
        />
        {fieldErrors.heroImage ? (
          <p className="mt-1.5 text-sm text-rsvd-danger" role="alert">
            {fieldErrors.heroImage}
          </p>
        ) : null}
      </div>

      <AdminSpaceImageField
        label="메뉴 이미지"
        urls={menuImages}
        maxCount={SPACE_MENU_IMAGES_MAX}
        onChange={setMenuImages}
      />
      <AdminSpaceImageField
        label="기타 이미지"
        urls={otherImages}
        maxCount={SPACE_OTHER_IMAGES_MAX}
        onChange={setOtherImages}
      />

      <Field
        id={fieldDomId("bookingBufferDays")}
        label="몇일 전까지 예약 가능?"
        required
        error={fieldErrors.bookingBufferDays}
      >
        <input
          type="number"
          min={0}
          value={bookingBufferDays}
          onChange={(event) => {
            clearFieldError("bookingBufferDays");
            setBookingBufferDays(event.target.value);
          }}
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("maxBookingDays")}
        label="몇일 후까지 예약 가능?"
        required
        error={fieldErrors.maxBookingDays}
      >
        <input
          type="number"
          min={0}
          value={maxBookingDays}
          onChange={(event) => {
            clearFieldError("maxBookingDays");
            setMaxBookingDays(event.target.value);
          }}
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("minPartySize")}
        label="예약 가능 최소 인원?"
        required
        error={fieldErrors.minPartySize}
      >
        <input
          type="number"
          min={1}
          value={minPartySize}
          onChange={(event) => {
            clearFieldError("minPartySize");
            setMinPartySize(event.target.value);
          }}
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <Field
        id={fieldDomId("maxPartySize")}
        label="예약 가능 최대 인원?"
        required
        error={fieldErrors.maxPartySize}
      >
        <input
          type="number"
          min={1}
          value={maxPartySize}
          onChange={(event) => {
            clearFieldError("maxPartySize");
            setMaxPartySize(event.target.value);
          }}
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
        />
      </Field>

      <div>
        <p className="mb-1.5 text-sm font-medium text-rsvd-text">
          활성 상태를 켜고 단골 예약을 받으세요!
        </p>
        <div className="flex items-center gap-3 rounded-xl border border-rsvd-border bg-rsvd-bg px-4 py-3">
          <p className="shrink-0 text-sm font-medium text-rsvd-text">
            활성 상태
          </p>
          <div className="ml-auto flex items-center justify-end gap-1.5">
            <span
              className={`text-[0.6875rem] leading-none ${
                active ? "text-rsvd-text-muted" : "text-rsvd-text"
              }`}
            >
              Off
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={active}
              aria-label="활성 여부"
              onClick={() => setActive((value) => !value)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                active ? "bg-rsvd-brand" : "bg-rsvd-border"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                  active ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
            <span
              className={`text-[0.6875rem] leading-none ${
                active ? "text-rsvd-text" : "text-rsvd-text-muted"
              }`}
            >
              On
            </span>
          </div>
        </div>
      </div>

      {error ? (
        <p className="text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={handleCancel}
          className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-4 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        >
          취소
        </button>
        <button
          type="button"
          disabled={saving || (!isNew && !spaceId) || confirmOpen}
          onClick={requestSave}
          className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        >
          저장
        </button>
      </div>

      {confirmOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-space-save-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="owner-space-save-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              정보를 저장하시겠습니까?
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleCloseConfirm}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={saving}
                aria-busy={saving}
                onClick={() => {
                  void confirmSave();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  saving
                    ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
                    : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                }`}
              >
                {saving ? <ButtonSpinner /> : "저장"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Field({
  id,
  label,
  required = false,
  error,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div id={id} className="block">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-rsvd-text">
          {label}
          {required ? (
            <>
              {" "}
              <span className="text-xs font-normal text-rsvd-text-muted">
                *필수
              </span>
            </>
          ) : null}
        </span>
        {children}
      </label>
      {error ? (
        <p className="mt-1.5 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
