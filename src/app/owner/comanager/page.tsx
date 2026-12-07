import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { OwnerComanagerPanel } from "@/components/owner/owner-comanager-panel";
import { OwnerPageShell } from "@/components/owner/owner-page-shell";
import { STORE_STAFF_OWNER_PAGE_TITLE } from "@/domain/store-staff";

/** comanager — invite / manage store staff for one owned store. */
export default function OwnerComanagerPage() {
  return (
    <OwnerPageShell>
      <h2
        id="owner-comanager-heading"
        className="mt-[3px] text-sm font-medium text-rsvd-text"
      >
        {STORE_STAFF_OWNER_PAGE_TITLE}
      </h2>
      <hr className="mt-[19px] mb-6 border-0 border-t border-rsvd-border" />
      <Suspense fallback={<ChromeBodyLoadingMessage />}>
        <OwnerComanagerPanel />
      </Suspense>
    </OwnerPageShell>
  );
}
