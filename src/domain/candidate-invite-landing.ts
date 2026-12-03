/**
 * 사장님이 초대 QR을 촬영한 뒤의 랜딩 규칙/카피.
 * Keep free of React/Next/DOM.
 */

export const CANDIDATE_INVITE_FAMILY_TITLE = "rsvd. 패밀리";

export const CANDIDATE_INVITE_FAMILY_MESSAGE =
  "사장님은 이미 rsvd.에 가입되어 계십니다. 등록하신 매장 이름을 단골 손님께 알려 드리세요.";

export const CANDIDATE_INVITE_CONFIRM_LABEL = "확인";

export const CANDIDATE_INVITE_EXPIRED_MESSAGE =
  "만료되었거나 이미 사용된 QR 코드입니다. 단골 손님께 새 QR 코드를 요청해 주세요.";

export const CANDIDATE_INVITE_SELF_MESSAGE =
  "내가 만든 QR 코드는 사장님 본인 계정으로 사용할 수 없습니다. 사장님의 핸드폰으로 촬영해 주세요.";

/** Result of resolving a scanned invite for the signed-in account. */
export type CandidateInviteClaimOutcome =
  /** 완성된 매장이 1개 이상 — 안내 모달만. */
  | "already-family"
  /** 사장님 인증 완료 + 매장 정보 입력 전(초안) 상태 — 정보 입력 페이지로. */
  | "claimed"
  /** 요청자 본인이 자기 QR을 촬영. */
  | "self"
  /** 토큰 만료 / 다른 계정이 이미 사용. */
  | "expired";

/**
 * Pure branch used by the claim: a verified owner with at least one finished
 * store is "family"; everyone else enters the (draft) store info flow.
 */
export function candidateInviteOutcomeForOwner(input: {
  completedStoreCount: number;
}): "already-family" | "claimed" {
  return input.completedStoreCount >= 1 ? "already-family" : "claimed";
}

export function candidateInviteNoticeForOutcome(
  outcome: Exclude<CandidateInviteClaimOutcome, "claimed">,
): { title: string; message: string } {
  if (outcome === "already-family") {
    return {
      title: CANDIDATE_INVITE_FAMILY_TITLE,
      message: CANDIDATE_INVITE_FAMILY_MESSAGE,
    };
  }
  return {
    title: CANDIDATE_INVITE_FAMILY_TITLE,
    message:
      outcome === "self"
        ? CANDIDATE_INVITE_SELF_MESSAGE
        : CANDIDATE_INVITE_EXPIRED_MESSAGE,
  };
}
