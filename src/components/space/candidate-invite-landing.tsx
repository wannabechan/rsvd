"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import {
  claimCandidateInviteRequest,
  scanCandidateInvite,
} from "@/data/candidate-invite-client";
import {
  CANDIDATE_INVITE_CONFIRM_LABEL,
  candidateInviteNoticeForOutcome,
  type CandidateInviteClaimOutcome,
} from "@/domain/candidate-invite-landing";
import { saveAuthIntent } from "@/lib/auth-intent";
import { routes } from "@/lib/routes";

type Notice = ReturnType<typeof candidateInviteNoticeForOutcome>;

type CandidateInviteLandingProps = {
  token: string;
};

/**
 * Where the owner lands after scanning the 단골집 등록 QR.
 * - logged out → login, then back here
 * - finished store exists → "rsvd. 패밀리" notice
 * - otherwise → 사장님 인증 후 사장님홈
 */
export function CandidateInviteLanding({ token }: CandidateInviteLandingProps) {
  const router = useRouter();
  const { isReady, isLoggedIn, refreshProfile } = useAuth();
  // Next may soft-restore this route after login without remounting. A single
  // boolean "started" flag then blocks the claim pass forever. Key the run by
  // auth phase so logged-out scan → login → logged-in claim each run once.
  const ranPhaseRef = useRef<"scan" | "claim" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    const phase = isLoggedIn ? "claim" : "scan";
    if (ranPhaseRef.current === phase) {
      return;
    }
    ranPhaseRef.current = phase;

    void (async () => {
      try {
        // Pin first (works logged out) so login can outlast the 2-minute QR.
        const scan = await scanCandidateInvite(token);
        if (!scan.ok) {
          setNotice(candidateInviteNoticeForOutcome("expired"));
          return;
        }

        if (!isLoggedIn) {
          saveAuthIntent({ type: "path", path: routes.candidateInvite(token) });
          router.replace(routes.login);
          return;
        }

        const claim = await claimCandidateInviteRequest(token);
        const outcome: CandidateInviteClaimOutcome = claim.ok
          ? claim.outcome
          : "expired";

        if (outcome === "claimed") {
          // The claim verified the account server-side; make sure the local
          // profile reflects it before moving on, or the owner screens stall
          // on their loading state. Each attempt is timeboxed so a stalled
          // request cannot hold the loading screen forever.
          for (let attempt = 0; attempt < 3; attempt += 1) {
            const refreshed = await Promise.race([
              refreshProfile(),
              new Promise<never>((_, reject) =>
                setTimeout(
                  () => reject(new Error("profile refresh timeout")),
                  1_500,
                ),
              ),
            ]).catch(() => ({
              ok: false as const,
              error: "프로필 확인에 실패했습니다.",
            }));
            if (refreshed.ok && refreshed.user.ownerVerified) {
              break;
            }
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 200));
            }
          }
          router.replace(routes.owner);
          return;
        }

        setNotice(candidateInviteNoticeForOutcome(outcome));
      } catch {
        // Never leave the owner staring at an endless loading screen.
        setNotice(candidateInviteNoticeForOutcome("expired"));
      }
    })();
  }, [isReady, isLoggedIn, token, router, refreshProfile]);

  if (!notice) {
    return <ChromeBodyLoadingMessage />;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="candidate-invite-notice-title"
    >
      <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
        <h2
          id="candidate-invite-notice-title"
          className="text-center text-sm font-medium text-rsvd-text"
        >
          {notice.title}
        </h2>
        <p className="mt-4 text-sm leading-relaxed text-rsvd-text">
          {notice.message}
        </p>
        <div className="mt-5">
          <button
            type="button"
            onClick={() => {
              router.replace(routes.spaceList);
            }}
            className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
          >
            {CANDIDATE_INVITE_CONFIRM_LABEL}
          </button>
        </div>
      </div>
    </div>
  );
}
