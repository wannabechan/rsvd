import type { MetadataRoute } from "next";
import { brandPwaIcons } from "@/lib/brand-assets";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "rsvd.",
    short_name: "rsvd.",
    description: "애정하는 단골 예약 rsvd.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#24594B",
    theme_color: "#FFFFFF",
    icons: [
      {
        src: brandPwaIcons[192],
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: brandPwaIcons[512],
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
