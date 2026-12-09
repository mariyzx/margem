import { expect, test } from "@playwright/test";
import { addSessionCookie, signIn } from "./support/sign-in";

test("the sign-in page offers only Google", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);

  const google = page.getByRole("link", { name: "Continuar com Google" });
  await expect(google).toBeVisible();
  await expect(google).toHaveAttribute("href", /\/auth\/google$/);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText(/e-mail/i)).toHaveCount(0);
});

test("sign out ends the session", async ({ page }) => {
  await signIn(page, "e2e-logout");

  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/\/entrar$/);

  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
});

test("sign out of every device ends the other sessions too", async ({ browser, page }) => {
  const email = await signIn(page, "e2e-logout-all");
  const otherContext = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  try {
    await addSessionCookie(otherContext, email);
    const otherPage = await otherContext.newPage();
    await otherPage.goto("/");
    await expect(otherPage.getByText(email)).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
    await expect(page).toHaveURL(/\/entrar$/);

    await otherPage.goto("/");
    await expect(otherPage).toHaveURL(/\/entrar$/);
  } finally {
    await otherContext.close();
  }
});
