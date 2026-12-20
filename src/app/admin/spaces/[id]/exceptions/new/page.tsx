import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminExceptionForm } from "@/components/admin/admin-exception-form";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";

type NewExceptionPageProps = {
  params: Promise<{ id: string }>;
};

export default function AdminSpaceExceptionNewPage({
  params,
}: NewExceptionPageProps) {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <NewExceptionContent params={params} />
    </Suspense>
  );
}

async function NewExceptionContent({ params }: NewExceptionPageProps) {
  await assertAdminPageAccess();
  const { id } = await params;
  const space = await getCatalogSpaceById(id);
  if (!space) {
    notFound();
  }
  return <AdminExceptionForm space={space} />;
}
