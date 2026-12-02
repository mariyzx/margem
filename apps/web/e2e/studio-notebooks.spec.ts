import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./support/sign-in";

const FIRST_ROUTE_LOAD = { timeout: 30_000 };
const NO_MATERIAL = "Ainda sem material";

async function createNotebook(page: Page, name: string) {
  await page.getByLabel("Nome do caderno").fill(name);
  await page.getByRole("button", { name: "Criar caderno" }).click();
}

function noteSaved(page: Page, text: string) {
  return page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" &&
      /\/notes\/[^/]+$/.test(new URL(res.url()).pathname) &&
      (res.request().postData() ?? "").includes(text),
  );
}

async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  for (let press = 0; press < 12; press++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("studio notebook list: sidebar, cards, back link, keyboard and mobile menu", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1222, height: 900 });
  await signIn(page, request, "studio-notebooks");

  await createNotebook(page, "Redes");
  await expect(page.getByRole("button", { name: "Escrever a primeira nota" })).toBeVisible();
  await page.getByRole("button", { name: "Novo caderno" }).click();
  await createNotebook(page, "Sistemas");
  await page.getByRole("button", { name: "Escrever a primeira nota" }).click();
  const saved = noteSaved(page, "Protocolos");
  await page.getByLabel("Título da nota").fill("Protocolos");
  expect((await saved).ok()).toBe(true);
  await expect(page).toHaveTitle("Protocolos — Margem");

  const sidebar = page.getByRole("complementary", { name: "Cadernos" });
  const studioLink = sidebar.getByRole("link", { name: "Estúdio", exact: true });
  const heading = page.getByRole("heading", { level: 1 });
  const topBar = page.getByRole("banner");
  const cards = page.locator("main a:has(h2)");
  await sidebar.evaluate((node) => node.setAttribute("data-same-sidebar", "true"));

  const sidebarTitles = sidebar.locator("nav > ul > li > div:first-child span[title]");
  await expect(sidebarTitles).toHaveCount(2);
  const sidebarOrder = await sidebarTitles.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("title")),
  );
  expect([...sidebarOrder].sort()).toEqual(["Redes", "Sistemas"]);

  await test.step("opens the notebook list from the sidebar", async () => {
    await studioLink.click();
    await expect(page).toHaveURL(/\/estudio$/, FIRST_ROUTE_LOAD);
    await expect(heading).toHaveText("Estúdio", FIRST_ROUTE_LOAD);
    await expect(heading).toBeFocused();
    await expect(studioLink).toHaveAttribute("aria-current", "page");
    await expect(sidebar).toHaveAttribute("data-same-sidebar", "true");
    await expect(cards).toHaveCount(2);
    expect(await cards.locator("h2").allTextContents()).toEqual(sidebarOrder);
    for (const card of await cards.all()) {
      await expect(card).toContainText(NO_MATERIAL);
    }
  });

  await test.step("opens a notebook studio and comes back through the top bar", async () => {
    await cards.filter({ has: page.getByRole("heading", { name: "Redes" }) }).click();
    await expect(page).toHaveURL(/\/estudio\/[^/]+$/, FIRST_ROUTE_LOAD);
    await expect(heading).toHaveText("Material do caderno", FIRST_ROUTE_LOAD);
    await expect(heading).toBeFocused();
    await expect(topBar).toContainText(/Estúdio\s*\/\s*Redes/);
    await expect(studioLink).toHaveAttribute("aria-current", "page");

    await topBar.getByRole("link", { name: "Estúdio", exact: true }).click();
    await expect(page).toHaveURL(/\/estudio$/);
    await expect(heading).toHaveText("Estúdio");
    await expect(heading).toBeFocused();
    await expect(cards).toHaveCount(2);
    await expect(sidebar).toHaveAttribute("data-same-sidebar", "true");
  });

  await test.step("opens a notebook studio with the keyboard", async () => {
    await tabTo(page, cards.first());
    await expect(cards.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/estudio\/[^/]+$/, FIRST_ROUTE_LOAD);
    await expect(heading).toHaveText("Material do caderno", FIRST_ROUTE_LOAD);
    await expect(topBar).toContainText(new RegExp(`Estúdio\\s*/\\s*${sidebarOrder[0]}`));
    await expect(sidebar).toHaveAttribute("data-same-sidebar", "true");
  });

  await test.step("closes the menu when choosing the studio on mobile", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const menuButton = page.getByRole("button", { name: "Abrir menu de cadernos" });
    await menuButton.click();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await studioLink.click();
    await expect(page).toHaveURL(/\/estudio$/, FIRST_ROUTE_LOAD);
    await expect(heading).toHaveText("Estúdio");
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    await expect(cards).toHaveCount(2);
  });
});
