"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AdminGate } from "@/components/admin/admin-gate";
import { routes } from "@/lib/routes";

const NAV_ITEMS = [
  { href: routes.adminSettings, label: "기본설정", match: "exact" as const },
  { href: routes.adminSpaces, label: "매장목록", match: "prefix" as const },
  {
    href: routes.adminSpaceCandidates,
    label: "매장후보",
    match: "prefix" as const,
  },
  { href: routes.adminUsers, label: "사용자", match: "prefix" as const },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <AdminGate>
      <div className="mx-auto flex min-h-dvh w-full max-w-[1400px] flex-col md:grid md:grid-cols-5">
        <aside className="w-full shrink-0 border-b border-rsvd-border bg-rsvd-surface md:col-span-1 md:min-w-[11rem] md:border-b-0 md:border-r">
          <div className="border-b border-rsvd-border px-4 py-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium leading-none text-rsvd-brand">
                관리자모드
              </p>
              <Link
                href={routes.spaceList}
                className="shrink-0 text-xs font-normal leading-none text-rsvd-text-muted transition hover:text-rsvd-text"
              >
                나가기
              </Link>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto p-3 md:flex-col md:overflow-visible">
            {NAV_ITEMS.map((item) => {
              const active =
                item.match === "exact"
                  ? pathname === item.href
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 rounded-xl px-3 py-2.5 text-sm whitespace-nowrap transition ${
                    active
                      ? "bg-rsvd-tint font-medium text-rsvd-brand"
                      : "text-rsvd-text hover:bg-rsvd-bg"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <section className="w-full min-w-0 flex-1 overflow-y-auto bg-rsvd-bg p-4 md:col-span-4 md:p-8">
          {children}
        </section>
      </div>
    </AdminGate>
  );
}
