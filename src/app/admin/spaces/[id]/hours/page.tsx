import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminHoursEditor } from "@/components/admin/admin-hours-editor";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";

type HoursPageProps = {
  params: Promise<{ id: string }>;
};

export default function AdminSpaceHoursPage({ params }: HoursPageProps) {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <HoursContent params={params} />
    </Suspense>
  );
}

async function HoursContent({ params }: HoursPageProps) {
  await assertAdminPageAccess();
  const { id } = await params;
  const space = await getCatalogSpaceById(id);
  if (!space) {
    notFound();
  }
  return <AdminHoursEditor space={space} />;
}
