import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const siteUrl = "https://rapter.vercel.app";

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
    default: "RAPTER — A Community-Driven Social Network",
    template: "%s | RAPTER",
  },
  description:
    "Discover RAPTER, a community-driven social network for sharing photos, videos, ideas and experiences, connecting with creators, and building communities.",
  applicationName: "RAPTER",
  keywords: [
    "RAPTER",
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
    siteName: "RAPTER",
    title: "RAPTER — A Community-Driven Social Network",
    description:
      "Share what matters, discover creators, and connect through communities on RAPTER.",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: "RAPTER — A Community-Driven Social Network",
    description:
      "Share what matters, discover creators, and connect through communities on RAPTER.",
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
