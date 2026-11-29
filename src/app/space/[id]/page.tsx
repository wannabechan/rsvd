import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SpaceDetail } from "@/components/space/space-detail";
import { getPublicSpaceById } from "@/lib/admin-catalog";
import { brandLogos } from "@/lib/brand-assets";
import { readSessionEmail } from "@/lib/session";

type SpacePageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: SpacePageProps): Promise<Metadata> {
  const { id } = await params;
  const space = await getPublicSpaceById(id);
  const title = space?.name?.trim() ? `${space.name} · rsvd` : "rsvd";
  const description =
    space?.address?.trim() || space?.notice?.trim() || "애정하는 단골 예약 rsvd.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [
        {
          url: brandLogos.thumbnail,
          width: 2084,
          height: 1042,
          alt: "rsvd",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [brandLogos.thumbnail],
    },
  };
}

export default function SpaceDetailPage({ params }: SpacePageProps) {
  return (
    <Suspense
      fallback={
        <div className="px-4 py-10">
          <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
        </div>
      }
    >
      <SpaceDetailContent params={params} />
    </Suspense>
  );
}

async function SpaceDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const session = await readSessionEmail();
  const space = await getPublicSpaceById(id, session.ok ? session.email : undefined);

  if (!space) {
    notFound();
  }

  return <SpaceDetail space={space} />;
}
