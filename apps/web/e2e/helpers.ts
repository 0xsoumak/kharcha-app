import { expect, type Page } from "@playwright/test";
import { totpCode, type E2eUser } from "./fixtures";

/** Full sign-in on a new device: email → authenticator code → PIN. */
export async function signInNewDevice(page: Page, user: E2eUser, code?: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(user.email);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Authenticator code" })).toBeVisible();
  // Filling all 6 digits submits on its own.
  await page.getByLabel("6-digit code").fill(code ?? (await totpCode(user)));
  await expect(page.getByRole("heading", { name: "Your PIN" })).toBeVisible();
  await page.getByLabel("6-digit PIN").fill(user.pin);
  await expect(page).toHaveURL("/");
}
