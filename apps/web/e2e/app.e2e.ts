import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { NEW_USER } from "./fixtures";
import { signInNewDevice } from "./helpers";

const dialog = (page: Page) => page.getByRole("dialog");
/** The toast region (other role=status elements exist, e.g. Activity totals). */
const toast = (page: Page) => page.locator("[role=status][aria-live=polite]");

test.describe("entries", () => {
  test("add with the N shortcut, edit, delete and undo", async ({ page }) => {
    await page.goto("/transactions");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Quick add.
    await page.keyboard.press("n");
    await expect(dialog(page).getByRole("heading", { name: "New entry" })).toBeVisible();
    await dialog(page).getByLabel("Amount").fill("123.45");
    await dialog(page).locator("label", { hasText: "Groceries" }).click();
    await dialog(page).getByLabel("Note").fill("e2e milk run");
    await dialog(page)
      .getByRole("button", { name: /^Save ₹/ })
      .click();
    await expect(toast(page)).toContainText("added to Groceries");
    await expect(dialog(page)).toBeHidden();

    // It's in Activity; search finds it.
    await page.getByRole("searchbox").fill("e2e milk");
    const row = page.getByRole("button", { name: /^e2e milk run/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText("123.45");

    // Edit the amount.
    await row.click();
    await expect(dialog(page).getByRole("heading", { name: "Edit entry" })).toBeVisible();
    await dialog(page).getByLabel("Amount").fill("150");
    await dialog(page).getByRole("button", { name: "Save changes" }).click();
    await expect(toast(page)).toContainText("Entry updated");
    await expect(row).toContainText("150");

    // Delete, then Undo brings it back.
    await page.getByRole("button", { name: "Delete e2e milk run" }).click();
    await expect(row).toBeHidden();
    // The newest toast is last; the "added" one may still be showing.
    await page.getByRole("button", { name: "Undo" }).last().click();
    await expect(row).toBeVisible();
  });
});

test.describe("budgets", () => {
  test("set and remove the overall cap", async ({ page }) => {
    await page.goto("/budgets");
    await page.getByRole("button", { name: /(Set|Edit) limit for overall cap/ }).click();
    await page.getByLabel("Limit for overall cap").fill("54321");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(toast(page)).toContainText("Limit for overall cap set to ₹54,321");
    await expect(page.locator("section[aria-labelledby=cap-h]")).toContainText("54,321");

    await page.reload();
    await expect(page.locator("section[aria-labelledby=cap-h]")).toContainText("54,321");
    await page.getByRole("button", { name: "Edit limit for overall cap" }).click();
    await page.getByRole("button", { name: "Remove limit" }).click();
    await expect(page.locator("section[aria-labelledby=cap-h]")).toContainText("None");
  });
});

test.describe("settings", () => {
  test("CSV export downloads every entry", async ({ page }) => {
    await page.goto("/settings");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^kharcha-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = await readFile((await file.path())!, "utf8");
    const lines = csv.trim().split(/\r?\n/);
    expect(lines[0]).toMatch(/^Date,/);
    expect(lines.length).toBeGreaterThan(50);
  });

  test("the dev user is marked as such", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByText("Dev user — dummy data")).toBeVisible();
  });
});

test.describe("sign-out and trusted device", () => {
  // A fresh browser: its own session and device cookie.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("after signing out, a trusted device only needs the PIN", async ({ page }) => {
    await expect(page.goto("/")).resolves.toBeTruthy();
    await expect(page).toHaveURL("/sign-in");

    await signInNewDevice(page, NEW_USER);
    await expect(page.getByText("DEV", { exact: true })).toHaveCount(0);

    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByText(NEW_USER.email)).toBeVisible();

    // Wrong PIN first: counted, not fatal.
    await page.getByLabel("6-digit PIN").fill("000000");
    await expect(page.getByRole("alert")).toContainText("Wrong PIN. 4 tries left");
    await page.getByLabel("6-digit PIN").fill(NEW_USER.pin);
    await expect(page).toHaveURL("/");
  });
});

test.describe("accessibility (axe)", () => {
  for (const [name, path] of [
    ["overview", "/"],
    ["insights", "/insights"],
    ["activity", "/transactions"],
    ["budgets", "/budgets"],
    ["settings", "/settings"],
    ["categories", "/settings/categories"],
  ] as const) {
    test(`${name} has no axe violations`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test("add-entry dialog has no axe violations", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("n");
    await expect(dialog(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
    expect(results.violations).toEqual([]);
  });

  test("activity date range picker: quick range, custom range, no axe violations", async ({
    page,
  }) => {
    await page.goto("/transactions");
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    const trigger = page.getByRole("button", { name: /^When/ });
    await expect(trigger).toContainText("This cycle");

    await trigger.click();
    const picker = page.getByRole("dialog", { name: /pick a date range/ });
    await expect(picker).toBeVisible();
    const results = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
    expect(results.violations).toEqual([]);

    // A quick range applies at once.
    await picker.getByRole("button", { name: "Last 3 months" }).click();
    await expect(picker).toBeHidden();
    await expect(page).toHaveURL(/when=3m/);
    await expect(trigger).toContainText("Last 3 months");

    // A custom range needs two days, then Apply.
    await trigger.click();
    await picker.getByRole("gridcell").getByRole("button").first().click();
    await picker.getByRole("gridcell").getByRole("button").nth(4).click();
    await picker.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=/);
    await expect(page).not.toHaveURL(/when=/);
  });

  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    test("sign-in has no axe violations", async ({ page }) => {
      await page.goto("/sign-in");
      await expect(page.getByLabel("Email")).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations).toEqual([]);
    });
  });
});
