import type { NoteOrigin } from "@margem/shared";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { ReplaceAroundStep, ReplaceStep, type Step } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";

interface BlockValues {
  blockId: string | null;
  origin: NoteOrigin | null;
}

interface Block {
  pos: number;
  node: ProseMirrorNode;
}

type BlockChanges = Map<number, BlockValues | null>;

function findRetypedBlock(step: Step, before: ProseMirrorNode): Block | null {
  if (!(step instanceof ReplaceAroundStep)) return null;
  const { from, to, gapFrom, gapTo, insert, slice } = step;
  const keepsContent = gapFrom === from + 1 && gapTo === to - 1 && insert === 1;
  const replacesOneNode = slice.size === 2 && !slice.openStart && !slice.openEnd;
  const node = before.nodeAt(from);
  return keepsContent && replacesOneNode && node?.nodeSize === to - from
    ? { pos: from, node }
    : null;
}

function findJoinedBlocks(step: Step, before: ProseMirrorNode): [Block, Block][] {
  if (!(step instanceof ReplaceStep) || step.slice.size > 0) return [];
  const $from = before.resolve(step.from);
  const $to = before.resolve(step.to);
  const levels = $from.depth - $from.sharedDepth(step.to);
  if (levels === 0 || $to.depth !== $from.depth || step.to - step.from !== levels * 2) return [];

  return Array.from({ length: levels }, (_, index) => {
    const depth = $from.depth - index;
    return [
      { pos: $from.before(depth), node: $from.node(depth) },
      { pos: $to.before(depth), node: $to.node(depth) },
    ];
  });
}

function findSplitBlocks(step: Step, before: ProseMirrorNode, after: ProseMirrorNode) {
  if (!(step instanceof ReplaceStep)) return null;

  const $from = before.resolve(step.from);
  if (!$from.parent.isTextblock || !$from.sameParent(before.resolve(step.to))) return null;

  const $first = after.resolve(step.from);
  const $second = after.resolve(step.getMap().map(step.to));
  if ($first.sameParent($second)) return null;
  if ($first.parent.attrs.blockId !== $second.parent.attrs.blockId) return null;

  const first = $first.before();
  const second = $second.before();
  if ($second.parent.content.size === 0) return { first, second, created: second };
  return { first, second, created: $first.parent.content.size === 0 ? first : null };
}

function readValues({ pos, node }: Block, changes: BlockChanges): BlockValues | null {
  const changed = changes.get(pos);
  if (changed !== undefined) return changed;
  return { blockId: node.attrs.blockId ?? null, origin: node.attrs.origin ?? null };
}

function readTextOrigins(parent: Block, changes: BlockChanges): (NoteOrigin | null)[] {
  const origins: (NoteOrigin | null)[] = [];
  parent.node.descendants((node, offset) => {
    if (!("origin" in node.attrs) || !node.textContent) return;
    origins.push(readValues({ pos: parent.pos + 1 + offset, node }, changes)?.origin ?? null);
  });
  return origins;
}

function findNewWrappers(step: Step, after: ProseMirrorNode): Block[] {
  if (!(step instanceof ReplaceAroundStep)) return [];
  const $content = after.resolve(step.from + step.insert);
  if ($content.parent.inlineContent) return [];

  const wrappers: Block[] = [];
  for (let depth = $content.depth; depth > 0 && $content.before(depth) >= step.from; depth--) {
    const node = $content.node(depth);
    const isNew = "origin" in node.attrs && !node.attrs.blockId && !node.attrs.origin;
    if (isNew) wrappers.push({ pos: $content.before(depth), node });
  }
  return wrappers;
}

function wrapperValues(wrapper: Block, changes: BlockChanges): BlockValues {
  const origins = readTextOrigins(wrapper, changes);
  if (origins.includes("memory")) return { blockId: null, origin: "memory" };
  const allMaterial = origins.length > 0 && !origins.includes(null);
  return { blockId: null, origin: allMaterial ? "material" : null };
}

