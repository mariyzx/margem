import type { SearchHitDto } from "@margem/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchNotebook } from "../lib/api";
import { messages } from "../messages/pt-br";
import { NotebookSearch } from "./notebook-search";

vi.mock("../lib/api", () => ({ searchNotebook: vi.fn() }));

interface Deferred {
  resolve: (hits: SearchHitDto[]) => void;
  reject: (error: Error) => void;
}

const pending: Deferred[] = [];

function hit(id: string, title: string): SearchHitDto {
  return {
    kind: "note",
    id,
    title,
    snippet: "",
    sourceId: null,
    noteId: id,
    page: null,
    score: 1,
  };
}

function type(value: string) {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
}

async function settle(ms = 300) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function answer(index: number, hits: SearchHitDto[]) {
  await act(async () => {
    pending[index]!.resolve(hits);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  pending.length = 0;
  vi.mocked(searchNotebook).mockImplementation(
    () =>
      new Promise<SearchHitDto[]>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("NotebookSearch", () => {
  it("shows the results of a search", async () => {
    render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("redes");
    await settle();
    expect(searchNotebook).toHaveBeenCalledWith("nb", "redes");
    expect(screen.getByText(messages.search.searching)).toBeInTheDocument();
    await answer(0, [hit("n1", "Camadas")]);
    expect(screen.getByText("Camadas")).toBeInTheDocument();
  });

  it("keeps the newest results when an older response arrives late", async () => {
    render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("a");
    await settle();
    type("ab");
    await settle();
    expect(searchNotebook).toHaveBeenCalledTimes(2);

    await answer(1, [hit("n2", "Novo")]);
    await answer(0, [hit("n1", "Velho")]);
    expect(screen.getByText("Novo")).toBeInTheDocument();
    expect(screen.queryByText("Velho")).not.toBeInTheDocument();
  });

  it("keeps showing the search in progress when an older response arrives first", async () => {
    render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("a");
    await settle();
    type("ab");
    await settle();

    await answer(0, [hit("n1", "Velho")]);
    expect(screen.getByText(messages.search.searching)).toBeInTheDocument();
    expect(screen.queryByText("Velho")).not.toBeInTheDocument();

    await answer(1, [hit("n2", "Novo")]);
    expect(screen.getByText("Novo")).toBeInTheDocument();
  });

  it("ignores an older failure after a newer search started", async () => {
    render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("a");
    await settle();
    type("ab");
    await settle();

    await act(async () => {
      pending[0]!.reject(new Error("falhou"));
    });
    expect(screen.queryByText(messages.search.error)).not.toBeInTheDocument();
    expect(screen.getByText(messages.search.searching)).toBeInTheDocument();
  });

  it("ignores a response from another notebook", async () => {
    const view = render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("redes");
    await settle();

    view.rerender(<NotebookSearch notebookId="other" onSelectNote={() => undefined} />);
    type("redes");
    await settle();
    expect(searchNotebook).toHaveBeenLastCalledWith("other", "redes");

    await answer(0, [hit("n1", "Do outro caderno")]);
    expect(screen.queryByText("Do outro caderno")).not.toBeInTheDocument();
    expect(screen.getByText(messages.search.searching)).toBeInTheDocument();
  });

  it("ignores a response that arrives after the search was cleared", async () => {
    render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("redes");
    await settle();

    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    await answer(0, [hit("n1", "Velho")]);

    type("r");
    expect(screen.queryByText("Velho")).not.toBeInTheDocument();
    expect(screen.getByText(messages.search.empty)).toBeInTheDocument();
  });

  it("ignores a response that arrives after unmounting", async () => {
    const view = render(<NotebookSearch notebookId="nb" onSelectNote={() => undefined} />);
    type("redes");
    await settle();
    view.unmount();
    await answer(0, [hit("n1", "Velho")]);
    expect(searchNotebook).toHaveBeenCalledTimes(1);
  });

  it("selects a result and clears the search", async () => {
    const onSelectNote = vi.fn();
    render(<NotebookSearch notebookId="nb" onSelectNote={onSelectNote} />);
    type("redes");
    await settle();
    await answer(0, [hit("n1", "Camadas")]);
    fireEvent.click(screen.getByRole("button", { name: /Camadas/ }));
    expect(onSelectNote).toHaveBeenCalledWith("n1");
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });
});
