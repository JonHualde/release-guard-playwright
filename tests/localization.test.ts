import { expect, test } from "@playwright/test";
import { HomePage } from "../page-objects";

test.describe("localization guard", () => {
  test("visitor can switch from French to English and keep preference across reload", async ({
    page,
  }) => {
    const home = new HomePage(page);

    await home.goTo();

    await expect(home.languageCurrent).toHaveAttribute("data-language", "fr");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");

    await home.selectLanguage("en");

    await expect(home.languageCurrent).toHaveAttribute("data-language", "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.reload({ waitUntil: "networkidle" });

    await expect(home.languageCurrent).toHaveAttribute("data-language", "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});
