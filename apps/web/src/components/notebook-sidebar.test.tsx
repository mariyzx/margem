import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { LazyMotion, domAnimation } from "motion/react";
import * as React from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { noteHref } from "../lib/note-address";
import { messages } from "../messages/pt-br";
import { MaterialPanel } from "./editor/material-panel";
import { NotebookSidebar, SIDEBAR_ID } from "./notebook-sidebar";
import { ThemeProvider } from "./theme-toggle";

interface LinkStubProps extends Omit<React.ComponentProps<"a">, "href"> {
  href: string;
  scroll?: boolean;
  onNavigate?: (event: { preventDefault: () => void }) => void;
}

const navigations = vi.hoisted(() => [] as { href: string; prevented: boolean }[]);
const currentPath = vi.hoisted(() => ({ value: "/estudio/nb" }));
const linkStatus = vi.hoisted(() => ({ pending: false }));

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath.value,
}));

vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: linkStatus.pending }),
  default: ({ href, scroll, onNavigate, onClick, ...rest }: LinkStubProps) => (
    <a
      {...rest}
      href={href}
      data-scroll={String(scroll)}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
        const navigation = { href, prevented: false };
        navigations.push(navigation);
        onNavigate?.({
          preventDefault: () => {
            navigation.prevented = true;
          },
        });
      }}
    />
  ),
}));

type SidebarProps = React.ComponentProps<typeof NotebookSidebar>;

const props: SidebarProps = {
  user: { id: "user", email: "pessoa@margem.local" } as SidebarProps["user"],
  notebooks: [
    {
      id: "nb",
      name: "System Design",
      color: "bic",
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
      notes: [],
      noteCount: 2,
    },
  ],
  screen: "notes",
  selectedNotebookId: "nb",
  selectedNoteId: null,
  lastNoteId: null,
  desktopOpen: true,
  collapseRef: React.createRef<HTMLButtonElement>(),
  closeMobileRef: React.createRef<HTMLButtonElement>(),
  onNavigate: vi.fn(),
  onCollapse: vi.fn(),
  onSelectNotebook: vi.fn(),
  onSelectNote: vi.fn(),
  onStartNewNotebook: vi.fn(),
  onCreateNote: vi.fn(),
  onLoadMoreNotes: vi.fn(async () => undefined),
  onDeleteNote: vi.fn(async () => undefined),
  onLogout: vi.fn(),
  onLogoutAll: vi.fn(),
  creatingNoteIn: () => false,
  deletingNote: () => false,
  loggingOut: false,
};

const notes = ["n1", "n2"].map((id) => ({
  id,
  notebookId: "nb",
  title: `Nota ${id}`,
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
}));
const withNotes = {
  ...props,
  notebooks: [{ ...props.notebooks[0]!, notes }],
} as SidebarProps;

let desktop = true;
let listeners = new Set<() => void>();

beforeEach(() => {
  desktop = true;
  listeners = new Set();
  navigations.length = 0;
  currentPath.value = "/estudio/nb";
  linkStatus.pending = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width") && desktop,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
});

