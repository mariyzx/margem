import type {
  AiSettings,
  NotebookDto,
  NoteDto,
  ReviewCardDto,
  SessionActivityDto,
  StudioSourceDto,
} from "@margem/shared";
import { ToastProvider, ToastViewport } from "@margem/ui";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { navigation, router } from "../../test/navigation";

const motionPreference = vi.hoisted(() => ({ reduced: false }));
const heldLink = vi.hoisted(() => ({ held: false }));

vi.mock("next/navigation", () => import("../../test/navigation"));
vi.mock("next/link", async () => {
  const { LinkStub } = await import("../../test/navigation");
  return {
    default: ({ onClick, onNavigate, ...props }: React.ComponentProps<typeof LinkStub>) => {
      let newTab = false;
      return (
        <LinkStub
          {...props}
          onClickCapture={(event) => {
            newTab = event.ctrlKey || event.metaKey;
            onClick?.(event);
          }}
          onNavigate={(event) => {
            if (!newTab) onNavigate?.(event);
            if (newTab || heldLink.held) event.preventDefault();
          }}
        />
      );
    },
  };
});
vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => motionPreference.reduced,
}));
vi.mock("../../lib/use-header-height", () => ({ useHeaderHeight: vi.fn() }));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  buildStudioSession: vi.fn(),
  createNote: vi.fn(),
  fetchAiSettings: vi.fn(),
  fetchCurrentUser: vi.fn(),
  fetchDueReviews: vi.fn(),
  fetchNote: vi.fn(),
  fetchNotebooks: vi.fn(),
  fetchStudioNotebooks: vi.fn(),
  fetchStudioOverview: vi.fn(),
  submitReview: vi.fn(),
}));

import { PromptHandoff } from "../../components/ai/prompt-handoff";
import { ScreenHeading, ScreenMain } from "../../components/screen-title";
import { ShellContext, useShell } from "../../components/shell-context";
import { ThemeProvider } from "../../components/theme-toggle";
import {
  ApiError,
  buildStudioSession,
  createNote,
  fetchAiSettings,
  fetchCurrentUser,
  fetchDueReviews,
  fetchNote,
  fetchNotebooks,
  fetchStudioNotebooks,
  fetchStudioOverview,
  submitReview,
} from "../../lib/api";
import { useNotesScreen } from "../../lib/use-workspace";
import { messages } from "../../messages/pt-br";
import AccountPage from "./configuracoes/conta/page";
import AssistantPage from "./configuracoes/ia/page";
import StudioNotebooksPage from "./estudio/page";
import StudioPage from "./estudio/[notebookId]/page";
import AppLayout from "./layout";
import ReviewPage from "./revisar/page";

const now = "2026-12-01T12:00:00.000Z";
const user = { id: "u1", email: "teste@margem.local", name: null, avatarUrl: null };
const notebooks: NotebookDto[] = ["nb1", "nb2"].map((id) => ({
  id,
  name: id === "nb1" ? "System Design" : "Biologia Molecular",
  color: "bic",
  createdAt: now,
  updatedAt: now,
  notes: [],
}));
const source: StudioSourceDto = {
  id: "s1",
  title: "Aula de mitose",
  type: "text",
  status: "ready",
  createdAt: now,
  reviewItems: 0,
  mastered: 0,
  mastery: null,
  decks: [],
};
const card: ReviewCardDto = {
  id: "r1",
  kind: "question",
  refId: "q1",
  noteId: "n/1",
  notebookId: "nb1",
  notebookName: "System Design",
  prompt: "O que é quorum?",
  answer: "A maioria dos nós.",
  quote: null,
  due: now,
  intervals: { again: 0, hard: 1, easy: 4 },
};
const settings: AiSettings = {
  enabled: true,
  promptTarget: "claude",
  features: {
    suggestClozesQuestions: true,
    gradeAnswers: true,
    explainAfterError: true,
    askNotebook: true,
  },
  credentials: [],
};

