import type { EditorLayout, NotebookDto, NoteDto, QuestionDto, SourceDto } from "@margem/shared";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionAnchorDraft } from "./editor/selection-toolbar";
import { createNoteScroll } from "../lib/note-scroll";
import { NoteWorkspace } from "./note-workspace";
import { ShellContext } from "./shell-context";

const noteScroll = createNoteScroll();

const editorProps: { current: Record<string, unknown> } = { current: {} };

vi.mock("./editor/note-editor", () => ({
  NoteEditor: (props: Record<string, unknown>) => {
    editorProps.current = props;
    return <div data-testid="editor" />;
  },
}));

vi.mock("./editor/editor-toolbar", () => ({ EditorToolbar: () => null }));

vi.mock("../lib/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../lib/api")>();
  return {
    ...original,
    fetchQuestions: vi.fn(),
    deleteQuestion: vi.fn(),
    fetchSource: vi.fn(),
    approveQuestion: vi.fn(),
    discardQuestion: vi.fn(),
    suggestQuestions: vi.fn(),
    createTextSource: vi.fn(),
    createLinkSource: vi.fn(),
    uploadFileSource: vi.fn(),
    deleteSource: vi.fn(),
  };
});

import {
  approveQuestion,
  createLinkSource,
  createTextSource,
  deleteQuestion,
  deleteSource,
  discardQuestion,
  fetchQuestions,
  fetchSource,
  suggestQuestions,
  uploadFileSource,
} from "../lib/api";
import { messages } from "../messages/pt-br";

