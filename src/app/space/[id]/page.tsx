import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { SpaceDetail } from "@/components/space/space-detail";
import { brandLogos } from "@/lib/brand-assets";
import {
  getCatalogSpaceByIdCached,
  getPublicSpaceByIdCached,
} from "@/lib/catalog-request-cache";
import { readSessionEmail } from "@/lib/session";

type SpacePageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  params,
  searchParams,
}: SpacePageProps): Promise<Metadata> {
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const rawSpace = await getCatalogSpaceByIdCached(id);
  const space = rawSpace?.active === true ? rawSpace : null;
  const fromRaw = resolvedSearchParams.from;
  const sharerName =
    (Array.isArray(fromRaw) ? fromRaw[0] : fromRaw)?.trim().slice(0, 20) || "";
  const title = "rsvd. 내가 애정하는 단골집 예약";
  const description = space?.name?.trim()
    ? sharerName
      ? `${sharerName} 님이 애정하는 ${space.name}`
      : space.name
    : "애정하는 단골 예약 rsvd.";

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
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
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
  const [{ id }, session] = await Promise.all([params, readSessionEmail()]);
  const space = await getPublicSpaceByIdCached(
    id,
    session.ok ? session.email : undefined,
  );

  if (!space) {
    notFound();
  }

  return <SpaceDetail space={space} />;
}
