import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "JoSAA Finder — Official JEE Main & Advanced College Cutoff Predictor",
    template: "%s | JoSAA Finder",
  },
  description:
    "Explore IIT, NIT, IIIT, and GFTI programs you can target based on your JEE Main CRL or JEE Advanced AIR rank, category, gender, and home-state quota using official JoSAA Opening and Closing Rank data.",
  openGraph: {
    title: "JoSAA Finder — Official JEE College Cutoff Predictor",
    description:
      "Free, privacy-first JoSAA Opening & Closing Rank finder for IITs, NITs, IIITs, and GFTIs across rounds and years.",
    type: "website",
    url: siteUrl,
    siteName: "JoSAA Finder",
  },
  twitter: {
    card: "summary_large_image",
    title: "JoSAA Finder — Official JEE College Cutoff Predictor",
    description:
      "Match your JEE rank against official JoSAA Opening and Closing Ranks across IITs, NITs, IIITs, and GFTIs.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <ThemeProvider>{children}</ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
