import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { ReservationChatDashboard } from "@/components/profile/reservation-chat-dashboard";

export default function ProfileChatPage() {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <ReservationChatDashboard />
    </Suspense>
  );
}
