import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

// Capture the real, empty studio: no uploaded recordings or mock artwork.
const url = process.env.OG_SCREENSHOT_URL || "http://127.0.0.1:3101";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
  });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.getByRole("region", { name: "Noise reduction studio" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await mkdir("public", { recursive: true });
  await page.screenshot({
    path: "public/og-image.png",
    animations: "disabled",
  });
  console.log("Saved public/og-image.png (1200 × 630).");
} finally {
  await browser.close();
}
