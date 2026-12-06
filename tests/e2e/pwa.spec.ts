import { test, expect } from "@playwright/test";

test("publishes an installable manifest, icons, and the supplied social image", async ({
  request,
}) => {
  const manifestResponse = await request.get("/manifest.webmanifest");
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.scope).toBe("/");
  expect(manifest.start_url).toBe("/?source=pwa");
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.ok()).toBe(true);
    const png = await response.body();
    const [width, height] = icon.sizes.split("x").map(Number);
    expect(png.readUInt32BE(16)).toBe(width);
    expect(png.readUInt32BE(20)).toBe(height);
  }
  const screenshot = await request.get("/og-image.png?v=2");
  expect(screenshot.ok()).toBe(true);
  const png = await screenshot.body();
  expect(png.readUInt32BE(16)).toBe(2336);
  expect(png.readUInt32BE(20)).toBe(1446);
  const worker = await request.get("/sw.js");
  expect(worker.headers()["cache-control"]).toContain("no-store");
  expect(worker.headers()["service-worker-allowed"]).toBe("/");
});

test("registers the worker, provides an offline fallback, and never caches jobs", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  const health = await page.evaluate(
    async () => (await fetch("/api/health")).status,
  );
  expect(health).toBe(200);
  const cachedUrls = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys())
        urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  expect(cachedUrls).toContain("/offline.html");
  expect(cachedUrls.some((url) => url.startsWith("/api/"))).toBe(false);
  expect(
    cachedUrls.every(
      (url) => url === "/offline.html" || url.startsWith("/icons/"),
    ),
  ).toBe(true);
  await context.setOffline(true);
  await page.goto("/?source=pwa");
  await expect(
    page.getByRole("heading", { name: "You’re offline." }),
  ).toBeVisible();
  await expect(
    page.getByText("Cleanup runs on the server.", { exact: false }),
  ).toBeVisible();
  const apiFailed = await page.evaluate(async () => {
    try {
      await fetch("/api/health");
      return false;
    } catch {
      return true;
    }
  });
  expect(apiFailed).toBe(true);
  await context.setOffline(false);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(
    page.getByRole("region", { name: "Noise reduction studio" }),
  ).toBeVisible();
});

test.describe("iPhone installation", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
  });
  test("explains Add to Home Screen without overflowing the navigation", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Install app" }).click();
    await expect(page.getByRole("status")).toContainText("Add to Home Screen");
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(
      page.getByRole("button", { name: "Install app", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Close installation help" }).click();
    await expect(page.getByRole("status")).toHaveCount(0);
  });
});
