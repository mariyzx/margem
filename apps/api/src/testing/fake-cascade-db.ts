import { Prisma } from "@prisma/client";

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const models = Prisma.dmmf.datamodel.models;

function delegateName(model: string): string {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (expected !== null && typeof expected === "object" && "in" in expected) {
      return (expected as { in: unknown[] }).in.includes(row[key]);
    }
    return row[key] === expected;
  });
}

function pick(row: Row, select?: Record<string, boolean>): Row {
  if (!select) return { ...row };
  return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
}

export class FakeCascadeDb {
  readonly tables = new Map<string, Row[]>(models.map((model) => [model.name, []]));

  insert(model: string, row: Row): Row {
    this.rows(model).push(row);
    return row;
  }

  rows(model: string): Row[] {
    const rows = this.tables.get(model);
    if (!rows) throw new Error(`Unknown model ${model}`);
    return rows;
  }

  remove(model: string, where: Where): number {
    const rows = this.rows(model);
    const removed = rows.filter((row) => matches(row, where));
    this.tables.set(
      model,
      rows.filter((row) => !removed.includes(row)),
    );
    for (const row of removed) this.applyOnDelete(model, row);
    return removed.length;
  }

  private applyOnDelete(model: string, removed: Row): void {
    for (const child of models) {
      for (const field of child.fields) {
        if (field.kind !== "object" || field.type !== model) continue;
        const [fk] = field.relationFromFields ?? [];
        const [pk] = field.relationToFields ?? [];
        if (!fk || !pk) continue;
        const where = { [fk]: removed[pk] };
        if (field.relationOnDelete === "Cascade") {
          this.remove(child.name, where);
        } else if (field.relationOnDelete === "SetNull") {
          for (const row of this.rows(child.name)) if (matches(row, where)) row[fk] = null;
        } else if (this.rows(child.name).some((row) => matches(row, where))) {
          throw new Error(`Foreign key violation: ${child.name}.${fk}`);
        }
      }
    }
  }

  client(): Record<string, unknown> {
    const client: Record<string, unknown> = {};
    for (const model of models) {
      client[delegateName(model.name)] = {
        findUnique: async ({
          where,
          select,
        }: {
          where: Where;
          select?: Record<string, boolean>;
        }) => {
          const row = this.rows(model.name).find((candidate) => matches(candidate, where));
          return row ? pick(row, select) : null;
        },
        findMany: async ({ where, select }: { where?: Where; select?: Record<string, boolean> }) =>
          this.rows(model.name)
            .filter((row) => matches(row, where))
            .map((row) => pick(row, select)),
        create: async ({ data }: { data: Row }) =>
          this.insert(model.name, { id: `${delegateName(model.name)}-${Math.random()}`, ...data }),
        delete: async ({ where }: { where: Where }) => {
          if (this.remove(model.name, where) === 0) throw new Error("Record to delete not found");
          return {};
        },
        deleteMany: async ({ where }: { where?: Where }) => ({
          count: this.remove(model.name, where ?? {}),
        }),
      };
    }
    client.$queryRaw = async () => [];
    client.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => {
      const snapshot = new Map(
        [...this.tables].map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]),
      );
      try {
        return await fn(client);
      } catch (error) {
        for (const [name, rows] of snapshot) this.tables.set(name, rows);
        throw error;
      }
    };
    return client;
  }
}
