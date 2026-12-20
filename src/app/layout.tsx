import type { Metadata, Viewport } from "next";
import { SiteShell } from "@/components/layout/site-shell";
import { brandFavicons, brandLogos, brandPwaIcons } from "@/lib/brand-assets";
import "./globals.css";

const appOrigin =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  "https://www.rsvd.at";

export const metadata: Metadata = {
  metadataBase: new URL(appOrigin),
  title: "rsvd",
  description: "애정하는 단골 예약 rsvd.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "rsvd.",
  },
  icons: {
    icon: [
      { url: brandFavicons[32], sizes: "32x32", type: "image/png" },
      { url: brandFavicons[192], sizes: "192x192", type: "image/png" },
      { url: brandFavicons[512], sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: brandPwaIcons[180], sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "rsvd",
    description: "애정하는 단골 예약 rsvd.",
    type: "website",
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
    title: "rsvd",
    description: "애정하는 단골 예약 rsvd.",
    images: [brandLogos.thumbnail],
  },
};

/** Shrink layout with the virtual keyboard where the browser supports it (e.g. Chrome Android). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  // Explicit theme-color: without this, Android Whale/Chrome often tint the
  // status bar from the green favicon heuristically (on/off between paints).
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link
          rel="preconnect"
          href="https://cdn.jsdelivr.net"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
          as="style"
        />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