function question(id: string, status: "approved" | "pending"): QuestionDto {
  return {
    id,
    noteId: "n1",
    anchorId: null,
    authorType: "self",
    authorId: "u1",
    text: `Pergunta ${id}`,
    answer: "Resposta",
    status,
    anchor: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const notebook: NotebookDto = {
  id: "nb1",
  name: "System Design",
  color: "bic",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const note: NoteDto = {
  id: "n1",
  notebookId: "nb1",
  authorId: "u1",
  title: "Banco de dados",
  doc: {},
  materialOpenedAt: null,
  sourceId: "s1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const source: SourceDto = {
  id: "s1",
  notebookId: "nb1",
  type: "text",
  title: "Livro",
  content: "Conteudo",
  status: "ready",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const baseLayout = { sidebarOpen: true, marginOpen: false, wide: false } as EditorLayout;

let topbarSlot: HTMLElement;
let toolbarSlot: HTMLElement;

beforeEach(() => {
  topbarSlot = document.body.appendChild(document.createElement("div"));
  toolbarSlot = document.body.appendChild(document.createElement("div"));
  Element.prototype.scrollIntoView = vi.fn();
  noteScroll.forget("n1");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.mocked(fetchQuestions).mockResolvedValue([
    question("q1", "approved"),
    question("q2", "approved"),
    question("q3", "pending"),
  ]);
  vi.mocked(fetchSource).mockResolvedValue(source);
});

afterEach(() => {
  topbarSlot.remove();
  toolbarSlot.remove();
  vi.clearAllMocks();
});

interface HostProps {
  onSaveNote?: React.ComponentProps<typeof NoteWorkspace>["onSaveNote"];
  onLayoutChange?: (patch: Partial<EditorLayout>) => void;
  creatingNotebook?: boolean;
  selectedNote?: NoteDto;
  onError?: (message: string) => void;
  screenPending?: boolean;
}

function Host({
  onSaveNote,
  onLayoutChange,
  creatingNotebook = false,
  selectedNote = note,
  onError = () => undefined,
  screenPending = false,
}: HostProps) {
  const [layout, setLayout] = React.useState(baseLayout);
  const shell = React.useContext(ShellContext);
  return (
    <ShellContext.Provider value={{ ...shell, screenPending }}>
      <div id="app-shell">
        <NoteWorkspace
          notebooks={[notebook]}
          selectedNotebook={notebook}
          selectedNote={selectedNote}
          loadingNote={false}
          creatingNotebook={creatingNotebook}
          onCancelCreateNotebook={() => undefined}
          onCreateNotebook={async () => undefined}
          onCreateNote={async () => undefined}
          creatingNoteIn={() => false}
          onError={onError}
          onSaveNote={onSaveNote ?? (async () => true)}
          layout={layout}
          onLayoutChange={(patch) => {
            onLayoutChange?.(patch);
            setLayout((prev) => ({ ...prev, ...patch }));
          }}
          topbarSlot={topbarSlot}
          toolbarSlot={toolbarSlot}
          noteScroll={noteScroll}
        />
      </div>
    </ShellContext.Provider>
  );
}

async function renderReady(props: HostProps = {}) {
  const view = render(<Host {...props} />);
  await screen.findByRole("button", { name: /margem, 3 perguntas/ });
  return view;
}

function renderBare(overrides: Partial<React.ComponentProps<typeof NoteWorkspace>>) {
  return render(
    <NoteWorkspace
      notebooks={[notebook]}
      selectedNotebook={notebook}
      selectedNote={null}
      loadingNote={false}
      creatingNotebook={false}
      onCancelCreateNotebook={() => undefined}
      onCreateNotebook={async () => undefined}
      onCreateNote={async () => undefined}
      creatingNoteIn={() => false}
      onError={() => undefined}
      onSaveNote={async () => true}
      layout={baseLayout}
      onLayoutChange={() => undefined}
      topbarSlot={topbarSlot}
      toolbarSlot={toolbarSlot}
      noteScroll={noteScroll}
      {...overrides}
    />,
  );
}

function markEditorReady() {
  act(() => {
    (editorProps.current.onReady as (api: unknown) => void)({
      editor: { on: () => undefined, off: () => undefined, isActive: () => false },
      getAnchorTop: () => null,
      applyCloze: () => false,
    });
  });
}

describe("NoteWorkspace", () => {
  it("has one heading with the current note title", async () => {
    await renderReady({});
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Banco de dados");
    fireEvent.change(screen.getByLabelText(messages.notes.titlePlaceholder), {
      target: { value: "Transações" },
    });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Transações");
    expect(screen.getByLabelText(messages.notes.titlePlaceholder)).toHaveValue("Transações");
    expect(screen.getByLabelText(messages.notes.titlePlaceholder)).not.toHaveAttribute("readonly");
  });

  it("reports a failed question deletion through onError and keeps the question", async () => {
    vi.mocked(deleteQuestion).mockRejectedValue(new Error("boom"));
    const onError = vi.fn();
    await renderReady({ onError });
    fireEvent.click(screen.getByRole("button", { name: /margem, 3 perguntas/ }));

    const trash = (
      await screen.findAllByRole("button", {
        name: messages.margin.deleteAriaLabel,
      })
    )[0]!;
    fireEvent.click(trash);

    await waitFor(() => expect(onError).toHaveBeenCalledWith(messages.margin.deleteError));
    expect(screen.getAllByRole("button", { name: messages.margin.deleteAriaLabel })).toHaveLength(
      2,
    );
  });

  it("uses the untitled note name as the heading while the title is empty", async () => {
    await renderReady({ selectedNote: { ...note, title: "" } });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      messages.notebooks.untitledNote,
    );
  });

  it("names the new notebook form for people who already have notebooks", () => {
    renderBare({ creatingNotebook: true });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      messages.notebooks.newNotebook,
    );
    expect(screen.queryByText(messages.notebooks.emptyTitle)).not.toBeInTheDocument();
  });

  it("keeps the first notebook title when there are no notebooks", () => {
    renderBare({ notebooks: [], selectedNotebook: null, creatingNotebook: true });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      messages.notebooks.emptyTitle,
    );
    expect(screen.queryByRole("button", { name: messages.notebooks.cancelButton })).toBeNull();
  });

  it("has one heading in an empty notebook", () => {
    renderBare({});
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(notebook.name);
  });

  it("has one plain heading, without focus, while the note loads", () => {
    renderBare({ loadingNote: true });
    const heading = screen.getByRole("heading", { level: 1 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading).toHaveTextContent(messages.notes.loading);
    expect(heading).toHaveClass("sr-only");
    expect(heading).not.toHaveAttribute("tabindex");
  });

  it("restores the saved position once, after the editor is ready", async () => {
    noteScroll.save("n1", 420);
    await renderReady({});
    expect(window.scrollTo).not.toHaveBeenCalledWith(0, 420);
    markEditorReady();
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 420));
    expect(
      vi.mocked(window.scrollTo).mock.calls.filter((call) => (call[1] as unknown) === 420),
    ).toHaveLength(1);
  });

  it("remembers where the person was when the note closes", async () => {
    const view = await renderReady({});
    markEditorReady();
    const original = Object.getOwnPropertyDescriptor(window, "scrollY");
    Object.defineProperty(window, "scrollY", { configurable: true, value: 310 });
    try {
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.unmount();
      expect(noteScroll.read("n1")).toBe(310);
    } finally {
      if (original) Object.defineProperty(window, "scrollY", original);
      else Reflect.deleteProperty(window, "scrollY");
    }
  });

  it("keeps the note's position while the new notebook form covers it", async () => {
    const view = await renderReady({});
    markEditorReady();
    const original = Object.getOwnPropertyDescriptor(window, "scrollY");
    try {
      Object.defineProperty(window, "scrollY", { configurable: true, value: 800 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.rerender(<Host creatingNotebook />);
      Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.unmount();
      expect(noteScroll.read("n1")).toBe(800);
    } finally {
      if (original) Object.defineProperty(window, "scrollY", original);
      else Reflect.deleteProperty(window, "scrollY");
    }
  });

  it("keeps the note's position while another screen is opening", async () => {
    const view = await renderReady({});
    markEditorReady();
    const original = Object.getOwnPropertyDescriptor(window, "scrollY");
    try {
      Object.defineProperty(window, "scrollY", { configurable: true, value: 800 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.rerender(<Host screenPending />);
      Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.unmount();
      expect(noteScroll.read("n1")).toBe(800);
    } finally {
      if (original) Object.defineProperty(window, "scrollY", original);
      else Reflect.deleteProperty(window, "scrollY");
    }
  });

  it("returns to the note's position when the other screen is cancelled", async () => {
    const view = await renderReady({});
    markEditorReady();
    const original = Object.getOwnPropertyDescriptor(window, "scrollY");
    try {
      Object.defineProperty(window, "scrollY", { configurable: true, value: 800 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.rerender(<Host screenPending />);
      Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      vi.mocked(window.scrollTo).mockClear();
      view.rerender(<Host />);
      await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 800));
    } finally {
      if (original) Object.defineProperty(window, "scrollY", original);
      else Reflect.deleteProperty(window, "scrollY");
    }
  });

  it("returns to the note's position after cancelling the new notebook form", async () => {
    const view = await renderReady({});
    markEditorReady();
    const original = Object.getOwnPropertyDescriptor(window, "scrollY");
    try {
      Object.defineProperty(window, "scrollY", { configurable: true, value: 800 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.rerender(<Host creatingNotebook />);
      Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      view.rerender(<Host />);
      markEditorReady();
      await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 800));
    } finally {
      if (original) Object.defineProperty(window, "scrollY", original);
      else Reflect.deleteProperty(window, "scrollY");
    }
  });

  it("only saves materialOpenedAt and changes the origin when the material is opened", async () => {
    const onSaveNote = vi.fn(async () => true);
    await renderReady({ onSaveNote });

    fireEvent.click(screen.getByRole("button", { name: "Material" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar material" }));
    fireEvent.click(screen.getByRole("button", { name: "Material" }));

    expect(onSaveNote).not.toHaveBeenCalled();
    expect(editorProps.current.currentOrigin).toBe("memory");

    fireEvent.click(screen.getByRole("button", { name: "Abrir o material" }));

    await waitFor(() =>
      expect(onSaveNote).toHaveBeenCalledWith(
        "n1",
        expect.objectContaining({ materialOpenedAt: expect.any(String) }),
      ),
    );
    await waitFor(() => expect(editorProps.current.currentOrigin).toBe("material"));
  });

  it("opens the margin and focuses the question field when a question is created", async () => {
    const onLayoutChange = vi.fn();
    await renderReady({ onLayoutChange });

    const draft: QuestionAnchorDraft = { blockId: "b1", quote: "trecho", prefix: "", suffix: "" };
    act(() => {
      (editorProps.current.onCreateQuestion as (draft: QuestionAnchorDraft) => void)(draft);
    });

    expect(onLayoutChange).toHaveBeenCalledWith({ marginOpen: true });
    await waitFor(() => expect(screen.getByLabelText("Pergunta")).toHaveFocus());
    expect(screen.getByLabelText("Pergunta").closest("form")).toHaveClass(
      "scroll-mt-[calc(var(--editor-header-height,0px)+1rem)]",
    );
  });

  it("keeps the margin closed in study mode and counts only approved questions", async () => {
    const onLayoutChange = vi.fn();
    await renderReady({ onLayoutChange });

    fireEvent.click(screen.getByRole("button", { name: "Estudar" }));

    expect(await screen.findByRole("button", { name: "Abrir margem, 2 perguntas" })).toBeVisible();
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it("keeps the material panel closed and unfocused after the new notebook form", async () => {
    const view = await renderReady();

    fireEvent.click(screen.getByRole("button", { name: "Material" }));
    expect(document.getElementById("material-panel")).not.toHaveAttribute("hidden");

    view.rerender(<Host creatingNotebook />);
    view.rerender(<Host creatingNotebook={false} />);
    await screen.findByRole("button", { name: /margem/ });

    const panel = document.getElementById("material-panel");
    expect(panel).toHaveAttribute("hidden");
    expect(panel?.contains(document.activeElement)).toBe(false);
    expect(screen.getByRole("button", { name: "Material" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("keeps the latest text after the new notebook form is cancelled", async () => {
    const view = await renderReady();
    const latest = { type: "doc", content: [{ type: "paragraph" }] };
    act(() => {
      (editorProps.current.onChangeDoc as (doc: Record<string, unknown>) => void)(latest);
    });

    view.rerender(<Host creatingNotebook />);
    expect(screen.queryByTestId("editor")).not.toBeInTheDocument();
    view.rerender(<Host creatingNotebook={false} />);

    expect(screen.getByTestId("editor")).toBeInTheDocument();
    expect(editorProps.current.initialDoc).toEqual(latest);
  });

  describe("material changes that finish after leaving the note", () => {
    const oldDoc = { type: "doc", content: [{ type: "paragraph", attrs: { blockId: "old" } }] };
    const newDoc = { type: "doc", content: [{ type: "paragraph", attrs: { blockId: "new" } }] };

    it.each<[string, string | null, (resolved: Promise<never>) => void, () => void, object]>([
      [
        "pasted text",
        null,
        (pending) => vi.mocked(createTextSource).mockReturnValue(pending),
        () => {
          fireEvent.click(screen.getByRole("button", { name: messages.source.attachButton }));
          fireEvent.change(screen.getByLabelText(messages.source.titleLabel), {
            target: { value: "Aula" },
          });
          fireEvent.change(screen.getByLabelText(messages.source.contentLabel), {
            target: { value: "Conteúdo da aula sobre transações e bancos de dados." },
          });
          fireEvent.click(
            screen.getByRole("button", { name: messages.source.createNoteWithMaterial }),
          );
        },
        { sourceId: "s2" },
      ],
      [
        "a link",
        null,
        (pending) => vi.mocked(createLinkSource).mockReturnValue(pending),
        () => {
          fireEvent.click(screen.getByRole("button", { name: messages.source.attachLinkButton }));
          fireEvent.change(screen.getByLabelText(messages.source.linkLabel), {
            target: { value: "https://exemplo.com/aula" },
          });
          fireEvent.click(screen.getByRole("button", { name: messages.source.createNoteWithLink }));
        },
        { sourceId: "s2" },
      ],
      [
        "a PDF",
        null,
        (pending) => vi.mocked(uploadFileSource).mockReturnValue(pending),
        () => {
          const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
          const pdf = new File(["%PDF-1.4"], "aula.pdf", { type: "application/pdf" });
          fireEvent.change(input, { target: { files: [pdf] } });
        },
        { sourceId: "s2" },
      ],
      [
        "a removal",
        "s1",
        (pending) => vi.mocked(deleteSource).mockReturnValue(pending),
        () => {
          fireEvent.click(screen.getByRole("button", { name: messages.source.removeSource }));
        },
        {},
      ],
    ])("keeps newer text when %s finishes", async (_name, sourceId, mockRequest, start, saved) => {
      let finish: (value: never) => void = () => undefined;
      mockRequest(new Promise<never>((resolve) => (finish = resolve)));
      const server: { title?: string; doc?: Record<string, unknown> } = { doc: oldDoc };
      const onSaveNote = vi.fn(async (_id: string, values: typeof server) => {
        Object.assign(server, values);
        return true;
      });
      const selectedNote = { ...note, sourceId, doc: oldDoc };
      const first = await renderReady({ onSaveNote, selectedNote });
      fireEvent.click(screen.getByRole("button", { name: "Material" }));
      start();
      await act(async () => undefined);
      first.unmount();

      const second = await renderReady({ onSaveNote, selectedNote });
      act(() => {
        (editorProps.current.onChangeDoc as (doc: Record<string, unknown>) => void)(newDoc);
      });
      second.unmount();
      await waitFor(() => expect(server.doc).toEqual(newDoc));

      await act(async () => finish({ ...source, id: "s2" } as never));
      expect(onSaveNote).toHaveBeenLastCalledWith("n1", saved);
      expect(server.doc).toEqual(newDoc);
    });
  });

  it("retries a failed save when leaving the note after adding material", async () => {
    const latest = { type: "doc", content: [{ type: "paragraph" }] };
    const onSaveNote = vi.fn(async () => true).mockResolvedValueOnce(false);
    vi.mocked(uploadFileSource).mockResolvedValue({ ...source, id: "s2" });
    const view = await renderReady({ onSaveNote, selectedNote: { ...note, sourceId: null } });
    act(() => {
      (editorProps.current.onChangeDoc as (doc: Record<string, unknown>) => void)(latest);
    });
    fireEvent.click(screen.getByRole("button", { name: "Material" }));
    const pdf = new File(["%PDF-1.4"], "aula.pdf", { type: "application/pdf" });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [pdf] },
    });
    await waitFor(() => expect(onSaveNote).toHaveBeenCalledTimes(2));
    expect(onSaveNote).toHaveBeenNthCalledWith(1, "n1", { title: note.title, doc: latest });
    expect(onSaveNote).toHaveBeenNthCalledWith(2, "n1", { sourceId: "s2" });

    view.unmount();
    expect(onSaveNote).toHaveBeenCalledTimes(3);
    expect(onSaveNote).toHaveBeenLastCalledWith("n1", { title: note.title, doc: latest });
  });

  it("does not retry an old save that fails after a newer one succeeds", async () => {
    const oldDoc = { type: "doc", content: [{ type: "paragraph", attrs: { blockId: "old" } }] };
    const newDoc = { type: "doc", content: [{ type: "paragraph", attrs: { blockId: "new" } }] };
    let finishOld: (saved: boolean) => void = () => undefined;
    const onSaveNote = vi
      .fn(async () => true)
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => (finishOld = resolve)));
    const view = await renderReady({ onSaveNote });
    const change = (doc: Record<string, unknown>) =>
      act(() => {
        (editorProps.current.onChangeDoc as (doc: Record<string, unknown>) => void)(doc);
      });

    change(oldDoc);
    fireEvent.click(screen.getByRole("button", { name: "Estudar" }));
    expect(onSaveNote).toHaveBeenCalledWith("n1", { title: note.title, doc: oldDoc });

    change(newDoc);
    const title = screen.getByLabelText("Título da nota");
    fireEvent.change(title, { target: { value: "Bancos" } });
    fireEvent.blur(title);
    expect(onSaveNote).toHaveBeenLastCalledWith("n1", { title: "Bancos", doc: newDoc });

    await act(async () => finishOld(false));
    view.unmount();
    expect(onSaveNote).toHaveBeenCalledTimes(2);
  });

  it("keeps a pending question and shows the error when approving fails", async () => {
    let fail: (error: Error) => void = () => undefined;
    vi.mocked(approveQuestion).mockImplementation(
      () => new Promise((_resolve, reject) => (fail = reject)),
    );
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
    const approve = screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" });

    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(approveQuestion).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Descartar pergunta: Pergunta q3" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Fechar margem/ }));
    await act(async () => fail(new Error("offline")));
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));

    expect(screen.getByText("Não foi possível concluir agora. Tente de novo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" })).toBeEnabled();
  });

  it("approves and discards pending questions and clears the notice when the mode changes", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([
      question("q1", "approved"),
      question("q2", "pending"),
      question("q3", "pending"),
    ]);
    vi.mocked(approveQuestion).mockResolvedValue(question("q3", "approved"));
    vi.mocked(discardQuestion).mockResolvedValue(undefined as never);
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));

    fireEvent.click(screen.getByRole("button", { name: "Descartar pergunta: Pergunta q2" }));
    await waitFor(() => expect(screen.queryByText("Pergunta q2")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" }));
    expect(await screen.findByText("Pergunta aprovada")).toBeInTheDocument();
    expect(screen.queryByText(/Sugestões a partir do que você escreveu/)).toBeNull();
    expect(screen.getByText("Pergunta q3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar pergunta: Pergunta q3" })).toBeNull();
    expect(discardQuestion).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Estudar" }));
    await waitFor(() => expect(screen.queryByText("Pergunta aprovada")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Escrever" }));
    expect(await screen.findByText(/Sugestões a partir do que você escreveu/)).toBeInTheDocument();
    expect(screen.queryByText("Pergunta aprovada")).toBeNull();
  });

  it("shows one review message at a time", async () => {
    vi.mocked(suggestQuestions).mockRejectedValue(new Error("offline"));
    vi.mocked(approveQuestion).mockResolvedValue(question("q3", "approved"));
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));

    fireEvent.click(screen.getByRole("button", { name: "Sugerir de novo" }));
    const suggestError = await screen.findByText(/^Não foi possível pedir sugestões agora/);

    fireEvent.click(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" }));
    expect(await screen.findByText("Pergunta aprovada")).toBeInTheDocument();
    expect(suggestError).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sugerir lacunas e perguntas" }));
    expect(await screen.findByText(/^Não foi possível pedir sugestões agora/)).toBeInTheDocument();
    expect(screen.queryByText("Pergunta aprovada")).toBeNull();
  });

  describe.each([
    ["an error", /^Não foi possível pedir sugestões agora/, true],
    ["nothing found", /^A IA não achou o que sugerir/, false],
  ])("when a suggestion that ends with %s overlaps a review", (_case, suggestionText, fails) => {
    it("blocks approving while the suggestion runs and shows only the suggestion message", async () => {
      let finishSuggestion: () => void = () => undefined;
      vi.mocked(suggestQuestions).mockImplementation(
        () =>
          new Promise((resolve, reject) => {
            finishSuggestion = () =>
              fails ? reject(new Error("offline")) : resolve({ clozes: [], questions: [] });
          }),
      );
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
      fireEvent.click(screen.getByRole("button", { name: "Sugerir de novo" }));

      const approve = screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" });
      expect(approve).toBeDisabled();
      fireEvent.click(approve);
      expect(approveQuestion).not.toHaveBeenCalled();

      await act(async () => finishSuggestion());

      expect(screen.getByText(suggestionText)).toBeInTheDocument();
      expect(screen.queryByText("Pergunta aprovada")).toBeNull();
      if (fails) {
        expect(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" })).toBeEnabled();
      }
    });

    it("blocks suggesting while a review runs and shows only the review message", async () => {
      let finishReview: () => void = () => undefined;
      vi.mocked(approveQuestion).mockImplementation(
        () =>
          new Promise((resolve) => {
            finishReview = () => resolve(question("q3", "approved"));
          }),
      );
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
      fireEvent.click(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" }));

      const suggest = screen.getByRole("button", { name: "Sugerir de novo" });
      expect(suggest).toBeDisabled();
      fireEvent.click(suggest);
      expect(suggestQuestions).not.toHaveBeenCalled();

      await act(async () => finishReview());

      expect(screen.getByText("Pergunta aprovada")).toBeInTheDocument();
      expect(screen.queryByText(suggestionText)).toBeNull();
    });
  });

  it("keeps the suggestion lock across a mode switch until the request settles", async () => {
    let finishSuggestion: (value: { clozes: never[]; questions: QuestionDto[] }) => void = () =>
      undefined;
    vi.mocked(suggestQuestions).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSuggestion = resolve;
        }),
    );
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sugerir de novo" }));
    fireEvent.click(screen.getByRole("button", { name: "Estudar" }));
    await waitFor(() => expect(screen.queryByText("IA, revise")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Escrever" }));

    const approve = await screen.findByRole("button", { name: "Aprovar pergunta: Pergunta q3" });
    expect(approve).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descartar pergunta: Pergunta q3" })).toBeDisabled();
    const suggest = screen.getByRole("button", { name: messages.aiReview.suggesting });
    expect(suggest).toBeDisabled();
    expect(suggest).toHaveAttribute("aria-busy", "true");
    fireEvent.click(suggest);
    expect(suggestQuestions).toHaveBeenCalledTimes(1);

    await act(async () => finishSuggestion({ clozes: [], questions: [question("q9", "pending")] }));

    expect(screen.queryByText("Pergunta q3")).toBeNull();
    expect(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q9" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Descartar pergunta: Pergunta q9" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sugerir de novo" })).toBeEnabled();
  });

  it("does not bring an old review notice back after the new notebook form", async () => {
    vi.mocked(approveQuestion).mockResolvedValue(question("q3", "approved"));
    const view = await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" }));
    expect(await screen.findByText("Pergunta aprovada")).toBeInTheDocument();

    view.rerender(<Host creatingNotebook />);
    view.rerender(<Host creatingNotebook={false} />);

    expect(screen.getByText("Pergunta q3")).toBeInTheDocument();
    expect(screen.queryByText("Pergunta aprovada")).toBeNull();
  });

  it("keeps the result but not the notice of a review that ends in the new notebook form", async () => {
    let finish: (value: QuestionDto) => void = () => undefined;
    vi.mocked(approveQuestion).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const view = await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar pergunta: Pergunta q3" }));

    view.rerender(<Host creatingNotebook />);
    await act(async () => finish(question("q3", "approved")));
    view.rerender(<Host creatingNotebook={false} />);

    expect(screen.getByText("Pergunta q3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar pergunta: Pergunta q3" })).toBeNull();
    expect(screen.queryByText("Pergunta aprovada")).toBeNull();
  });

  it("updates the total without opening the margin when a late suggestion arrives", async () => {
    let resolve: (value: Awaited<ReturnType<typeof suggestQuestions>>) => void = () => undefined;
    vi.mocked(suggestQuestions).mockImplementation(() => new Promise((done) => (resolve = done)));
    const onLayoutChange = vi.fn();
    await renderReady({ onLayoutChange });
    fireEvent.click(screen.getByRole("button", { name: /Abrir margem/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sugerir de novo" }));
    fireEvent.click(screen.getByRole("button", { name: /Fechar margem/ }));
    onLayoutChange.mockClear();

    await act(async () =>
      resolve({ clozes: [], questions: [question("q4", "pending"), question("q5", "pending")] }),
    );

    expect(screen.getByRole("button", { name: "Abrir margem, 4 perguntas" })).toBeVisible();
    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(document.getElementById("note-margin")).toHaveAttribute("hidden");
    expect(screen.getByText("Pergunta q5")).toBeInTheDocument();
  });
});

describe("writing the first note", () => {
  it("shows the button as busy while a note is being created in that notebook", () => {
    renderBare({ creatingNoteIn: (id) => id === notebook.id });
    const button = screen.getByRole("button", { name: messages.notebooks.writeFirstNote });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("keeps the button available when no note is being created", () => {
    renderBare({});
    const button = screen.getByRole("button", { name: messages.notebooks.writeFirstNote });
    expect(button).toBeEnabled();
  });
});
