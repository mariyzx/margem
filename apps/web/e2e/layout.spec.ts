import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn } from "./support/sign-in";

const FIRST_TEXT = "Atomicidade significa tudo ou nada.";
const SECOND_TEXT = "Roteamento escolhe caminhos entre redes.";
const LIST_TEXT = "Isolamento evita leituras sujas";
const LIST_QUESTION = "O que o isolamento evita?";
const LAST_LINE = 60;
const QUOTED_LINE = 12;

function noteSaved(page: Page, text: string) {
  return page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" &&
      /\/notes\/[^/]+$/.test(new URL(res.url()).pathname) &&
      (res.request().postData() ?? "").includes(text),
  );
}

async function moveCaret(page: Page, scope: Locator, key: string, where: "start" | "end") {
  const waiter = await scope.evaluateHandle((node, atStart) => {
    const reached = () => {
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount || !selection.isCollapsed) return false;
      if (!node.contains(selection.anchorNode)) return false;
      const before = document.createRange();
      before.selectNodeContents(node);
      before.setEnd(selection.anchorNode!, selection.anchorOffset);
      return before.toString().length === (atStart ? 0 : (node.textContent ?? "").length);
    };
    const done = reached()
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          const onChange = () => {
            if (!reached()) return;
            document.removeEventListener("selectionchange", onChange);
            resolve();
          };
          document.addEventListener("selectionchange", onChange);
        });
    return { done };
  }, where === "start");
  await page.keyboard.press(key);
  await waiter.evaluate((holder) => holder.done);
}

function placeCaret(page: Page, editor: Locator, key: "Control+Home" | "Control+End") {
  return moveCaret(page, editor, key, key === "Control+Home" ? "start" : "end");
}

async function selectLine(page: Page, line: Locator) {
  await line.click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
}

async function settle(page: Page) {
  await page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

async function activeStop(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return "";
    if (element.classList.contains("ProseMirror")) return "editor";
    return (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();
  });
}

async function expectTabsStayOut(page: Page, selectors: string[], presses: number) {
  for (let press = 0; press < presses; press++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(
      (list) => list.filter((selector) => document.activeElement?.closest(selector)),
      selectors,
    );
    expect(inside).toEqual([]);
  }
}

function expectInOrder(stops: string[], expected: Array<string | RegExp>) {
  let from = 0;
  for (const wanted of expected) {
    const found = stops.findIndex(
      (stop, index) =>
        index >= from && (typeof wanted === "string" ? stop === wanted : wanted.test(stop)),
    );
    expect(
      found,
      `focus stop ${String(wanted)} after position ${from} in [${stops.join(" | ")}]`,
    ).toBeGreaterThanOrEqual(0);
    from = found + 1;
  }
}

async function readBlock(block: Locator) {
  return {
    id: await block.getAttribute("data-block-id"),
    origin: await block.getAttribute("data-origin"),
  };
}

async function expectNoHorizontalOverflow(page: Page) {
  const body = await page.evaluate(() => {
    const style = window.getComputedStyle(document.body);
    return {
      marginLeft: style.marginLeft,
      marginRight: style.marginRight,
      left: document.body.getBoundingClientRect().left,
    };
  });
  expect(body).toEqual({ marginLeft: "0px", marginRight: "0px", left: 0 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.body.getBoundingClientRect().width,
      ),
    )
    .toBeLessThanOrEqual(1);
}

