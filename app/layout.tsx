import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  metadataBase: new URL("https://iloveclean.pxxl.pro"),
  title: "iloveclean — Less noise. More you.",
  description:
    "An open-source audio and video noise reduction studio. Dial in your cleanup, compare the difference, and export.",
  openGraph: {
    type: "website",
    url: "/",
    siteName: "iloveclean",
    title: "iloveclean — Less noise. More you.",
    description:
      "Reduce background noise in your audio and video. Choose a cleanup level, compare, and download.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Screenshot of the iloveclean audio and video cleanup studio",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "iloveclean — Less noise. More you.",
    description:
      "Reduce background noise in your audio and video. Choose a cleanup level, compare, and download.",
    images: ["/og-image.png"],
  },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
