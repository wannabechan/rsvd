"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { routes } from "@/lib/routes";

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

export default function AdminSettingsPage() {
  const router = useRouter();

  useEffect(() => {
    if (window.matchMedia(MOBILE_MEDIA_QUERY).matches) {
      router.replace(routes.adminUsers);
    }
  }, [router]);

  return <div className="min-h-[12rem]" aria-label="기본설정" />;
}
