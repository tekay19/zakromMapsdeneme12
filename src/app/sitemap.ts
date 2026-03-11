import type { MetadataRoute } from "next";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const INDEXABLE_PATHS = [
  "/",
  "/pricing",
  "/gizlilik-politikasi",
  "/kullanim-kosullari",
  "/cerez-politikasi",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return INDEXABLE_PATHS.map((path) => ({
    url: toAbsoluteUrl(path),
    lastModified,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.7,
  }));
}
