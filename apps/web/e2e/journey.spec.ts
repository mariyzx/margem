import { expect, test } from "@playwright/test";
import { signIn } from "./support/sign-in";

test("phase 1 study journey: sign-in -> notebook -> note -> study -> review", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
  await signIn(page, "journey");

  await page.getByLabel("Nome do caderno").fill("Sistemas Distribuídos");
  await page.getByRole("button", { name: "Criar caderno" }).click();
  await page.getByRole("button", { name: "Escrever a primeira nota" }).click();

  await page.getByLabel("Título da nota").fill("Consenso Raft");
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.type("Raft elege um líder por mandato.");

  // Select "líder" and create a question
  await page.keyboard.press("Home");
  await editor.selectText();
  await page.getByRole("button", { name: "Virar pergunta" }).click();

  await page
    .getByRole("textbox", { name: "Pergunta", exact: true })
    .fill("Quem coordena as entradas no Raft?");
  await page
    .getByRole("textbox", { name: "Resposta", exact: true })
    .fill("O líder eleito para o mandato.");
  await page.getByRole("button", { name: "Salvar pergunta" }).click();
  await expect(page.getByText("Quem coordena as entradas no Raft?")).toBeVisible();

  // Switch to Study mode, miss the question, and send errors to review
  await page.getByRole("button", { name: "Estudar", exact: true }).click();
  await page.getByRole("button", { name: "Mostrar resposta" }).click();
  await page.getByRole("button", { name: "Errei" }).click();
  await page.getByRole("button", { name: "Mandar erros pra revisão" }).click();
  await expect(page.getByText("Erros enviados para a revisão")).toBeVisible();

  // Review in /revisar
  await page.getByRole("link", { name: "Revisão do dia" }).click();
  await expect(page).toHaveURL(/\/revisar$/);
  await expect(page.getByText("Quem coordena as entradas no Raft?")).toBeVisible();
  await page.getByRole("button", { name: "Mostrar resposta" }).click();
  await page.getByRole("button", { name: /Fácil/ }).click();
  await expect(page.getByText("Tudo em dia por hoje")).toBeVisible();
});
