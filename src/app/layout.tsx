import {ClerkProvider} from "@clerk/nextjs";
import type { Metadata } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import SiteFooter from "@/components/SiteFooter";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.starlabssa.com"),
  title: "STAR Labs",
  description:
    "A Saudi development lab. Study with an AI tutor, turn photos into 3D-printable objects, or bring us an engineering project.",
  openGraph: { siteName: "STAR Labs", type: "website", images: ["/star-labs-logo.png"] },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} antialiased`}>
        <ClerkProvider>
          {children}
          <SiteFooter />
        </ClerkProvider>
      </body>
    </html>
  );
}
