import type { Metadata, Viewport } from "next";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "SignBridge AI — Two-Way ISL Accessibility Studio",
    template: "%s | SignBridge AI",
  },
  description:
    "Translate Indian Sign Language (ISL) and English/Hindi two-way with privacy-first landmark tracking, verified policy Q&A, and human-reviewed service requests.",
  keywords: [
    "Indian Sign Language",
    "ISL",
    "accessibility",
    "public-service kiosk",
    "sign language translator",
    "MediaPipe",
    "ONNX",
    "human-in-the-loop",
  ],
  applicationName: "SignBridge AI",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SignBridge",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "SignBridge AI",
    title: "SignBridge AI — Two-Way ISL Accessibility Studio",
    description:
      "Privacy-first two-way Indian Sign Language studio for public-service counters with verified policy Q&A and staff-reviewed requests.",
    images: [{ url: "/pwa-512x512.png", width: 512, height: 512, alt: "SignBridge AI logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "SignBridge AI — Two-Way ISL Accessibility Studio",
    description:
      "Privacy-first two-way Indian Sign Language studio for public-service counters with verified policy Q&A and staff-reviewed requests.",
    images: ["/pwa-512x512.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "SignBridge AI",
  applicationCategory: "AccessibilityApplication",
  operatingSystem: "All",
  description:
    "Two-way Indian Sign Language (ISL) accessibility studio combining local MediaPipe landmark tracking, English/Hindi reverse translation, verified policy Q&A, and human-in-the-loop staff approvals.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-blue-600/20 selection:text-blue-900 dark:selection:bg-blue-400/30 dark:selection:text-blue-100">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        {children}
        <OfflineIndicator />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
