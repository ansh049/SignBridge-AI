import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/how-it-works", "/analytics"],
      disallow: ["/api/", "/staff-approvals"],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
