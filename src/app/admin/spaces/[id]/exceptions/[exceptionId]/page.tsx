import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminExceptionForm } from "@/components/admin/admin-exception-form";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";

type EditExceptionPageProps = {
  params: Promise<{ id: string; exceptionId: string }>;
};

export default function AdminSpaceExceptionEditPage({
  params,
}: EditExceptionPageProps) {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <EditExceptionContent params={params} />
    </Suspense>
  );
}

async function EditExceptionContent({ params }: EditExceptionPageProps) {
  await assertAdminPageAccess();
  const { id, exceptionId } = await params;
  const space = await getCatalogSpaceById(id);
  if (!space) {
    notFound();
  }
  const exception = space.exceptions.find((item) => item.id === exceptionId);
  if (!exception) {
    notFound();
  }
  return <AdminExceptionForm space={space} exception={exception} />;
}
