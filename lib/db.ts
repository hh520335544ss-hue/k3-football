import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<LocalDb> };

type LocalDb = { query: (text: string, params: unknown[]) => Promise<{ rows: unknown[] }> };

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query(text, params)).rows as T[];
}

// Render's free instance has 512 MB of memory, and embedded PGlite peaks near 1 GB while it boots.
// Node's built-in SQLite runs the same chat queries in a few MB, so hosts without DATABASE_URL use it.
async function startLocal(): Promise<LocalDb> {
  const require = createRequire(process.cwd() + "/package.json");
  const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
  const db = new DatabaseSync(published ? ":memory:" : ".chat.sqlite");
  db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set(
    (db.prepare("select name from schema_migrations").all() as { name: string }[]).map((row) => row.name),
  );
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files.filter((name) => !done.has(name))) {
    const migration = await readFile(`migrations/${file}`, "utf8");
    for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
      const addColumn = statement.match(/^alter\s+table\s+(\S+)\s+add\s+column\s+if\s+not\s+exists\s+(\S+)/i);
      if (addColumn) {
        const columns = db.prepare(`pragma table_info(${addColumn[1]})`).all() as { name: string }[];
        if (columns.some((column) => column.name.toLowerCase() === addColumn[2].toLowerCase())) continue;
        db.exec(statement.replace(/if\s+not\s+exists\s+/i, ""));
        continue;
      }
      db.exec(statement.replace(/\btimestamptz\b/gi, "text").replace(/\bdefault\s+now\(\)/gi, "default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))"));
    }
    db.prepare("insert into schema_migrations (name) values (?)").run(file);
  }
  return {
    query: async (text, params) => {
      // Postgres-style $1 placeholders -> SQLite ? placeholders, repeating values when reused.
      const ordered: unknown[] = [];
      const converted = text.replace(/\$(\d+)/g, (_m, n: string) => {
        ordered.push(params[Number(n) - 1]);
        return "?";
      });
      const stmt = db.prepare(converted);
      const rows = stmt.all(...(ordered as never[]));
      return { rows };
    },
  };
}
