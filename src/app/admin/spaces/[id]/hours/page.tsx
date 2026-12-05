import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminHoursEditor } from "@/components/admin/admin-hours-editor";
import { getCatalogSpaceById } from "@/lib/admin-catalog";

type HoursPageProps = {
  params: Promise<{ id: string }>;
};

export default function AdminSpaceHoursPage({ params }: HoursPageProps) {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage className="" />}>
      <HoursContent params={params} />
    </Suspense>
  );
}

async function HoursContent({ params }: HoursPageProps) {
  const { id } = await params;
  const space = await getCatalogSpaceById(id);
  if (!space) {
    notFound();
  }
  return <AdminHoursEditor space={space} />;
}
