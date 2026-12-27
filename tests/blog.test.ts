import { expect, test, type ConsoleMessage } from "@playwright/test";

test.describe("blog & admin surface guard", () => {
  test("blog index loads with zero first-party errors and no horizontal overflow", async ({
    page,
  }) => {
    const consoleErrors: ConsoleMessage[] = [];
    const pageErrors: Error[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg);
    });
    page.on("pageerror", (err) => pageErrors.push(err));

    const response = await page.goto("/blog", { waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);
    await expect(page.getByTestId("blog-page")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const origin = new URL(page.url()).origin;
    const firstPartyErrors = consoleErrors.filter((msg) => {
      const url = msg.location().url;
      return !url || url.startsWith(origin);
    });
    expect(pageErrors).toHaveLength(0);
    expect(firstPartyErrors).toHaveLength(0);

    // If at least one published article exists, exercise the full Blog -> Article -> Contact flow.
    const articleLinks = page.locator('[data-testid^="blog-post-link-"]');
    if ((await articleLinks.count()) > 0) {
      await articleLinks.first().click();
      await expect(page.getByTestId("blog-post-article")).toBeVisible();
      await expect(page.getByTestId("blog-post-cta-link")).toBeVisible();
      await page.getByTestId("blog-post-cta-link").click();
      await expect(page.getByTestId("section-contact")).toBeVisible();
    }
  });

  test("drafts, unknown slugs, and admin paths strictly return 404", async ({
    request,
  }) => {
    const blockedPaths = [
      "/blog/fr/modele-article-qa",
      "/blog/fr/article-inexistant-release-guard",
      "/admin",
      "/keystatic",
      "/api/keystatic",
    ];

    for (const path of blockedPaths) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${path} should return 404`).toBe(404);
    }
  });

  test("sitemap, robots.txt and JSON-LD respect privacy and SEO gates", async ({
    request,
  }) => {
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("https://jonhualde.com/");
    expect(sitemapXml).not.toContain("modele-article-qa");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain("Sitemap: https://jonhualde.com/sitemap.xml");
    expect(robotsTxt).not.toContain("Crawl-delay");

    const homeRes = await request.get("/");
    expect(homeRes.status()).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).not.toContain("addressCountry");
  });
});
