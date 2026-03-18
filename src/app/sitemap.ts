import type { MetadataRoute } from "next";
import { SOLUTION_PAGES } from "@/lib/marketing/site-structure";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const INDEXABLE_PATHS = [
  "/",
  "/solutions",
  "/pricing",
  "/gizlilik-politikasi",
  "/kullanim-kosullari",
  "/cerez-politikasi",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const solutionPaths = SOLUTION_PAGES.map((solution) => `/solutions/${solution.slug}` as const);
  const allPaths = [...INDEXABLE_PATHS, ...solutionPaths];

  return allPaths.map((path) => ({
    url: toAbsoluteUrl(path),
    lastModified,
    changeFrequency: path === "/" || path === "/solutions" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : path === "/solutions" ? 0.85 : 0.7,
  }));
}
