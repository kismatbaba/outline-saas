import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Outline — Branding & Marketing Agency",
  description:
    "The Outline — Creative branding & marketing agency. We're sharpening the outline and preparing what comes next.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased scroll-smooth`}
    >
      <body
        style={{ fontFamily: "var(--font-inter), sans-serif" }}
        className="min-h-full flex flex-col bg-[#F9FAFB] text-[#18181B]"
      >
        {children}
      </body>
    </html>
  );
}
