import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminExceptionsList } from "@/components/admin/admin-exceptions-list";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";

type ExceptionsPageProps = {
  params: Promise<{ id: string }>;
};

export default function AdminSpaceExceptionsPage({ params }: ExceptionsPageProps) {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <ExceptionsContent params={params} />
    </Suspense>
  );
}

async function ExceptionsContent({ params }: ExceptionsPageProps) {
  await assertAdminPageAccess();
  const { id } = await params;
  const space = await getCatalogSpaceById(id);
  if (!space) {
    notFound();
  }
  return <AdminExceptionsList space={space} />;
}