test("editor layout: focus, study, material, alignment and mobile", async ({ page, request }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1222, height: 900 });
  await signIn(page, request, "layout");
  await page.getByLabel("Nome do caderno").fill("System Design");
  await page.getByRole("button", { name: "Criar caderno" }).click();
  await page.getByRole("button", { name: "Escrever a primeira nota" }).click();
  await page.getByLabel("Título da nota").fill("Banco de dados");

  const editor = page.locator(".ProseMirror");
  const cards = page.locator("#note-margin aside > div > ul > li");
  const header = page.getByRole("banner");
  const formatting = page.getByRole("group", { name: "Formatação" });
  const textWidth = () => editor.evaluate((node) => node.getBoundingClientRect().width);
  const widths = (wide: boolean, marginOpen: boolean) =>
    page.evaluate(
      ({ wide: isWide, marginOpen: isMarginOpen }) => {
        const main = document.querySelector("main")!.getBoundingClientRect().width;
        const sidebar = document.getElementById("notebook-sidebar")!.getBoundingClientRect().width;
        const sheetMax = isMarginOpen ? (isWide ? 1312 : 1092) : isWide ? 1012 : 792;
        const sheet = Math.min(sheetMax, main - 48);
        const text = Math.min(isWide ? 900 : 680, sheet - (isMarginOpen ? 300 : 0) - 112);
        return { main, sidebar, body: document.body.getBoundingClientRect().width, text };
      },
      { wide, marginOpen },
    );
  const expectTextWidth = async (wide: boolean, marginOpen: boolean, fixed?: number) => {
    await settle(page);
    await expect
      .poll(async () => Math.abs((await textWidth()) - (await widths(wide, marginOpen)).text))
      .toBeLessThanOrEqual(1);
    if (fixed !== undefined) expect((await widths(wide, marginOpen)).text).toBe(fixed);
  };
  const top = (target: Locator) => target.evaluate((node) => node.getBoundingClientRect().top);
  const cardGap = () =>
    cards.evaluateAll((nodes) => {
      const first = nodes[0]!.getBoundingClientRect();
      const second = nodes[1]!.getBoundingClientRect();
      return second.top - first.bottom;
    });
  const toolbarPergunta = page.getByRole("button", { name: "Pergunta", exact: true });
  const questionField = page.getByRole("textbox", { name: "Pergunta", exact: true });
  const answerField = page.getByRole("textbox", { name: "Resposta", exact: true });
  const material = page.getByRole("button", { name: "Material", exact: true });
  const closeSidebar = page.getByRole("button", { name: "Fechar barra lateral" });
  const openSidebar = page.getByRole("button", { name: "Cadernos", exact: true });
  const closeMargin = page.getByRole("button", { name: /^Fechar margem/ });
  const openMargin = page.getByRole("button", { name: /^Abrir margem/ });
  const wideToggle = page.getByRole("button", { name: "Texto largo" });

  await test.step("writes the first text and waits for the right save", async () => {
    const saved = noteSaved(page, FIRST_TEXT);
    await editor.click();
    await page.keyboard.type(FIRST_TEXT);
    expect((await saved).ok()).toBe(true);
  });

  await test.step("navigates with the keyboard only", async () => {
    await closeSidebar.focus();
    const stops: string[] = [];
    for (let press = 0; press < 90; press++) {
      await page.keyboard.press("Tab");
      const stop = await activeStop(page);
      stops.push(stop);
      if (stop === "Sugerir lacunas e perguntas") break;
    }
    expectInOrder(stops, [
      "Revisão do dia",
      "Escrever",
      "Estudar",
      "Material",
      "Texto largo",
      /^Fechar margem/,
      "Negrito",
      "Código",
      "Título da nota",
      "editor",
      "Sugerir lacunas e perguntas",
    ]);

    await closeSidebar.focus();
    await page.keyboard.press("Enter");
    await expect(openSidebar).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await activeStop(page)).toBe("Escrever");
    await page.keyboard.press("Shift+Tab");
    await expect(openSidebar).toBeFocused();
    await expectTabsStayOut(page, ["#notebook-sidebar"], 40);
    await openSidebar.focus();
    await page.keyboard.press("Space");
    await expect(closeSidebar).toBeFocused();
    await expect(closeSidebar).toHaveAttribute("aria-expanded", "true");

    await wideToggle.focus();
    await page.keyboard.press("Tab");
    await expect(closeMargin).toBeFocused();
    await page.keyboard.press("Space");
    await expect(openMargin).toBeFocused();
    await expect(openMargin).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: /^Pomodoro:/ })).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await activeStop(page)).toBe("Negrito");
    await expectTabsStayOut(page, ["#note-margin", "#material-panel"], 25);
    await editor.click();
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest("#note-margin, #material-panel")),
      ),
    ).toBe(false);
    await openMargin.focus();
    await page.keyboard.press("Enter");
    await expect(closeMargin).toBeFocused();
    await expect(closeMargin).toHaveAttribute("aria-expanded", "true");
    await editor.click();
    await page.keyboard.press("Tab");
    expect(await activeStop(page)).toBe("Sugerir lacunas e perguntas");

    await page.getByRole("button", { name: "Estudar", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(material).toBeFocused();
    await page.keyboard.press("Enter");
    const closeMaterial = page.getByRole("button", { name: "Fechar material" });
    await expect(closeMaterial).toBeFocused();
    await expect(material).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => Boolean(document.activeElement?.closest("#material-panel"))),
    ).toBe(true);
    expect(await activeStop(page)).not.toBe("Fechar material");
    await page.keyboard.press("Escape");
    await expect(material).toBeFocused();
    await expect(material).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("complementary", { name: "Material de apoio" })).toBeHidden();
    await page.keyboard.press("Tab");
    expect(await activeStop(page)).toBe("Texto largo");
    await expectTabsStayOut(page, ["#material-panel"], 12);
  });

  await test.step("uses the available width and centers the text", async () => {
    const open = await widths(false, true);
    expect(open.sidebar).toBe(260);
    expect(Math.abs(open.main - (open.body - 260))).toBeLessThanOrEqual(1);
    expect(open.text).toBeLessThan(680);
    await expectTextWidth(false, true);

    await expect(closeSidebar).toHaveAttribute("aria-expanded", "true");
    await expect(closeSidebar).toHaveAttribute("aria-controls", "notebook-sidebar");
    await closeSidebar.focus();
    await page.keyboard.press("Enter");
    await expect(openSidebar).toBeFocused();
    await expect(openSidebar).toHaveAttribute("aria-expanded", "false");
    await expect(openSidebar).toHaveAttribute("aria-controls", "notebook-sidebar");
    await expectTextWidth(false, true, 680);

    await closeMargin.click();
    await expect(openMargin).toBeFocused();
    await expect(openMargin).toHaveAttribute("aria-expanded", "false");
    await expectTextWidth(false, false, 680);
    const centerOffset = () =>
      editor.evaluate((node) => {
        const text = node.getBoundingClientRect();
        const main = node.closest("main")!.getBoundingClientRect();
        return Math.abs(text.left + text.width / 2 - (main.left + main.width / 2));
      });
    await expect.poll(centerOffset).toBeLessThanOrEqual(1);

    await wideToggle.click();
    await expectTextWidth(true, false, 900);
    await expect.poll(centerOffset).toBeLessThanOrEqual(1);
  });

  await test.step("restores preferences", async () => {
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
    await page.reload();
    await expect(editor).toContainText(FIRST_TEXT);
    await expect(wideToggle).toHaveAttribute("aria-pressed", "true");
    await expect(openSidebar).toBeVisible();
    await expect(openMargin).toBeVisible();
    await wideToggle.click();
    await expect(wideToggle).toHaveAttribute("aria-pressed", "false");
  });

  await test.step("opens the closed margin to create a question", async () => {
    await editor.selectText();
    await toolbarPergunta.click();
    await expect(questionField).toBeFocused();
    await expect(closeMargin).toHaveAttribute("aria-expanded", "true");
    await questionField.fill("O que é atomicidade?");
    await answerField.fill("Tudo ou nada.");
    await page.getByRole("button", { name: "Salvar pergunta" }).click();
    await expect(page.getByText("O que é atomicidade?")).toBeVisible();
  });

  await test.step("keeps close questions separate and follows the text", async () => {
    await editor.selectText();
    await toolbarPergunta.click();
    await expect(questionField).toBeFocused();
    await questionField.fill("Qual propriedade significa tudo ou nada?");
    await answerField.fill("Atomicidade.");
    await page.getByRole("button", { name: "Salvar pergunta" }).click();
    await expect(page.getByText("Qual propriedade significa tudo ou nada?")).toBeVisible();

    await expect(cards).toHaveCount(2);
    await expect.poll(async () => Math.abs((await cardGap()) - 12)).toBeLessThanOrEqual(1);

    const quoteBlock = editor.locator("p", { hasText: "Atomicidade significa" });
    const lineHeight = await quoteBlock.evaluate((node) =>
      Number.parseFloat(window.getComputedStyle(node).lineHeight),
    );
    const quoteBefore = await top(quoteBlock);
    const distance = async () => Math.abs((await top(cards.first())) - (await top(quoteBlock)));
    await quoteBlock.click();
    await placeCaret(page, editor, "Control+Home");
    for (let index = 0; index < 12; index++) await page.keyboard.press("Enter");

    await expect
      .poll(async () => (await top(quoteBlock)) - quoteBefore)
      .toBeGreaterThanOrEqual(12 * lineHeight - 1);
    await expect.poll(distance).toBeLessThan(40);
    await expect.poll(async () => Math.abs((await cardGap()) - 12)).toBeLessThanOrEqual(1);
  });

  await test.step("studies with the margin closed and keeps the answer", async () => {
    await page.getByRole("button", { name: /^Fechar margem, 2 perguntas/ }).click();
    await page.getByRole("button", { name: "Estudar", exact: true }).click();
    const openCounted = page.getByRole("button", { name: "Abrir margem, 2 perguntas" });
    await expect(openCounted).toBeVisible();
    await openCounted.click();
    const answer = page.getByLabel("Sua resposta (opcional)").first();
    await answer.fill("Ou tudo acontece, ou nada acontece.");
    await closeMargin.click();
    await openMargin.click();
    await expect(answer).toHaveValue("Ou tudo acontece, ou nada acontece.");
    await page.getByRole("button", { name: "Escrever", exact: true }).click();
  });

  await test.step("separates opening the panel from opening the source", async () => {
    const sourceUpdates: string[] = [];
    page.on("request", (req) => {
      const body = req.postData() ?? "";
      if (req.method() === "PATCH" && body.includes("materialOpenedAt")) sourceUpdates.push(body);
    });

    await material.click();
    await expect(material).toHaveAttribute("aria-expanded", "true");
    const panel = page.getByRole("complementary", { name: "Material de apoio" });
    await panel.getByRole("button", { name: "Colar material" }).click();
    await panel.getByLabel("Título do material").fill("Aula de transações");
    await page.keyboard.press("Escape");
    await expect(material).toBeFocused();
    await expect(material).toHaveAttribute("aria-expanded", "false");
    await material.click();
    await expect(panel.getByLabel("Título do material")).toHaveValue("Aula de transações");
    await panel
      .getByLabel("Texto do material")
      .fill("Uma transação mantém o banco consistente mesmo quando há falhas.");
    await panel.getByRole("button", { name: "Anexar material à nota" }).click();
    const openSource = panel.getByRole("button", { name: "Abrir o material" });
    await expect(openSource).toBeVisible();

    await editor.click({ position: { x: 5, y: 5 } });
    await placeCaret(page, editor, "Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Escrevi de memória.");
    await expect(editor.locator("p", { hasText: "Escrevi de memória." })).toHaveAttribute(
      "data-origin",
      "memory",
    );
    expect(sourceUpdates).toHaveLength(0);

    await openSource.click();
    await expect.poll(() => sourceUpdates.length).toBe(1);
    await expect(openSource).toBeHidden();
    await page.keyboard.press("Escape");
    const saved = noteSaved(page, "Completei com o material.");
    await editor.click({ position: { x: 5, y: 5 } });
    await placeCaret(page, editor, "Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Completei com o material.");
    await expect(editor.locator("p", { hasText: "Completei com o material." })).toHaveAttribute(
      "data-origin",
      "material",
    );
    expect((await saved).ok()).toBe(true);
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
    expect(sourceUpdates).toHaveLength(1);
  });

  await test.step("keeps typed text with its block after Enter at the start", async () => {
    const memoryBlock = editor.locator("p", { hasText: "Escrevi de memória." });
    const original = await readBlock(memoryBlock);
    expect(original.id).toBeTruthy();
    expect(original.origin).toBe("memory");

    const saved = noteSaved(page, "Inicio Escrevi");
    await memoryBlock.click();
    await moveCaret(page, memoryBlock, "Home", "start");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Inicio ");

    await expect(memoryBlock).toHaveText("Inicio Escrevi de memória.");
    await expect(memoryBlock).toHaveAttribute("data-block-id", original.id!);
    await expect(memoryBlock).toHaveAttribute("data-origin", "memory");
    const above = memoryBlock.locator("xpath=preceding-sibling::*[1]");
    await expect(above).toHaveText("");
    expect(await above.evaluate((node) => node.tagName)).toBe("P");
    await expect(above).toHaveAttribute("data-origin", "material");
    const aboveBlock = await readBlock(above);
    expect(aboveBlock.id).toBeTruthy();
    expect(aboveBlock.id).not.toBe(original.id);
    expect((await saved).ok()).toBe(true);

    const listButton = page.getByRole("button", { name: "Lista", exact: true });
    await memoryBlock.click();
    await listButton.click();
    const topList = editor.locator(":scope > ul", { hasText: "Inicio Escrevi de memória." });
    await expect(topList).toHaveAttribute("data-origin", "memory");
    await expect(listButton).toHaveAttribute("aria-pressed", "true");
    await listButton.click();
    await expect(editor.locator(":scope > ul")).toHaveCount(0);
    await expect(memoryBlock).toHaveAttribute("data-origin", "memory");
    await expect(memoryBlock).toHaveAttribute("data-block-id", original.id!);
  });

  await test.step("scrolls up to the question form when its quote is above the visible area", async () => {
    await closeMargin.click();
    await expect(openMargin).toHaveAttribute("aria-expanded", "false");
    await editor.click({ position: { x: 5, y: 5 } });
    await placeCaret(page, editor, "Control+End");
    for (let line = 1; line <= LAST_LINE; line++) {
      await page.keyboard.press("Enter");
      await page.keyboard.type(`Linha ${line}`);
    }
    const quoted = editor.locator("p", { hasText: new RegExp(`^Linha ${QUOTED_LINE}$`) });
    await selectLine(page, quoted);
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    const farDown = await page.evaluate(() => window.scrollY);
    const quotedBox = (await quoted.boundingBox())!;
    const headerBox = (await header.boundingBox())!;
    expect(farDown).toBeGreaterThan(900);
    expect(quotedBox.y + quotedBox.height).toBeLessThan(headerBox.y + headerBox.height);

    await toolbarPergunta.click();
    await expect(questionField).toBeFocused();
    await expect(page.getByRole("complementary", { name: "Material de apoio" })).toBeHidden();
    await settle(page);
    const form = questionField.locator("xpath=ancestor::form");
    await expect
      .poll(async () => {
        const formBox = (await form.boundingBox())!;
        const fieldBox = (await questionField.boundingBox())!;
        const headerNow = (await header.boundingBox())!;
        const toolbarNow = (await formatting.boundingBox())!;
        const quoteNow = (await quoted.boundingBox())!;
        const viewport = page.viewportSize()!;
        const fixedBottom = Math.max(
          headerNow.y + headerNow.height,
          toolbarNow.y + toolbarNow.height,
        );
        return {
          scrolledUp: (await page.evaluate(() => window.scrollY)) < farDown,
          formBelowFixed: formBox.y >= fixedBottom,
          fieldBelowFixed: fieldBox.y >= fixedBottom,
          formInsideBottom: formBox.y + formBox.height <= viewport.height,
          fieldInsideSides: fieldBox.x >= 0 && fieldBox.x + fieldBox.width <= viewport.width,
          nearQuote: Math.abs(formBox.y - quoteNow.y) < 40,
        };
      })
      .toEqual({
        scrolledUp: true,
        formBelowFixed: true,
        fieldBelowFixed: true,
        formInsideBottom: true,
        fieldInsideSides: true,
        nearQuote: true,
      });
    await page.locator("#note-margin").getByRole("button", { name: "Cancelar" }).click();
  });

  await test.step("keeps a question on a list item near it, also after reload", async () => {
    const saved = noteSaved(page, LIST_TEXT);
    await editor.locator("p", { hasText: new RegExp(`^Linha ${LAST_LINE}$`) }).click();
    await placeCaret(page, editor, "Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type(`- ${LIST_TEXT}`);
    expect((await saved).ok()).toBe(true);

    const savedNested = noteSaved(page, "Subitem do isolamento");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Subitem do isolamento");
    await page.keyboard.press("Tab");
    await expect(editor.locator("li li", { hasText: "Subitem do isolamento" })).toBeVisible();
    await expect(editor).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(editor.locator("li li")).toHaveCount(0);
    await expect(editor).toBeFocused();
    expect((await savedNested).ok()).toBe(true);

    const item = editor.locator("li", { hasText: LIST_TEXT });
    await expect(item).toBeVisible();
    await selectLine(page, item);
    await toolbarPergunta.click();
    await expect(questionField).toBeFocused();
    await questionField.fill(LIST_QUESTION);
    await answerField.fill("Leituras sujas.");
    await page.getByRole("button", { name: "Salvar pergunta" }).click();

    const card = cards.filter({ hasText: LIST_QUESTION });
    await expect(card).toBeVisible();
    const distance = async () => Math.abs((await top(card)) - (await top(item)));
    await expect.poll(distance).toBeLessThan(40);

    await page.reload();
    await expect(item).toBeVisible();
    await expect(card).toBeVisible();
    await expect.poll(distance).toBeLessThan(40);
  });

  await test.step("opens the first note again from the sidebar search", async () => {
    await openSidebar.click();
    const sidebar = page.getByRole("complementary", { name: "Cadernos" });
    await expect(sidebar.getByRole("button", { name: "Fechar barra lateral" })).toBeFocused();
    await expect(sidebar.getByRole("button", { name: "System Design 1 nota" })).toBeVisible();

    const savedSecond = noteSaved(page, SECOND_TEXT);
    await sidebar.getByRole("button", { name: "Nova nota em System Design" }).click();
    const title = page.getByLabel("Título da nota");
    await expect(title).toHaveValue("");
    await expect(sidebar.getByRole("button", { name: "System Design 2 notas" })).toBeVisible();
    await title.fill("Redes de computadores");
    await editor.click();
    await page.keyboard.type(SECOND_TEXT);
    expect((await savedSecond).ok()).toBe(true);
    await expect(editor).toContainText(SECOND_TEXT);
    await expect(editor).not.toContainText(FIRST_TEXT);

    await sidebar.getByRole("searchbox").fill("Banco de dados");
    await sidebar.getByRole("button", { name: /Banco de dados Nota/ }).click();
    await expect(title).toHaveValue("Banco de dados");
    await expect(editor).toContainText(FIRST_TEXT);
    await expect(editor).not.toContainText(SECOND_TEXT);
  });

  await test.step("keeps the sidebar, text and position across screens", async () => {
    const sidebar = page.getByRole("complementary", { name: "Cadernos" });
    const marked = "Texto antes de trocar de tela.";
    const noteUrl = page.url();
    const address = new URL(noteUrl);
    expect(address.search).toBe("");
    expect(new URLSearchParams(address.hash.slice(1)).get("note")).toBeTruthy();
    await sidebar.evaluate((node) => node.setAttribute("data-same-sidebar", "true"));

    const screens = [
      ["Estúdio", "Estúdio"],
      ["Revisão do dia", "Revisão do dia"],
      ["Assistente de IA", "Assistente de IA"],
    ] as const;
    for (const [index, [link, heading]] of screens.entries()) {
      const text = `${marked} ${index}`;
      const line = editor.locator("p", { hasText: new RegExp(`^Linha ${40 + index}`) });
      const saved = noteSaved(page, text);
      await line.click();
      await page.keyboard.press("End");
      await page.keyboard.type(` ${text}`);
      const position = await page.evaluate(() => window.scrollY);
      expect(position).toBeGreaterThan(300);

      await sidebar.getByRole("link", { name: link, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await expect(sidebar).toHaveAttribute("data-same-sidebar", "true");
      await expect(sidebar.getByRole("button", { name: /Você estava aqui/ })).toBeVisible();
      expect((await saved).ok()).toBe(true);

      if (index === 0) await page.goBack();
      else await sidebar.getByRole("link", { name: "Margem, abrir a última nota" }).click();
      await expect(page).toHaveURL(noteUrl);
      await expect(editor).toContainText(text);
      await expect
        .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - position))
        .toBeLessThanOrEqual(2);
    }

    await page.reload();
    await expect(page).toHaveURL(noteUrl);
    for (const index of screens.keys()) {
      await expect(editor).toContainText(`${marked} ${index}`);
    }
  });

  await test.step("uses a modal material panel and normal list on mobile", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(wideToggle).toBeHidden();
    await material.click();
    const dialog = page.getByRole("dialog", { name: "Material de apoio" });
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(material).toBeFocused();
    await expect(cards.first()).toHaveCSS("position", "static");
    await expect(page.locator("main article")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 375, height: 667 });
    await expect(cards.first()).toHaveCSS("position", "static");
    await expectNoHorizontalOverflow(page);
  });

  await test.step("keeps the page and the selection toolbar inside the window on mobile", async () => {
    const lastLine = editor.locator("p", { hasText: new RegExp(`^Linha ${LAST_LINE}$`) });
    const toolbar = page.getByRole("toolbar", { name: "Ações para o trecho selecionado" });
    for (const width of [390, 375]) {
      await page.setViewportSize({ width, height: 844 });
      await lastLine.click();
      await expectNoHorizontalOverflow(page);

      await selectLine(page, lastLine);
      await expect(toolbar).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expect
        .poll(async () => {
          const box = (await toolbar.boundingBox())!;
          const headerBox = (await header.boundingBox())!;
          const sizes = await toolbar.getByRole("button").evaluateAll((nodes) =>
            nodes.map((node) => {
              const rect = node.getBoundingClientRect();
              return Math.min(rect.width, rect.height);
            }),
          );
          return {
            insideSides: box.x >= 0 && box.x + box.width <= width,
            belowHeader: box.y >= headerBox.y + headerBox.height,
            touchTargets: sizes.every((size) => size >= 44),
          };
        })
        .toEqual({ insideSides: true, belowHeader: true, touchTargets: true });

      await editor.selectText();
      await expect(toolbar).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});
