import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = {
  applicationName: "iloveclean",
  appleWebApp: {
    capable: true,
    title: "iloveclean",
    statusBarStyle: "black-translucent",
  },
  icons: {
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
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
        url: "/og-image.png?v=2",
        width: 2336,
        height: 1446,
        alt: "Screenshot of the iloveclean audio and video cleanup studio",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "iloveclean — Less noise. More you.",
    description:
      "Reduce background noise in your audio and video. Choose a cleanup level, compare, and download.",
    images: ["/og-image.png?v=2"],
  },
};
export const viewport: Viewport = {
  themeColor: "#090909",
  colorScheme: "dark",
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
