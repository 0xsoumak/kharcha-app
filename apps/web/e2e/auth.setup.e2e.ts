// Signs the dev user in once through the real flow; the other specs reuse
// its cookies (session + trusted device) via storageState.
import { expect, test as setup } from "@playwright/test";
import { DEV_USER } from "./fixtures";
import { signInNewDevice } from "./helpers";

setup("sign in: email → authenticator → PIN", async ({ page }) => {
  await signInNewDevice(page, DEV_USER);
  await expect(page.getByText("DEV", { exact: true }).first()).toBeVisible();
  await page.context().storageState({ path: "e2e/.auth/dev.json" });
});
