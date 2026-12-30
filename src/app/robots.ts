import type { MetadataRoute } from "next";

const siteUrl = "https://slora-social.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/feed", "/login", "/notifications"],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
