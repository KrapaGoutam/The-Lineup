import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The local Supabase database container for `docker exec` helpers.
 *
 * Resolution order: `LOCAL_DB_CONTAINER`, then `supabase_db_<project_id>` from this
 * repository's `supabase/config.toml` (the name the CLI gives it). Tests used to hard-code
 * `supabase_db_restaurant-roster`, which breaks on any stack started under another
 * project id or on remapped ports.
 */
export function localDbContainer(): string {
  const explicit = process.env.LOCAL_DB_CONTAINER?.trim();
  if (explicit) return explicit;
  const config = readFileSync(
    path.resolve(process.cwd(), "supabase/config.toml"),
    "utf8",
  );
  const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(config)?.[1];
  if (!projectId)
    throw new Error("Cannot resolve the local DB container: no project_id.");
  return `supabase_db_${projectId}`;
}
