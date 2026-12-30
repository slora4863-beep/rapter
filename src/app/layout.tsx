import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const siteUrl = "https://slora-social.vercel.app";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "SLORA — A Community-Driven Social Network",
    template: "%s | SLORA",
  },
  description:
    "Discover SLORA, a community-driven social network for sharing photos, videos, ideas and experiences, connecting with creators, and building communities.",
  applicationName: "SLORA",
  keywords: [
    "SLORA",
    "social network",
    "social media",
    "online communities",
    "community platform",
    "share photos and videos",
    "discover creators",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "SLORA",
    title: "SLORA — A Community-Driven Social Network",
    description:
      "Share what matters, discover creators, and connect through communities on SLORA.",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: "SLORA — A Community-Driven Social Network",
    description:
      "Share what matters, discover creators, and connect through communities on SLORA.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  verification: {
    google: "1fOpRXGu4UFfRi65tJg638nALT4tIt4u3mgyblEnrxY",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const websiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "SLORA",
  alternateName: "SLORA Social",
  url: siteUrl,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }} />
        {children}
      </body>
    </html>
  );
}
