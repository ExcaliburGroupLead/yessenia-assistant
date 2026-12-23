// This profile has no migrator. Only compare the layout of the 0017 fixture.
// Its migration journal's contents do not authorize or trigger any SQL.
import { createHash } from "node:crypto";
import mysql, { type RowDataPacket } from "mysql2/promise";
import manifest from "../../dashboard/schema.json";

const expected: Record<string, string> = {
  ...manifest.steps[17],
  ...manifest.steps[18],
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function matches(name: string, ddl: string) {
  if (hash(ddl) === expected[name]) return true;
  if (name !== "appointments" && name !== "business_settings") return false;
  // Only these two tables differ in definition order. Compare every column,
  // key (including component order), table header and option exactly once.
  const fields = new Map(Object.entries(manifest.legacyFields[name]));
  const lines = ddl.split("\n");
  if (fields.get("table") !== hash(lines[0] + lines.at(-1))) return false;
  fields.delete("table");
  for (const line of lines.slice(1, -1)) {
    const definition = line.trim().replace(/,$/, "");
    const key =
      definition.match(/^(?:(?:UNIQUE )?KEY )?`(\w+)`/)?.[1] ??
      (definition.startsWith("PRIMARY KEY") ? "PRIMARY" : null);
    if (!key || fields.get(key) !== hash(definition)) return false;
    fields.delete(key);
  }
  return fields.size === 0;
}

export async function preflight(uri: string) {
  const db = await mysql.createConnection({ uri, connectTimeout: 8000 });
  const rows = async (sql: string) => (await db.query<RowDataPacket[]>(sql))[0];
  try {
    await db.query("START TRANSACTION READ ONLY");
    const tables = await rows(
      "SELECT TABLE_NAME AS t, ENGINE AS engine FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE()"
    );
    if (tables.length !== Object.keys(expected).length) throw Error();
    for (const { t, engine } of tables) {
      if (engine !== "InnoDB" || !Object.hasOwn(expected, t)) throw Error();
      const [table] = await rows("SHOW CREATE TABLE " + db.escapeId(t));
      if (
        !matches(t, table["Create Table"].replace(/ AUTO_INCREMENT=\d+\b/g, ""))
      )
        throw Error();
    }
    for (const [kind, field] of [
      ["triggers", "TRIGGER_SCHEMA"],
      ["events", "EVENT_SCHEMA"],
      ["routines", "ROUTINE_SCHEMA"],
    ]) {
      if (
        (
          await rows(
            `SELECT 1 FROM information_schema.${kind} WHERE ${field}=DATABASE() LIMIT 1`
          )
        ).length
      )
        throw Error();
    }
    if ((await rows("SELECT 1 FROM business_settings LIMIT 2")).length !== 1)
      throw Error();
  } finally {
    try {
      await db.rollback();
    } finally {
      await db.end();
    }
  }
}
