import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";

const DELETED_WITH_USER = [
  "AiCredential",
  "AiSettings",
  "AiUsage",
  "Anchor",
  "AuthAccount",
  "Cloze",
  "Note",
  "Notebook",
  "PracticeItem",
  "Question",
  "ReviewItem",
  "ReviewLog",
  "Session",
  "Source",
  "SourceChunk",
];

const DELETED_EXPLICITLY = ["MagicLinkToken"];
const UNLINKED_AND_KEPT_UNTIL_RETENTION = ["AuditLog"];

const models = Prisma.dmmf.datamodel.models;

function relationsOf(modelName: string) {
  const model = models.find((candidate) => candidate.name === modelName);
  return (model?.fields ?? []).filter(
    (field) => field.kind === "object" && (field.relationFromFields?.length ?? 0) > 0,
  );
}

function cascadeClosure(): Set<string> {
  const deleted = new Set(["User"]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const model of models) {
      if (deleted.has(model.name)) continue;
      const cascades = relationsOf(model.name).some(
        (field) => deleted.has(field.type) && field.relationOnDelete === "Cascade",
      );
      if (cascades) {
        deleted.add(model.name);
        grew = true;
      }
    }
  }
  deleted.delete("User");
  return deleted;
}

describe("account deletion cascade", () => {
  it("removes every table that hangs off the user when the User row is deleted", () => {
    expect([...cascadeClosure()].sort()).toEqual(DELETED_WITH_USER);
  });

  it("classifies every model, so a new table cannot silently survive an account deletion", () => {
    const classified = new Set([
      "User",
      ...DELETED_WITH_USER,
      ...DELETED_EXPLICITLY,
      ...UNLINKED_AND_KEPT_UNTIL_RETENTION,
    ]);
    expect(models.map((model) => model.name).filter((name) => !classified.has(name))).toEqual([]);
  });

  it("keeps AuditLog rows only by nulling the user reference", () => {
    const userRelation = relationsOf("AuditLog").find((field) => field.type === "User");
    expect(userRelation?.relationOnDelete).toBe("SetNull");
    expect(userRelation?.isRequired).toBe(false);
  });

  it("only points at user data through relations that cascade or nullify", () => {
    const deleted = new Set(["User", ...DELETED_WITH_USER]);
    const dangling = models.flatMap((model) =>
      relationsOf(model.name)
        .filter(
          (field) =>
            deleted.has(field.type) &&
            field.relationOnDelete !== "Cascade" &&
            field.relationOnDelete !== "SetNull",
        )
        .map((field) => `${model.name}.${field.name}`),
    );
    expect(dangling).toEqual([]);
  });
});