const activities: SessionActivityDto[] = ["a1", "a2"].map((id) => ({
  reviewItemId: id,
  practiceId: `practice-${id}`,
  kind: "quiz",
  prompt: `Pergunta ${id}`,
  answer: "Resposta",
  sourceId: source.id,
  sourceTitle: source.title,
  excerpt: null,
}));

function makeNote(id: string): NoteDto {
  return {
    id,
    notebookId: "nb1",
    authorId: "u1",
    title: `Nota ${id}`,
    doc: {},
    materialOpenedAt: null,
    sourceId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function deferredNote() {
  let resolve: (note: NoteDto) => void = () => undefined;
  const promise = new Promise<NoteDto>((done) => (resolve = done));
  return { promise, resolve };
}

const cancelOpening = vi.fn();

function WatchCancel({ children }: { children: React.ReactNode }) {
  return (
    <ShellContext.Provider value={{ ...useShell(), cancelOpening }}>
      {children}
    </ShellContext.Provider>
  );
}

function NotesWithHandoff() {
  useNotesScreen();
  return (
    <ScreenMain>
      <ScreenHeading>Notas</ScreenHeading>
      <PromptHandoff prompt="Pergunta" />
    </ScreenMain>
  );
}

const pending = () => new Promise<never>(() => undefined);
const busy = () => screen.getByRole("main").querySelector('[aria-busy="true"]');

function SlowFade({ children }: { children?: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="always" transition={{ duration: 60 }}>
      <LazyMotion features={domAnimation}>{children}</LazyMotion>
    </MotionConfig>
  );
}

function show(
  href: string,
  page: React.ReactNode,
  Wrapper: React.ComponentType<{ children?: React.ReactNode }> = React.Fragment,
) {
  navigation.reset(href);
  render(
    <ThemeProvider>
      <ToastProvider>
        <Wrapper>
          <AppLayout>{page}</AppLayout>
        </Wrapper>
        <ToastViewport />
      </ToastProvider>
    </ThemeProvider>,
  );
}

async function open(...args: Parameters<typeof show>) {
  show(...args);
  await screen.findByRole("heading", { level: 1 });
  await act(async () => undefined);
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  motionPreference.reduced = false;
  heldLink.held = false;
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.mocked(fetchCurrentUser).mockResolvedValue(user);
  vi.mocked(fetchNotebooks).mockResolvedValue(notebooks);
  vi.mocked(fetchDueReviews).mockResolvedValue([]);
  vi.mocked(fetchAiSettings).mockRejectedValue(new Error("not mocked"));
  vi.mocked(fetchStudioOverview).mockResolvedValue({
    notebook: { id: "nb2", name: "Biologia Molecular" },
    sources: [],
  });
  vi.mocked(fetchStudioNotebooks).mockResolvedValue({ notebooks: [] });
});

describe("screens with the shared sidebar", () => {
  it.each([
    ["/estudio", <StudioNotebooksPage key="list" />, "Estúdio", /^Estúdio$/],
    ["/estudio/nb2", <StudioPage key="studio" />, "Material do caderno", /^Estúdio$/],
    ["/revisar", <ReviewPage key="review" />, "Revisão do dia", "Revisão do dia"],
    ["/configuracoes/ia", <AssistantPage key="ai" />, "Assistente de IA", "Assistente de IA"],
    ["/configuracoes/conta", <AccountPage key="account" />, "Conta", "Conta"],
  ])("shows one main, one heading and the current link on %s", async (href, page, title, link) => {
    await open(href, page);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(
      within(screen.getByRole("complementary", { name: "Cadernos" })).getByRole("link", {
        name: link,
      }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link", { name: /^Margem/ })).toHaveLength(1);
    expect(screen.queryByText("Voltar", { exact: true })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Mudar para tema/ })).toHaveLength(1);
  });

  it.each([
    ["/estudio", <StudioNotebooksPage key="studio-list" />, "Estúdio", "Estúdio"],
    ["/estudio/nb2", <StudioPage key="studio" />, "Estúdio / Biologia Molecular", "Estúdio"],
    ["/revisar", <ReviewPage key="review" />, "Revisão do dia", "Revisão do dia"],
    ["/configuracoes/ia", <AssistantPage key="ai" />, "Assistente de IA", "Assistente de IA"],
    ["/configuracoes/conta", <AccountPage key="account" />, "Conta", "Conta"],
  ])("names %s in the top bar and the window", async (href, page, topbar, windowName) => {
    await open(href, page);
    expect(screen.getByRole("banner")).toHaveTextContent(topbar);
    expect(document.title).toBe(`${windowName} — Margem`);
  });

  it.each([
    ["/estudio/nb2", <StudioPage key="studio" />],
    ["/revisar", <ReviewPage key="review" />],
    ["/configuracoes/ia", <AssistantPage key="ai" />],
  ])("still asks for a new sign-in when the session ended before %s opened", async (href, page) => {
    vi.mocked(fetchCurrentUser).mockResolvedValueOnce(user).mockResolvedValue(null);
    show(href, page);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/entrar"));
    expect(fetchNotebooks).toHaveBeenCalledOnce();
    expect(fetchStudioOverview).not.toHaveBeenCalled();
    expect(fetchDueReviews).not.toHaveBeenCalled();
    expect(fetchAiSettings).not.toHaveBeenCalled();
  });
});

describe("one main and one heading in every state", () => {
  interface State {
    name: string;
    href: string;
    page: React.ReactNode;
    title: string;
    prepare: () => void;
    shown: () => unknown;
  }

  const studio = { href: "/estudio/nb2", page: <StudioPage />, title: "Material do caderno" };
  const review = { href: "/revisar", page: <ReviewPage />, title: "Revisão do dia" };
  const assistant = {
    href: "/configuracoes/ia",
    page: <AssistantPage />,
    title: "Assistente de IA",
  };

  const states: State[] = [
    {
      ...studio,
      name: "Studio loading",
      prepare: () => vi.mocked(fetchStudioOverview).mockImplementation(pending),
      shown: () => expect(busy()).toBeInTheDocument(),
    },
    {
      ...studio,
      name: "Studio error",
      prepare: () => vi.mocked(fetchStudioOverview).mockRejectedValue(new Error("offline")),
      shown: () => screen.getByText(messages.studio.loadError),
    },
    {
      ...studio,
      name: "Studio not found",
      prepare: () => vi.mocked(fetchStudioOverview).mockRejectedValue(new ApiError("missing", 404)),
      shown: () => screen.getByRole("heading", { level: 2, name: messages.studio.notFoundTitle }),
    },
    {
      ...studio,
      name: "Studio empty",
      prepare: () => undefined,
      shown: () => screen.getByRole("heading", { level: 2, name: messages.studio.emptyTitle }),
    },
    {
      ...studio,
      name: "Studio ready",
      prepare: () =>
        vi.mocked(fetchStudioOverview).mockResolvedValue({
          notebook: { id: "nb2", name: "Biologia Molecular" },
          sources: [source],
        }),
      shown: () => {
        screen.getByText(messages.studio.overviewSubtitle(1));
        screen.getByText(source.title);
      },
    },
    {
      ...review,
      name: "Review loading",
      prepare: () => vi.mocked(fetchDueReviews).mockImplementation(pending),
      shown: () => expect(busy()).toBeInTheDocument(),
    },
    {
      ...review,
      name: "Review error",
      prepare: () => vi.mocked(fetchDueReviews).mockRejectedValue(new Error("offline")),
      shown: () => expect(screen.getAllByText(messages.review.loadError).length).toBeGreaterThan(0),
    },
    {
      ...review,
      name: "Review empty",
      prepare: () => undefined,
      shown: () => screen.getByRole("heading", { level: 2, name: messages.review.emptyTitle }),
    },
    {
      ...review,
      name: "Review ready",
      prepare: () => vi.mocked(fetchDueReviews).mockResolvedValue([card]),
      shown: () => screen.getByText(card.prompt),
    },
    {
      ...assistant,
      name: "Assistant loading",
      prepare: () => vi.mocked(fetchAiSettings).mockImplementation(pending),
      shown: () => expect(busy()).toBeInTheDocument(),
    },
    {
      ...assistant,
      name: "Assistant error",
      prepare: () => undefined,
      shown: () => expect(screen.getByRole("alert")).toHaveTextContent(messages.ai.loadError),
    },
    {
      ...assistant,
      name: "Assistant ready",
      prepare: () => vi.mocked(fetchAiSettings).mockResolvedValue(settings),
      shown: () => screen.getByRole("heading", { level: 2, name: messages.ai.featuresTitle }),
    },
  ];

  it.each(states)("$name", async ({ href, page, title, prepare, shown }) => {
    prepare();
    await open(href, page);
    await waitFor(() => void shown());
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toEqual([
      within(mains[0]!).getByRole("heading", { level: 1, name: title }),
    ]);
  });
});

describe("Studio", () => {
  it("keeps the sidebar link on the notebook list and its keyboard tabs", async () => {
    await open("/estudio/nb2", <StudioPage />);
    const sidebar = screen.getByRole("complementary", { name: "Cadernos" });
    const link = within(sidebar).getByRole("link", { name: "Estúdio" });
    expect(link).toHaveAttribute("href", "/estudio");
    expect(link).not.toHaveTextContent("Biologia Molecular");
    expect(
      within(screen.getByRole("banner")).getByRole("link", { name: "Estúdio" }),
    ).toHaveAttribute("href", "/estudio");
    const overview = screen.getByRole("tab", { name: "Visão geral" });
    overview.focus();
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(await screen.findByRole("tab", { name: "Ler e praticar" })).toHaveFocus();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("uses its notebook as soon as the notebooks load, before its own data", async () => {
    let finish: (list: NotebookDto[]) => void = () => undefined;
    vi.mocked(fetchNotebooks).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    vi.mocked(fetchStudioOverview).mockImplementation(pending);
    show("/estudio/nb2", <StudioPage />);
    await waitFor(() => expect(fetchNotebooks).toHaveBeenCalledOnce());
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]!.textContent).toBe(messages.appName);
    expect(
      screen.queryByRole("heading", { name: messages.studio.overviewTitle }),
    ).not.toBeInTheDocument();
    expect(fetchStudioOverview).not.toHaveBeenCalled();
    expect(screen.queryByRole("complementary", { hidden: true })).not.toBeInTheDocument();
    await act(async () => finish(notebooks));
    expect(screen.getByRole("banner")).toHaveTextContent("Estúdio / Biologia Molecular");
    expect(busy()).toBeInTheDocument();
  });

  it("follows the notebook in the address in the top bar", async () => {
    vi.mocked(fetchStudioOverview).mockImplementation(pending);
    show("/estudio/nb2", <StudioPage />);
    await waitFor(() =>
      expect(screen.getByRole("banner")).toHaveTextContent("Estúdio / Biologia Molecular"),
    );
    await act(async () => navigation.go("/estudio/nb1"));
    await waitFor(() =>
      expect(screen.getByRole("banner")).toHaveTextContent("Estúdio / System Design"),
    );
  });

  it("keeps the sidebar and offers the way back when the Studio notebook does not exist", async () => {
    vi.mocked(fetchStudioOverview).mockRejectedValue(new ApiError("missing", 404));
    await open("/estudio/missing", <StudioPage />);
    const back = await screen.findByRole("link", { name: "Voltar ao Estúdio" });
    expect(back).toHaveAttribute("href", "/estudio");
    expect(back).toHaveAttribute("data-scroll", "false");
    expect(screen.queryByRole("link", { name: "Voltar aos cadernos" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      within(screen.getByRole("complementary", { name: "Cadernos" })).getByRole("link", {
        name: "Estúdio",
      }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("offers only another try when the Studio fails to load", async () => {
    vi.mocked(fetchStudioOverview).mockRejectedValueOnce(new Error("offline"));
    await open("/estudio/nb2", <StudioPage />);
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(screen.queryByRole("link", { name: "Voltar aos cadernos" })).not.toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("Estúdio / Biologia Molecular");
    fireEvent.click(retry);
    expect(await screen.findByRole("tab", { name: "Visão geral" })).toBeInTheDocument();
  });

  it("shows only the names of its modes", async () => {
    show("/estudio/nb2", <StudioPage />);
    expect((await screen.findAllByRole("tab")).map((tab) => tab.textContent)).toEqual([
      "Visão geral",
      "Ler e praticar",
      "Sessão guiada",
    ]);
  });

  it("keeps one main, one heading and its focus in the guided session", async () => {
    vi.mocked(fetchStudioOverview).mockResolvedValue({
      notebook: { id: "nb2", name: "Biologia Molecular" },
      sources: [source],
    });
    vi.mocked(buildStudioSession).mockResolvedValue({ activities });
    await open("/estudio/nb2", <StudioPage />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Sessão guiada" }));
    await screen.findByText(messages.studio.session.chooseSources);
    const expectOne = () => {
      const mains = screen.getAllByRole("main");
      expect(mains).toHaveLength(1);
      expect(screen.getAllByRole("heading", { level: 1 })).toEqual([
        within(mains[0]!).getByRole("heading", { level: 1, name: "Material do caderno" }),
      ]);
    };
    expectOne();
    fireEvent.click(screen.getByRole("checkbox", { name: source.title }));
    await screen.findByRole("heading", { level: 3, name: "Pergunta a1" });
    expectOne();
    fireEvent.click(screen.getByRole("button", { name: messages.studio.session.skip }));
    expect(screen.getByRole("heading", { level: 3, name: "Pergunta a2" })).toHaveFocus();
    expectOne();
  });
});

describe("studio notebook list", () => {
  it("lists the notebooks in sidebar order with their numbers", async () => {
    vi.mocked(fetchStudioNotebooks).mockResolvedValue({
      notebooks: [
        { id: "nb2", sources: 2, practices: 7, reviewItems: 4, mastered: 3, mastery: 75 },
        { id: "nb1", sources: 0, practices: 0, reviewItems: 0, mastered: 0, mastery: null },
      ],
    });
    await open("/estudio", <StudioNotebooksPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Estúdio");
    expect(document.title).toBe("Estúdio — Margem");
    const main = within(screen.getByRole("main"));
    await main.findByText("75%");
    const cards = main.getAllByRole("link");
    expect(cards.map((card) => card.getAttribute("href"))).toEqual([
      "/estudio/nb1",
      "/estudio/nb2",
    ]);
    expect(cards[0]).toHaveAccessibleName(/System Design/);
    expect(cards[0]).toHaveTextContent("Ainda sem material");
    expect(cards[1]).toHaveAccessibleName(/Biologia Molecular/);
    expect(cards[1]).toHaveTextContent("75%");
    expect(cards[1]).toHaveTextContent("2 fontes · 7 práticas");
  });

  it("shows the error with a retry and keeps the notebook names", async () => {
    vi.mocked(fetchStudioNotebooks)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ notebooks: [] });
    await open("/estudio", <StudioNotebooksPage />);
    expect(await screen.findByText(messages.studio.listLoadError)).toBeInTheDocument();
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: /System Design/ })).toBeInTheDocument();
    expect(main.getByRole("link", { name: /Biologia Molecular/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: messages.studio.retry }));
    await waitFor(() => expect(fetchStudioNotebooks).toHaveBeenCalledTimes(2));
  });

  it("asks for a new sign-in when the summary returns 401", async () => {
    vi.mocked(fetchStudioNotebooks).mockRejectedValue(new ApiError("expired", 401));
    show("/estudio", <StudioNotebooksPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/entrar"));
  });

  it("invites to create a notebook when there is none", async () => {
    vi.mocked(fetchNotebooks).mockResolvedValue([]);
    await open("/estudio", <StudioNotebooksPage />);
    expect(await screen.findByText(messages.notebooks.emptyTitle)).toBeInTheDocument();
  });
});

describe("links inside screens", () => {
  it("counts the Review button as a new choice before it navigates", async () => {
    await open(
      "/revisar",
      <WatchCancel>
        <ReviewPage />
      </WatchCancel>,
    );
    fireEvent.click(screen.getByRole("button", { name: messages.review.backToNotebooks }));
    expect(cancelOpening).toHaveBeenCalledOnce();
    expect(router.push.mock.calls).toEqual([["/", { scroll: false }]]);
    expect(cancelOpening.mock.invocationCallOrder[0]!).toBeLessThan(
      router.push.mock.invocationCallOrder[0]!,
    );
  });

  it.each([
    [
      "Review",
      "/revisar",
      <ReviewPage key="review" />,
      () => screen.findByRole("link", { name: messages.review.seeInNote }),
    ],
    [
      "Studio",
      "/estudio/missing",
      <StudioPage key="studio" />,
      () => screen.findByRole("link", { name: messages.studio.backToStudio }),
    ],
    [
      "notebook card",
      "/estudio",
      <StudioNotebooksPage key="list" />,
      () => screen.findByRole("link", { name: /System Design/ }),
    ],
    [
      "Studio breadcrumb",
      "/estudio/nb2",
      <StudioPage key="crumb" />,
      () => within(screen.getByRole("banner")).findByRole("link", { name: "Estúdio" }),
    ],
  ])(
    "counts the %s link as a new choice, except in a new tab",
    async (_screen, href, page, find) => {
      vi.mocked(fetchDueReviews).mockResolvedValue([card]);
      if (href === "/estudio/missing") {
        vi.mocked(fetchStudioOverview).mockRejectedValue(new ApiError("missing", 404));
      }
      await open(href, <WatchCancel>{page}</WatchCancel>);
      const link = await find();
      fireEvent.click(link, { ctrlKey: true });
      fireEvent.click(link, { metaKey: true });
      expect(cancelOpening).not.toHaveBeenCalled();
      expect(navigation.href()).toBe(href);
      fireEvent.click(link);
      expect(cancelOpening).toHaveBeenCalledOnce();
    },
  );

  it("ignores a late note creation after the Review button, through the real shell", async () => {
    const created = deferredNote();
    vi.mocked(createNote).mockReturnValueOnce(created.promise);
    await open("/revisar", <ReviewPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nova nota em System Design" }));
    navigation.hold();
    fireEvent.click(screen.getByRole("button", { name: messages.review.backToNotebooks }));
    await act(async () => created.resolve(makeNote("n3")));
    expect(screen.getByRole("button", { name: "Nota n3" })).toBeInTheDocument();
    expect(router.push.mock.calls).toEqual([["/", { scroll: false }]]);
  });

  it("ignores a late note creation after the Review link, through the real shell", async () => {
    const created = deferredNote();
    vi.mocked(createNote).mockReturnValueOnce(created.promise);
    vi.mocked(fetchDueReviews).mockResolvedValue([card]);
    await open("/revisar", <ReviewPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nova nota em System Design" }));
    heldLink.held = true;
    fireEvent.click(screen.getByRole("link", { name: messages.review.seeInNote }));
    await act(async () => created.resolve(makeNote("n3")));
    expect(screen.getByRole("button", { name: "Nota n3" })).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("ignores a late note after an AI settings link on /, through the real shell", async () => {
    const opened = deferredNote();
    const { doc: _doc, ...summary } = makeNote("n1");
    vi.mocked(fetchNotebooks).mockResolvedValue([{ ...notebooks[0]!, notes: [summary] }]);
    vi.mocked(fetchNote).mockReturnValueOnce(opened.promise);
    await open("/", <NotesWithHandoff />);
    await waitFor(() => expect(fetchNote).toHaveBeenCalledOnce());
    const replaceState = vi.spyOn(window.history, "replaceState");
    heldLink.held = true;
    fireEvent.click(screen.getByRole("link", { name: messages.handoff.changeTarget }));
    await act(async () => opened.resolve(makeNote("n1")));
    expect(replaceState).not.toHaveBeenCalled();
    expect(navigation.href()).toBe("/");
  });
});

describe("Review", () => {
  it("makes the note link at least 44 px tall on mobile", async () => {
    vi.mocked(fetchDueReviews).mockResolvedValue([card]);
    await open("/revisar", <ReviewPage />);
    expect(screen.getByRole("link", { name: "Ver isso na minha nota" })).toHaveClass(
      "inline-flex min-h-11 items-center md:min-h-0 font-medium text-bic hover:underline",
      { exact: true },
    );
  });

  it("returns from an empty review to the notes", async () => {
    await open("/revisar", <ReviewPage />);
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos cadernos" }));
    expect(router.push.mock.calls).toEqual([["/", { scroll: false }]]);
    expect(navigation.href()).toBe("/");
  });

  it("opens the card's note without scrolling", async () => {
    vi.mocked(fetchDueReviews).mockResolvedValue([card]);
    await open("/revisar", <ReviewPage />);
    const link = screen.getByRole("link", { name: messages.review.seeInNote });
    expect(link).toHaveAttribute("href", "/#note=n%2F1");
    expect(link).toHaveAttribute("data-scroll", "false");
  });

  it("fades the card in slowly without reduced motion", async () => {
    vi.mocked(fetchDueReviews).mockResolvedValue([card]);
    await open("/revisar", <ReviewPage />, SlowFade);
    const section = screen.getByText(card.prompt).closest("section")!;
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(section).toBeInTheDocument();
    expect(section.style.opacity).not.toBe("");
    expect(Number(section.style.opacity)).toBeLessThan(1);
  });

  it("keeps the card while it fades out without reduced motion", async () => {
    vi.mocked(fetchDueReviews).mockResolvedValue([card]);
    await open("/revisar", <ReviewPage />, SlowFade);
    const section = screen.getByText(card.prompt).closest("section")!;
    await waitFor(() => expect(Number(section.style.opacity)).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: messages.review.showAnswer }));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(messages.review.easy) }));
    await waitFor(() => expect(submitReview).toHaveBeenCalledWith("r1", "easy"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(screen.getByText(card.prompt)).toBeInTheDocument();
    expect(screen.queryByText(messages.review.emptyTitle)).not.toBeInTheDocument();
  });

  it("changes cards at once with reduced motion", async () => {
    motionPreference.reduced = true;
    vi.mocked(fetchDueReviews).mockResolvedValue([card]);
    await open("/revisar", <ReviewPage />, SlowFade);
    await waitFor(() =>
      expect(screen.getByText(card.prompt).closest("section")).toHaveStyle({ opacity: "1" }),
    );
    fireEvent.click(screen.getByRole("button", { name: messages.review.showAnswer }));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(messages.review.easy) }));
    const empty = await screen.findByRole("heading", {
      level: 2,
      name: messages.review.emptyTitle,
    });
    expect(submitReview).toHaveBeenCalledWith("r1", "easy");
    expect(screen.queryByText(card.prompt)).not.toBeInTheDocument();
    await waitFor(() => expect(empty.closest("section")).toHaveStyle({ opacity: "1" }));
  });
});
