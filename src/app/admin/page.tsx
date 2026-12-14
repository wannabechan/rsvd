"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AdminSettingsPage } from "@/components/admin/admin-settings-page";
import { routes } from "@/lib/routes";

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

export default function AdminSettingsRoutePage() {
  const router = useRouter();

  useEffect(() => {
    if (window.matchMedia(MOBILE_MEDIA_QUERY).matches) {
      router.replace(routes.adminUsers);
    }
  }, [router]);

  return <AdminSettingsPage />;
}
