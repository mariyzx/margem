import { expect, type APIRequestContext, type Page } from "@playwright/test";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

export async function signIn(
  page: Page,
  request: APIRequestContext,
  prefix: string,
): Promise<void> {
  const email = `${prefix}-${Date.now()}@margem.local`;
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link de entrada" }).click();
  await expect(page.getByText("Link enviado", { exact: true })).toBeVisible();

  let magicUrl = "";
  await expect
    .poll(async () => {
      const list = (await (await request.get(`${MAILPIT_URL}/api/v1/messages`)).json()) as {
        messages: Array<{ ID: string; To: Array<{ Address: string }> }>;
      };
      const message = list.messages.find((item) =>
        item.To.some((recipient) => recipient.Address.toLowerCase() === email),
      );
      if (!message) return "";
      const detail = (await (
        await request.get(`${MAILPIT_URL}/api/v1/message/${message.ID}`)
      ).json()) as { Text: string };
      magicUrl = detail.Text.match(/https?:\/\/[^\s]+\/entrar\/verificar\?token=[^\s]+/)?.[0] ?? "";
      return magicUrl;
    })
    .not.toBe("");

  await page.goto(magicUrl);
  await expect(page).toHaveURL(/\/$/);
}
