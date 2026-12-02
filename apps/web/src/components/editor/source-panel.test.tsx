import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { messages } from "../../messages/pt-br";
import { SourcePanel } from "./source-panel";

function pending() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve: () => act(async () => resolve()) };
}

function renderPanel(props: Partial<React.ComponentProps<typeof SourcePanel>> = {}) {
  return render(
    <SourcePanel
      notebookId="nb1"
      sourceId={null}
      source={null}
      materialOpened={false}
      noteId="n1"
      getNoteDoc={() => ({})}
      onOpenMaterial={async () => undefined}
      onCreateNoteWithMaterial={async () => undefined}
      onAttachPdfSource={async () => undefined}
      onAttachLinkSource={async () => undefined}
      {...props}
    />,
  );
}

describe("SourcePanel", () => {
  it("disables the other attach buttons while a PDF uploads", async () => {
    const upload = pending();
    const { container } = renderPanel({ onAttachPdfSource: () => upload.promise });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(["%PDF"], "a.pdf", { type: "application/pdf" });

    fireEvent.change(input, { target: { files: [file] } });

    expect(screen.getByRole("button", { name: messages.source.attachLinkButton })).toBeDisabled();
    expect(screen.getByRole("button", { name: messages.source.attachButton })).toBeDisabled();
    expect(screen.getByRole("button", { name: messages.source.uploadPdfButton })).toBeDisabled();

    await upload.resolve();

    expect(screen.getByRole("button", { name: messages.source.attachLinkButton })).toBeEnabled();
    expect(screen.getByRole("button", { name: messages.source.attachButton })).toBeEnabled();
  });

  it("disables the link form cancel while the link is attaching", async () => {
    const attach = pending();
    renderPanel({ onAttachLinkSource: () => attach.promise });
    fireEvent.click(screen.getByRole("button", { name: messages.source.attachLinkButton }));
    fireEvent.change(screen.getByLabelText(messages.source.linkLabel), {
      target: { value: "https://exemplo.com/a" },
    });

    fireEvent.submit(screen.getByLabelText(messages.source.linkLabel).closest("form")!);

    expect(screen.getByRole("button", { name: messages.source.cancel })).toBeDisabled();
    expect(screen.queryByRole("button", { name: messages.source.uploadPdfButton })).toBeNull();

    await attach.resolve();
  });

  it("disables the text form cancel while the material is attaching", async () => {
    const attach = pending();
    renderPanel({ onCreateNoteWithMaterial: () => attach.promise });
    fireEvent.click(screen.getByRole("button", { name: messages.source.attachButton }));
    fireEvent.change(screen.getByLabelText(messages.source.titleLabel), {
      target: { value: "Aula" },
    });
    fireEvent.change(screen.getByLabelText(messages.source.contentLabel), {
      target: { value: "Conteúdo da aula" },
    });

    fireEvent.submit(screen.getByLabelText(messages.source.titleLabel).closest("form")!);

    expect(screen.getByRole("button", { name: messages.source.cancel })).toBeDisabled();

    await attach.resolve();
  });
});
