import { textBlockSeparator } from "@margem/shared";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export interface QuoteRange {
  from: number;
  to: number;
}

export function findQuoteRange(
  doc: ProseMirrorNode,
  blockId: string,
  quote: string,
): QuoteRange | null {
  const target = quote.trim();
  if (!target) return null;

  let range: QuoteRange | null = null;
  doc.descendants((block, offset) => {
    if (range) return false;
    if (block.attrs.blockId !== blockId) return true;

    let text = "";
    let previousText = "";
    const positions: number[] = [];
    let startsTextBlock = false;
    block.descendants((child, pos) => {
      if (child.isTextblock) startsTextBlock = true;
      if (!child.isText || !child.text) return;

      const start = offset + 1 + pos;
      if (startsTextBlock && textBlockSeparator(previousText, child.text)) {
        text += " ";
        positions.push(start);
      }
      startsTextBlock = false;

      for (let i = 0; i < child.text.length; i++) positions.push(start + i);
      text += child.text;
      previousText = child.text;
    });

    const index = text.indexOf(target);
    if (index < 0) return true;
    range = { from: positions[index]!, to: positions[index + target.length - 1]! + 1 };
    return false;
  });
  return range;
}
