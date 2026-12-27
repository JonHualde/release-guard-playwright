import { expect, test, type ConsoleMessage } from "@playwright/test";

test.describe("blog & admin surface guard", () => {
  test("blog journey, sitemap coherence, SEO metadata and zero runtime errors", async ({
    page,
    request,
    isMobile,
  }) => {
    const consoleErrors: ConsoleMessage[] = [];
    const pageErrors: Error[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg);
    });
    page.on("pageerror", (err) => pageErrors.push(err));

    // Read published blog URLs directly from /sitemap.xml to detect missing cards.
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    const publishedArticleUrls = Array.from(
      sitemapXml.matchAll(/<loc>(https:\/\/jonhualde\.com\/blog\/fr\/[^<]+)<\/loc>/g),
      (m) => m[1],
    );
    const hasPublishedArticles = publishedArticleUrls.length > 0;

    // 1. Check homepage navigation consistency with published state.
    await page.goto("/", { waitUntil: "networkidle" });
    if (hasPublishedArticles) {
      if (isMobile) {
        await page.getByTestId("mobile-nav-toggle").click();
        await expect(page.getByTestId("mobile-nav-link-blog")).toBeVisible();
        await page.getByTestId("mobile-nav-link-blog").click();
      } else {
        await expect(page.getByTestId("nav-link-blog")).toBeVisible();
        await page.getByTestId("nav-link-blog").click();
      }
      await page.waitForURL("**/blog");
    } else {
      await expect(page.getByTestId("nav-link-blog")).toHaveCount(0);
      expect(sitemapXml).not.toContain("https://jonhualde.com/blog");
      const blogRes = await page.goto("/blog", { waitUntil: "networkidle" });
      expect(blogRes?.status()).toBe(200);
    }

    // 2. Verify /blog index SEO metadata, canonical & layout.
    await expect(page.getByTestId("blog-page")).toBeVisible();
    const robotsContent = await page
      .locator('meta[name="robots"]')
      .first()
      .getAttribute("content");
    const robotsDirectives = (robotsContent ?? "")
      .split(",")
      .map((d) => d.trim().toLowerCase());
    if (hasPublishedArticles) {
      expect(robotsDirectives).toContain("index");
      expect(robotsDirectives).not.toContain("noindex");
    } else {
      expect(robotsDirectives).toContain("noindex");
    }
    const blogCanonical = await page
      .locator('link[rel="canonical"]')
      .first()
      .getAttribute("href");
    expect(blogCanonical).toBe("https://jonhualde.com/blog");

    const indexOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(indexOverflow).toBeLessThanOrEqual(1);

    // 3. When published articles exist in sitemap, require exact URL match & full Article -> Contact journey.
    if (hasPublishedArticles) {
      const articleLinks = page.locator('[data-testid^="blog-post-link-"]');
      const renderedPaths = await articleLinks.evaluateAll((els) =>
        els.map((el) => el.getAttribute("href") ?? ""),
      );
      for (const sitemapUrl of publishedArticleUrls) {
        const expectedPath = new URL(sitemapUrl).pathname;
        expect(renderedPaths).toContain(expectedPath);
      }

      const firstExpectedUrl = publishedArticleUrls[0];
      const firstExpectedPath = new URL(firstExpectedUrl).pathname;
      await page.locator(`a[href="${firstExpectedPath}"]`).first().click();
      await expect(page.getByTestId("blog-post-article")).toBeVisible();

      const articleCanonical = await page
        .locator('link[rel="canonical"]')
        .first()
        .getAttribute("href");
      expect(articleCanonical).toBe(firstExpectedUrl);

      const articleOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(articleOverflow).toBeLessThanOrEqual(1);

      await expect(page.getByTestId("blog-post-cta-link")).toBeVisible();
      await page.getByTestId("blog-post-cta-link").click();
      await expect(page.getByTestId("section-contact")).toBeInViewport();
      const calContainer = page.getByTestId("contact-cal-container");
      await expect(calContainer).toBeVisible();
      expect(await calContainer.getAttribute("data-cal-link")).toMatch(
        /^jon-hualde\/[a-z0-9-]+$/,
      );
      await expect(page.getByTestId("contact-cta")).toHaveAttribute(
        "href",
        /^https:\/\/cal\.com\/jon-hualde\/[a-z0-9-]+$/,
      );
    }

    const origin = new URL(page.url()).origin;
    const firstPartyErrors = consoleErrors.filter((msg) => {
      const url = msg.location().url;
      return !url || url.startsWith(origin);
    });
    expect(pageErrors).toHaveLength(0);
    expect(firstPartyErrors).toHaveLength(0);
  });

  test("drafts, draft media, unknown slugs, and admin paths strictly return 404", async ({
    request,
  }) => {
    const blockedPaths = [
      "/blog/fr/modele-article-qa",
      "/blog/fr/modele-article-qa/opengraph-image",
      "/blog/fr/article-inexistant-release-guard",
      "/blog-media/draft-secret.png",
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
