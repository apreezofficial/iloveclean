import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "iloveclean — Less noise. More you.",
  description:
    "An open-source audio and video noise reduction studio. Dial in your cleanup, compare the difference, and export.",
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
