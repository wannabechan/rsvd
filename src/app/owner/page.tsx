import { OwnerHome } from "@/components/owner/owner-home";
import { OwnerPageShell } from "@/components/owner/owner-page-shell";

/** 사장님홈 — detail-like store preview for the matched owner space. */
export default function OwnerHomePage() {
  return (
    <OwnerPageShell>
      <OwnerHome />
    </OwnerPageShell>
  );
}