describe("NotebookSidebar", () => {
  it("keeps the theme button with the account, away from the close button", () => {
    render(
      <ThemeProvider>
        <NotebookSidebar {...props} />
      </ThemeProvider>,
    );
    const account = screen.getByText("pessoa@margem.local").parentElement!;
    const theme = { name: messages.theme.switchToDark };
    expect(within(account).getByRole("button", theme)).toBeInTheDocument();
    const brand = screen.getByRole("button", { name: "Fechar barra lateral" }).parentElement!;
    expect(within(brand).queryByRole("button", theme)).not.toBeInTheDocument();
  });

  it("lets long notebook names shrink instead of the buttons beside them", () => {
    render(<NotebookSidebar {...props} />);
    expect(screen.getByRole("button", { name: /^System Design/ })).toHaveClass("min-w-0");
    expect(screen.getByRole("button", { name: "Nova nota em System Design" })).toHaveClass(
      "shrink-0",
    );
    expect(screen.getByRole("button", { name: /: System Design$/ })).toHaveClass("shrink-0");
  });

  it("is inert while closed and animates only after the person toggles it", () => {
    const view = render(<NotebookSidebar {...props} />);
    const aside = screen.getByRole("complementary", { hidden: true });
    expect(aside).not.toHaveAttribute("inert");
    expect(aside).not.toHaveClass("md:starting:w-0");
    view.rerender(<NotebookSidebar {...props} desktopOpen={false} />);
    expect(aside).toHaveAttribute("inert");
    expect(aside).toHaveClass("md:hidden", "md:w-0");
    view.rerender(<NotebookSidebar {...props} desktopOpen />);
    expect(aside).not.toHaveAttribute("inert");
    expect(aside).toHaveClass("md:starting:w-0");
  });

  it("makes a notebook list inert as soon as it starts to close", () => {
    render(
      <LazyMotion features={domAnimation}>
        <NotebookSidebar {...props} />
      </LazyMotion>,
    );
    const list = document.getElementById("notebook-notes-nb")!;
    expect(list.closest("[inert]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /: System Design$/ }));
    expect(list).toBeInTheDocument();
    expect(list.closest("[inert]")).not.toBeNull();
  });

  it("uses the mobile menu state, not the desktop one, on small screens", () => {
    desktop = false;
    const view = render(<NotebookSidebar {...props} desktopOpen mobileOpen={false} />);
    const aside = screen.getByRole("complementary", { hidden: true });
    expect(aside).toHaveAttribute("inert");
    view.rerender(<NotebookSidebar {...props} desktopOpen={false} mobileOpen />);
    expect(aside).not.toHaveAttribute("inert");
  });

  it("offers collapse, search and the total note count", () => {
    const onCollapse = vi.fn();
    render(<NotebookSidebar {...props} onCollapse={onCollapse} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar barra lateral" }));
    expect(onCollapse).toHaveBeenCalledOnce();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    expect(screen.getByText("2 notas")).toHaveClass("sr-only");
  });

  it("links the close button to the sidebar and reports it as expanded", () => {
    render(<NotebookSidebar {...props} />);
    const button = screen.getByRole("button", { name: "Fechar barra lateral" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", SIDEBAR_ID);
    expect(screen.getByRole("complementary")).toHaveAttribute("id", SIDEBAR_ID);
  });

  it("transitions position and visibility so the mobile slide-out finishes before hiding", () => {
    const view = render(<NotebookSidebar {...props} mobileOpen={false} />);
    const aside = screen.getByRole("complementary", { hidden: true });
    expect(aside).toHaveClass("transition-[translate,visibility]", "duration-slow");
    expect(aside).not.toHaveClass("transition-transform");
    view.rerender(<NotebookSidebar {...props} mobileOpen />);
    expect(aside).toHaveClass("transition-[translate]", "duration-slow");
    expect(aside).not.toHaveClass("transition-[translate,visibility]");
    expect(aside).not.toHaveClass("invisible");
  });

  it("scrolls the whole column only on short screens, without shrinking the list", () => {
    render(<NotebookSidebar {...props} />);
    const nav = screen.getByRole("navigation", { name: "Cadernos" });
    expect(nav).toHaveClass(
      "flex-1",
      "overflow-y-auto",
      "[@media(max-height:600px)]:flex-none",
      "[@media(max-height:600px)]:overflow-y-visible",
    );
    const column = nav.parentElement!;
    expect(column).toHaveClass("[@media(max-height:600px)]:overflow-y-auto");
    expect(column).not.toHaveClass("overflow-y-auto");
    expect(column).toContainElement(screen.getByRole("button", { name: "Sair" }));
    expect(column).toContainElement(
      screen.getByRole("button", { name: "Sair de todos os aparelhos" }),
    );
  });

  it("keeps the search text when the sidebar closes", () => {
    const view = render(<NotebookSidebar {...props} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ACID" } });
    view.rerender(<NotebookSidebar {...props} desktopOpen={false} />);
    expect(screen.getByRole("searchbox")).toHaveValue("ACID");
    expect(screen.getByRole("complementary")).toHaveClass("md:hidden");
  });

  it("hides the search without a selected notebook and the count when unknown", () => {
    const { noteCount: _noteCount, ...unknownCount } = props.notebooks[0]!;
    render(<NotebookSidebar {...props} selectedNotebookId={null} notebooks={[unknownCount]} />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+ notas?/)).not.toBeInTheDocument();
  });

  it("removes a closed mobile sidebar from focus and shows it when opened", () => {
    const view = render(<NotebookSidebar {...props} mobileOpen={false} />);
    expect(screen.getByRole("complementary", { hidden: true })).toHaveClass("invisible");
    view.rerender(<NotebookSidebar {...props} mobileOpen />);
    expect(screen.getByRole("complementary")).not.toHaveClass("invisible");
  });
});

describe("navigation", () => {
  const currentAmongLinksAndNotes = () => [
    ...document.querySelectorAll("a[aria-current], #notebook-notes-nb [aria-current]"),
  ];

  it.each([
    ["review", "Revisão do dia"],
    ["studio", "Estúdio do caderno"],
    ["assistant", "Assistente de IA"],
  ] as const)("marks only the %s screen", (screenName, label) => {
    render(<NotebookSidebar {...withNotes} screen={screenName} lastNoteId="n1" />);
    const link = screen.getByRole("link", { name: new RegExp(label) });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link).toHaveClass("bg-selected");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Nota n1.*Você estava aqui/ })).toBeInTheDocument();
  });

  it("shows the notebook in a single Studio link", () => {
    render(<NotebookSidebar {...withNotes} screen="studio" />);
    const links = screen.getAllByRole("link", { name: /Estúdio/ });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("System Design");
    expect(links[0]).toHaveAttribute("href", "/estudio/nb");
  });

  it("marks the open note, without saying the person was there", () => {
    render(<NotebookSidebar {...withNotes} selectedNoteId="n1" lastNoteId="n1" />);
    const note = screen.getByRole("button", { name: "Nota n1" });
    expect(note).toHaveAttribute("aria-current", "page");
    expect(currentAmongLinksAndNotes()).toEqual([note]);
    expect(screen.queryByText("Você estava aqui")).not.toBeInTheDocument();
  });

  it.each([
    ["review", "Revisão do dia"],
    ["studio", "Estúdio do caderno"],
    ["assistant", "Assistente de IA"],
  ] as const)(
    "moves the mark from the note to the %s screen while the note is still closing",
    (screenName, label) => {
      render(
        <NotebookSidebar {...withNotes} screen={screenName} selectedNoteId="n1" lastNoteId="n1" />,
      );
      expect(currentAmongLinksAndNotes()).toEqual([
        screen.getByRole("link", { name: new RegExp(label) }),
      ]);
      const note = screen.getByRole("button", { name: /^Nota n1.*Você estava aqui/ });
      expect(note).not.toHaveAttribute("aria-current");
    },
  );

  it("does not mark the Studio link while the Studio of a missing notebook is open", () => {
    currentPath.value = "/estudio/missing";
    render(<NotebookSidebar {...withNotes} screen="studio" selectedNoteId={null} />);
    const link = screen.getByRole("link", { name: /Estúdio/ });
    expect(link).toHaveAttribute("href", "/estudio/nb");
    expect(link).not.toHaveAttribute("aria-current");
    expect(link).not.toHaveClass("bg-selected");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(0);
  });

  it("compares the encoded path the Studio link uses", () => {
    currentPath.value = "/estudio/a%20b%2Fc";
    const notebook = { ...withNotes.notebooks[0]!, id: "a b/c" };
    render(
      <NotebookSidebar
        {...withNotes}
        screen="studio"
        notebooks={[notebook]}
        selectedNotebookId={notebook.id}
      />,
    );
    const link = screen.getByRole("link", { name: /Estúdio/ });
    expect(link).toHaveAttribute("href", "/estudio/a%20b%2Fc");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("always prevents the logo navigation before asking for the last note", () => {
    const preventedWhenCalled: (boolean | undefined)[] = [];
    const onNavigate = vi.fn(() => {
      preventedWhenCalled.push(navigations.at(-1)?.prevented);
    });
    const view = render(<NotebookSidebar {...withNotes} lastNoteId="n1" onNavigate={onNavigate} />);
    const logo = screen.getByRole("link", { name: "Margem, abrir a última nota" });
    expect(logo).toHaveAttribute("href", noteHref("n1"));
    expect(logo).toHaveAttribute("data-scroll", "false");
    fireEvent.click(logo);

    view.rerender(
      <NotebookSidebar {...withNotes} screen="review" lastNoteId={null} onNavigate={onNavigate} />,
    );
    expect(logo).toHaveAttribute("href", "/");
    fireEvent.click(logo);

    expect(onNavigate.mock.calls).toEqual([["notes"], ["notes"]]);
    expect(preventedWhenCalled).toEqual([true, true]);
  });

  it("shows a spinner and aria-busy on the screen link while its navigation is pending", () => {
    linkStatus.pending = true;
    render(<NotebookSidebar {...withNotes} screen="notes" />);
    const link = within(screen.getByRole("complementary", { name: "Cadernos" })).getByRole("link", {
      name: /^Revisão do dia$/,
    });
    expect(link.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(link.querySelector("svg[class*='animate-spin']")).not.toBeNull();
  });

  it.each([
    ["review", "Revisão do dia", "/revisar"],
    ["studio", "Estúdio do caderno", "/estudio/nb"],
    ["assistant", "Assistente de IA", "/configuracoes/ia"],
  ] as const)("lets the %s link navigate", (screenName, label, href) => {
    const onNavigate = vi.fn();
    render(<NotebookSidebar {...withNotes} onNavigate={onNavigate} />);
    const link = screen.getByRole("link", { name: new RegExp(label) });
    expect(link).toHaveAttribute("data-scroll", "false");
    fireEvent.click(link);
    expect(onNavigate.mock.calls).toEqual([[screenName]]);
    expect(navigations).toEqual([{ href, prevented: false }]);
  });

  it("keeps links at least 44 px tall on mobile", () => {
    render(<NotebookSidebar {...withNotes} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(4);
    for (const link of links) expect(link).toHaveClass("min-h-11");
  });

  it("cuts long names instead of shrinking the buttons and icons", () => {
    const longName = "Sistemas Distribuídos e Bancos de Dados ".repeat(4).trim();
    render(
      <NotebookSidebar
        {...withNotes}
        screen="studio"
        lastNoteId="n1"
        notebooks={[
          {
            ...withNotes.notebooks[0]!,
            name: longName,
            notes: withNotes.notebooks[0]!.notes!.map((note) => ({ ...note, title: longName })),
          },
        ]}
      />,
    );
    const studio = screen.getByRole("link", { name: /Estúdio/ });
    const detail = within(studio).getByText(longName);
    expect(detail).toHaveClass("truncate");
    expect(detail).toHaveAttribute("title", longName);
    expect(detail.parentElement).toHaveClass("min-w-0");
    expect(studio.querySelector("svg")).toHaveClass("shrink-0");

    const item = screen.getByText("Você estava aqui").closest("button")!;
    const title = within(item).getByText(longName);
    expect(title).toHaveClass("truncate");
    expect(title.parentElement).toHaveClass("min-w-0");
    expect(item.querySelector("svg")).toHaveClass("shrink-0");

    expect(screen.getByRole("button", { name: `Nova nota em ${longName}` })).toHaveClass(
      "shrink-0",
    );
    expect(
      screen.getByRole("button", { name: `Esconder notas do caderno: ${longName}` }),
    ).toHaveClass("shrink-0");
  });
});

describe("mobile menu", () => {
  const onCloseMobile = vi.fn();
  const closeMobileRef = React.createRef<HTMLButtonElement>();

  function Menu({ open, panel = false }: { open: boolean; panel?: boolean }) {
    return (
      <>
        <button type="button">Fora</button>
        <NotebookSidebar
          {...withNotes}
          mobileOpen={open}
          onCloseMobile={onCloseMobile}
          closeMobileRef={closeMobileRef}
        />
        {panel ? (
          <MaterialPanel open={false} onClose={() => undefined}>
            Material
          </MaterialPanel>
        ) : null}
      </>
    );
  }

  const nextTimer = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  function resize(wide: boolean) {
    desktop = wide;
    act(() => listeners.forEach((listener) => listener()));
  }

  function expectFocusKeptInside() {
    const aside = screen.getByRole("complementary", { name: "Cadernos" });
    const close = screen.getByRole("button", { name: "Fechar menu" });
    const first = aside.querySelector<HTMLElement>("a[href], button")!;
    const last = screen.getByRole("button", { name: "Sair de todos os aparelhos" });
    expect(close).toHaveFocus();
    act(() => screen.getByRole("button", { name: "Fora" }).focus());
    expect(close).toHaveFocus();
    act(() => last.focus());
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  }

  beforeEach(() => {
    desktop = false;
    onCloseMobile.mockClear();
  });

  it("gives access to its close button", () => {
    render(<Menu open />);
    expect(closeMobileRef.current).toBe(screen.getByRole("button", { name: "Fechar menu" }));
  });

  it.each([
    ["alone", false],
    ["with a closed material panel mounted after it", true],
  ])("keeps focus inside only while open, %s", async (_label, panel) => {
    const view = render(<Menu open={false} />);
    view.rerender(<Menu open={false} panel={panel} />);
    view.rerender(<Menu open panel={panel} />);
    const aside = screen.getByRole("complementary", { name: "Cadernos" });
    const outside = screen.getByRole("button", { name: "Fora" });
    const close = screen.getByRole("button", { name: "Fechar menu" });
    const first = aside.querySelector<HTMLElement>("a[href], button")!;
    const last = screen.getByRole("button", { name: "Sair de todos os aparelhos" });

    close.focus();
    outside.focus();
    expect(close).toHaveFocus();

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    view.rerender(<Menu open={false} panel={panel} />);
    outside.focus();
    expect(outside).toHaveFocus();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    view.rerender(<Menu open panel={panel} />);
    expect(screen.getByRole("complementary", { name: "Cadernos" })).toBe(aside);
    last.focus();
    outside.focus();
    expect(last).toHaveFocus();
  });

  it("focuses its close button without scrolling each time it opens", async () => {
    const view = render(<Menu open={false} panel />);
    const outside = screen.getByRole("button", { name: "Fora" });
    const close = closeMobileRef.current!;
    const focus = vi.spyOn(close, "focus");
    for (let round = 1; round <= 2; round++) {
      outside.focus();
      view.rerender(<Menu open panel />);
      expect(close).toHaveFocus();
      expect(focus.mock.calls).toEqual(Array(round).fill([{ preventScroll: true }]));
      view.rerender(<Menu open={false} panel />);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  });

  it("starts at the top each time it opens, without moving the list", async () => {
    const view = render(<Menu open />);
    const list = screen.getByRole("navigation", { name: "Cadernos" });
    const column = list.parentElement!;
    const close = closeMobileRef.current!;
    const scrollTopOnFocus: number[] = [];
    close.addEventListener("focus", () => scrollTopOnFocus.push(column.scrollTop));
    for (let round = 1; round <= 2; round++) {
      column.scrollTop = 300;
      list.scrollTop = 40;
      view.rerender(<Menu open panel />);
      expect(column.scrollTop).toBe(300);
      view.rerender(<Menu open={false} panel />);
      act(() => screen.getByRole("button", { name: "Fora" }).focus());
      await nextTimer();
      view.rerender(<Menu open panel />);
      expect(close).toHaveFocus();
      expect(column.scrollTop).toBe(0);
      expect(list.scrollTop).toBe(40);
      expect(scrollTopOnFocus).toEqual(Array(round).fill(0));
    }
  });

  it("keeps the scroll when the screen changes on desktop", () => {
    desktop = true;
    const view = render(<NotebookSidebar {...withNotes} />);
    const list = screen.getByRole("navigation", { name: "Cadernos" });
    const column = list.parentElement!;
    column.scrollTop = 300;
    list.scrollTop = 40;
    view.rerender(<NotebookSidebar {...withNotes} screen="review" mobileOpen />);
    expect(column.scrollTop).toBe(300);
    expect(list.scrollTop).toBe(40);
  });

  it("shows the control at each end of the Tab loop, but not for the delete confirmation", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element, options) {
      scrolled(this, options);
    };
    onTestFinished(() => {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });
    render(<Menu open />);
    const first = screen.getByRole("link", { name: "Margem, abrir a última nota" });
    const last = screen.getByRole("button", { name: "Sair de todos os aparelhos" });
    const options = { block: "nearest", behavior: "instant" };
    expect(scrolled).not.toHaveBeenCalled();
    act(() => last.focus());
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    expect(scrolled.mock.calls).toEqual([
      [first, options],
      [last, options],
    ]);

    scrolled.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Excluir nota: Nota n1" }));
    const cancel = screen.getByRole("button", { name: "Cancelar" });
    const confirm = screen.getByRole("button", { name: "Excluir" });
    act(() => confirm.focus());
    expect(fireEvent.keyDown(confirm, { key: "Tab" })).toBe(false);
    expect(cancel).toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("keeps focus inside when the material panel mounts while it is open", async () => {
    const view = render(<Menu open={false} />);
    view.rerender(<Menu open />);
    view.rerender(<Menu open panel />);
    expectFocusKeptInside();

    view.rerender(<Menu open={false} panel />);
    const outside = screen.getByRole("button", { name: "Fora" });
    act(() => outside.focus());
    expect(outside).toHaveFocus();
    await nextTimer();

    view.rerender(<Menu open panel />);
    expectFocusKeptInside();
  });

  it.each([
    ["while the window is wide", true],
    ["after the window is narrow again", false],
  ])(
    "keeps focus inside again when the delete confirmation closes %s",
    async (_label, closeWhileWide) => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
      const view = render(<Menu open={false} panel />);
      view.rerender(<Menu open panel />);
      const aside = screen.getByRole("complementary", { name: "Cadernos" });
      const search = screen.getByRole("searchbox");
      fireEvent.change(search, { target: { value: "ACID" } });
      fireEvent.click(screen.getByRole("button", { name: "Excluir nota: Nota n1" }));
      expect(screen.getByText("Excluir esta nota?")).toBeInTheDocument();

      resize(true);
      view.rerender(<Menu open={false} panel />);
      await nextTimer();
      if (!closeWhileWide) resize(false);
      expect(screen.getByText("Excluir esta nota?")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      await nextTimer();
      expect(screen.queryByText("Excluir esta nota?")).not.toBeInTheDocument();
      if (closeWhileWide) resize(false);

      act(() => screen.getByRole("button", { name: "Fora" }).focus());
      view.rerender(<Menu open panel />);
      expectFocusKeptInside();
      expect(screen.getByRole("complementary", { name: "Cadernos" })).toBe(aside);
      expect(screen.getByRole("searchbox")).toBe(search);
      expect(search).toHaveValue("ACID");
      expect(screen.getByRole("button", { name: "Nota n1" })).toBeInTheDocument();
    },
  );

  it("does not move focus on desktop", () => {
    desktop = true;
    const view = render(<Menu open={false} panel />);
    const outside = screen.getByRole("button", { name: "Fora" });
    outside.focus();
    view.rerender(<Menu open panel />);
    expect(outside).toHaveFocus();
  });

  it("does not keep focus inside on desktop", () => {
    desktop = true;
    render(<Menu open />);
    const last = screen.getByRole("button", { name: "Sair de todos os aparelhos" });
    last.focus();
    expect(fireEvent.keyDown(last, { key: "Tab" })).toBe(true);
    expect(last).toHaveFocus();
    screen.getByRole("button", { name: "Fora" }).focus();
    expect(screen.getByRole("button", { name: "Fora" })).toHaveFocus();
    fireEvent.keyDown(last, { key: "Escape" });
    expect(onCloseMobile).not.toHaveBeenCalled();
  });

  it("closes once with Escape", () => {
    const view = render(<Menu open />);
    const search = screen.getByRole("searchbox");
    expect(fireEvent.keyDown(search, { key: "Escape" })).toBe(false);
    expect(onCloseMobile).toHaveBeenCalledOnce();
    view.rerender(<Menu open={false} />);
    fireEvent.keyDown(search, { key: "Escape" });
    expect(onCloseMobile).toHaveBeenCalledOnce();
  });

  it("stays open when something inside already handled Escape", () => {
    render(<Menu open />);
    const search = screen.getByRole("searchbox");
    const handle = vi.fn((event: KeyboardEvent) => event.preventDefault());
    search.addEventListener("keydown", handle);
    fireEvent.keyDown(search, { key: "Escape" });
    expect(handle).toHaveBeenCalledOnce();
    expect(onCloseMobile).not.toHaveBeenCalled();
  });
});

describe("busy actions", () => {
  it("shows the plus, not a spinner, when no note is being created", () => {
    render(<NotebookSidebar {...withNotes} />);
    const plus = screen.getByRole("button", { name: "Nova nota em System Design" });
    expect(plus.querySelector(".lucide-plus")).toBeInTheDocument();
    expect(plus.querySelector("[class*='animate-spin']")).not.toBeInTheDocument();
  });

  it("disables the plus of the notebook where a note is being created", () => {
    render(<NotebookSidebar {...withNotes} creatingNoteIn={(id) => id === "nb"} />);
    const plus = screen.getByRole("button", { name: "Nova nota em System Design" });
    expect(plus).toHaveAttribute("aria-disabled", "true");
    expect(plus).toHaveAttribute("aria-busy", "true");
    fireEvent.click(plus);
    expect(props.onCreateNote).not.toHaveBeenCalled();
    expect(plus.querySelector(".lucide-loader-circle, .lucide-loader-2")).toBeInTheDocument();
    expect(plus.querySelector(".lucide-plus")).not.toBeInTheDocument();
  });

  it("marks the trash of the note being deleted as busy without losing focus", () => {
    render(<NotebookSidebar {...withNotes} deletingNote={(id) => id === "n1"} />);
    const busy = screen.getByRole("button", { name: "Excluir nota: Nota n1" });
    const idle = screen.getByRole("button", { name: "Excluir nota: Nota n2" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy).toBeEnabled();
    expect(idle).not.toHaveAttribute("aria-disabled");
    busy.focus();
    expect(busy).toHaveFocus();
    fireEvent.click(busy);
    expect(screen.queryByText(messages.notebooks.deleteNoteTitle)).not.toBeInTheDocument();
    expect(props.onDeleteNote).not.toHaveBeenCalled();
    fireEvent.click(idle);
    expect(screen.getByText(messages.notebooks.deleteNoteTitle)).toBeInTheDocument();
  });

  it("disables both logout buttons while logging out", () => {
    render(<NotebookSidebar {...props} loggingOut />);
    expect(screen.getByRole("button", { name: "Sair" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sair de todos os aparelhos" })).toBeDisabled();
  });
});