function joinValues(first: Block, second: Block, changes: BlockChanges): BlockValues | null {
  const kept = readValues(first, changes);
  const removed = readValues(second, changes);
  if (!kept && !removed) return null;

  const hasMemoryContent =
    (second.node.content.size > 0 && removed?.origin === "memory") ||
    [first, second].some((block) => readTextOrigins(block, changes).includes("memory"));
  return {
    blockId: kept?.blockId ?? removed?.blockId ?? null,
    origin: hasMemoryContent ? "memory" : (kept?.origin ?? removed?.origin ?? null),
  };
}

function findMovedMemoryText(
  step: Step,
  before: ProseMirrorNode,
  after: ProseMirrorNode,
  previous: BlockChanges,
): Block[] {
  const isAround = step instanceof ReplaceAroundStep;
  if (!isAround && !(step instanceof ReplaceStep)) return [];

  const $kept = before.resolve(isAround ? step.gapFrom : step.to);
  if (!$kept.parent.isTextblock || $kept.parentOffset === $kept.parent.content.size) return [];
  if (readValues({ pos: $kept.before(), node: $kept.parent }, previous)?.origin !== "memory") {
    return [];
  }

  const $moved = after.resolve(isAround ? step.from + step.insert : step.getMap().map(step.to));
  if (!$moved.parent.isTextblock) return [];
  return Array.from({ length: $moved.depth }, (_, index) => {
    const depth = $moved.depth - index;
    return { pos: $moved.before(depth), node: $moved.node(depth) };
  });
}

export function findBlockChanges(transactions: readonly Transaction[]): BlockChanges {
  let changes: BlockChanges = new Map();

  for (const transaction of transactions) {
    const isCommand =
      !isHistoryTransaction(transaction) && !transaction.getMeta("appendedTransaction");

    transaction.steps.forEach((step, index) => {
      const before = transaction.docs[index]!;
      const after = transaction.docs[index + 1] ?? transaction.doc;
      const previous = changes;
      const retyped = findRetypedBlock(step, before);

      changes = new Map();
      for (const [pos, kept] of previous) {
        const mapped = step.getMap().mapResult(pos);
        if (pos === retyped?.pos || !mapped.deletedAfter) changes.set(mapped.pos, kept);
      }
      if (!isCommand) return;

      if (retyped) {
        changes.set(retyped.pos, readValues(retyped, previous));
      } else {
        for (const wrapper of findNewWrappers(step, after)) {
          changes.set(wrapper.pos, wrapperValues(wrapper, changes));
        }
      }

      for (const [first, second] of findJoinedBlocks(step, before)) {
        changes.set(first.pos, joinValues(first, second, previous));
      }

      const split = findSplitBlocks(step, before, after);
      if (split) {
        const kept = changes.get(split.first);
        if (kept) changes.set(split.second, kept);
        if (split.created !== null) changes.set(split.created, null);
      }

      const [moved, ...ancestors] = findMovedMemoryText(step, before, after, previous);
      if (!moved) return;
      const values = readValues(moved, changes);
      if (values?.origin !== "memory") {
        changes.set(moved.pos, { blockId: values?.blockId ?? null, origin: "memory" });
      }
      for (const ancestor of ancestors) {
        const current = readValues(ancestor, changes);
        const isNew = "origin" in ancestor.node.attrs && !current?.blockId && !current?.origin;
        if (isNew) changes.set(ancestor.pos, { blockId: null, origin: "memory" });
      }
    });
  }

  return changes;
}

export function setBlockValue(
  tr: Transaction,
  pos: number,
  name: keyof BlockValues,
  value: string | null,
): void {
  const attrs = tr.doc.nodeAt(pos)?.attrs;
  if (!value || !attrs || !(name in attrs) || attrs[name] === value) return;
  tr.setNodeAttribute(pos, name, value);
}

export function refreshCaretAtBlockStart(view: EditorView, previousState: EditorState): void {
  const { doc, selection } = view.state;
  if (doc.eq(previousState.doc) || !selection.empty || selection.$from.parentOffset > 0) return;
  if (view.composing || !view.hasFocus()) return;

  const caret = view.dom.ownerDocument.getSelection();
  if (!caret?.isCollapsed || !view.dom.contains(caret.anchorNode)) return;
  caret.collapse(caret.anchorNode, caret.anchorOffset);
}
