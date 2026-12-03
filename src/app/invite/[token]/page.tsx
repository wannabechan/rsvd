import { Suspense } from "react";
import { CandidateInviteLanding } from "@/components/space/candidate-invite-landing";

type InvitePageProps = {
  params: Promise<{ token: string }>;
};

/** 사장님이 단골집 등록 QR을 촬영하면 열리는 페이지. */
export default function CandidateInvitePage({ params }: InvitePageProps) {
  return (
    <Suspense
      fallback={
        <div className="px-4 py-10">
          <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
        </div>
      }
    >
      <CandidateInviteContent params={params} />
    </Suspense>
  );
}

async function CandidateInviteContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <CandidateInviteLanding token={token} />;
}
