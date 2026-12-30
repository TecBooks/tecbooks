#!/usr/bin/env node
// Generates the D1 entity-relationship diagram (MER) from the real schema:
// applies every migration in worker/migrations/ (same order as wrangler, by
// file name) to an in-memory SQLite, reads tables / columns / PKs / FKs and
// writes Mermaid `erDiagram`s, one per module, plus the core one in README.md
// (between the `erd:core` markers).
//
//   node scripts/generate-erd.mjs            → ../documentation/diagrams/MER.md + ../README.md
//   node scripts/generate-erd.mjs --check    → exit 1 if either is out of date
//
// Run it after adding a migration (Node 22.5+, no dependencies).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = path.join(here, "..", "migrations");
const OUTPUT = path.join(here, "..", "..", "documentation", "diagrams", "MER.md");
const README = path.join(here, "..", "..", "README.md");

/** Modules of the schema (first match wins; the rest goes to "Other / legacy"). */
const MODULES = [
  {
    id: "auth",
    title: "Accounts and schools",
    intro: "Login (D1 sessions), roles and the school / class each game belongs to.",
    tables: ["users", "sessions", "roles", "permissions", "role_permission", "schools", "classes"],
  },
  {
    id: "feasibility",
    title: "Project Feasibility: programs, projects and Standard workbooks",
    intro:
      "A program groups uploaded workbooks; each project is one `games` row. Standard templates keep every sheet / table / cell (`standard_*`, migration 0022). Dashboard edits live in `row_table`.",
    tables: ["feasibility_programs", "feasibility_projects", "games", "row_table", /^standard_/],
  },
  {
    id: "novus",
    title: "Project data (Novus tables, one set per `games` row)",
    intro: "Premises, payroll, assets, BOM, capacity, demand and expenses of an uploaded project.",
    tables: [
      /^premises/,
      "assets",
      "asset_cost_yearly",
      "employees",
      "schedules",
      "employee_compensation_items",
      "boms",
      "required_materials",
      "order_config",
      "expenses",
      "capacity",
      /^production_line/,
      /^purchase_order/,
      "inventary",
      "game_teams",
      /^game_team_/,
    ],
  },
  {
    id: "game",
    title: "Multiplayer game rooms",
    intro:
      "A room (`game_rooms`) plays one project (`game_project`). The live state of a room (teams, rounds, decisions, balances) is in its Durable Object storage, not in D1 (see `worker/src/game/`).",
    tables: ["game_rooms", "game_project", "suppliers", "game_part_supplier_initial", "player_part_supplier", /^game_result/],
  },
];

const matches = (table, rule) => (rule instanceof RegExp ? rule.test(table) : rule === table);
const moduleOf = (table) => MODULES.find((module) => module.tables.some((rule) => matches(table, rule)))?.id ?? "other";

function loadSchema() {
  const db = new DatabaseSync(":memory:");
  const files = fs.readdirSync(MIGRATIONS).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) db.exec(fs.readFileSync(path.join(MIGRATIONS, file), "utf8"));
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")
    .all()
    .map(({ name }) => {
      const columns = db.prepare(`PRAGMA table_info("${name}")`).all();
      const foreignKeys = db.prepare(`PRAGMA foreign_key_list("${name}")`).all();
      return { name, columns, foreignKeys };
    });
  return { tables, migrations: files };
}

const mermaidType = (type) => (String(type || "ANY").toUpperCase().match(/[A-Z]+/)?.[0] ?? "ANY");

function erDiagram(tables, { keysOnly = false } = {}) {
  const names = new Set(tables.map((table) => table.name));
  const lines = ["erDiagram"];
  const outside = new Set();
  for (const table of tables) {
    const fkColumns = new Set(table.foreignKeys.map((fk) => fk.from));
    const columns = table.columns.filter((column) => !keysOnly || column.pk > 0 || fkColumns.has(column.name));
    lines.push(`  ${table.name} {`);
    for (const column of columns) {
      const keys = [column.pk > 0 ? "PK" : null, fkColumns.has(column.name) ? "FK" : null].filter(Boolean).join(", ");
      lines.push(`    ${mermaidType(column.type)} ${column.name}${keys ? ` ${keys}` : ""}`);
    }
    lines.push("  }");
  }
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      if (!names.has(fk.table)) outside.add(fk.table);
      const column = table.columns.find((candidate) => candidate.name === fk.from);
      const required = column?.notnull || column?.pk > 0;
      lines.push(`  ${fk.table} ${required ? "||" : "|o"}--o{ ${table.name} : "${fk.from}"`);
    }
  }
  return { text: lines.join("\n"), outside: [...outside].sort() };
}

function render({ tables, migrations }) {
  const byModule = new Map([...MODULES.map((module) => [module.id, []]), ["other", []]]);
  for (const table of tables) byModule.get(moduleOf(table.name)).push(table);

  const core = tables.filter((table) => ["auth", "feasibility", "game"].includes(moduleOf(table.name)));
  const out = [
    "# MER - D1 database (`tecbooks-db` / `tecbooks-db-develop`)",
    "",
    "<!-- Generated by worker/scripts/generate-erd.mjs from worker/migrations/. Do not edit by hand: run `node scripts/generate-erd.mjs` in worker/. -->",
    "",
    `Schema after the ${migrations.length} migrations of \`worker/migrations/\` (last: \`${migrations.at(-1)}\`): ${tables.length} tables. PK = primary key, FK = foreign key; each line is \`parent ||--o{ child : "fk column"\` (\`|o\` = the FK may be null).`,
    "",
    "Contents: [Core (keys only)](#core-keys-only)" +
      MODULES.map((module) => ` · [${module.title}](#${module.id})`).join("") +
      " · [Other / legacy](#other)",
    "",
    '<a id="core-keys-only"></a>',
    "## Core (keys only)",
    "",
    "Accounts, Project Feasibility and game rooms with their keys only (the README shows this one).",
    "",
    "```mermaid",
    erDiagram(core, { keysOnly: true }).text,
    "```",
  ];
  const section = (id, title, intro, list) => {
    if (!list.length) return;
    const { text, outside } = erDiagram(list);
    out.push("", `<a id="${id}"></a>`, `## ${title}`, "", intro);
    if (outside.length) out.push("", `References tables of other modules: ${outside.map((name) => `\`${name}\``).join(", ")}.`);
    out.push("", "```mermaid", text, "```");
  };
  for (const module of MODULES) section(module.id, module.title, module.intro, byModule.get(module.id));
  section(
    "other",
    "Other / legacy",
    "Tables of the MxRep module, the old solo / lobby flow and early examples. Not used by Project Feasibility.",
    byModule.get("other"),
  );
  return `${out.join("\n")}\n`;
}

/** README.md keeps the core diagram between these markers. */
function withReadmeCore(readme, schema) {
  const start = "<!-- erd:core:start -->";
  const end = "<!-- erd:core:end -->";
  const from = readme.indexOf(start);
  const to = readme.indexOf(end);
  if (from < 0 || to < from) return readme;
  const core = schema.tables.filter((table) => ["auth", "feasibility", "game"].includes(moduleOf(table.name)));
  const eol = readme.includes("\r\n") ? "\r\n" : "\n";
  const block = ["", "```mermaid", erDiagram(core, { keysOnly: true }).text, "```", ""].join("\n").replace(/\n/g, eol);
  return readme.slice(0, from + start.length) + block + readme.slice(to);
}

const schema = loadSchema();
const outputs = [
  { file: OUTPUT, content: render(schema) },
  { file: README, content: fs.existsSync(README) ? withReadmeCore(fs.readFileSync(README, "utf8"), schema) : null },
].filter(({ content }) => content !== null);

const normalize = (text) => text.replace(/\r\n/g, "\n");
if (process.argv.includes("--check")) {
  const stale = outputs.filter(({ file, content }) => !fs.existsSync(file) || normalize(fs.readFileSync(file, "utf8")) !== normalize(content));
  if (stale.length) {
    console.error(`Out of date: ${stale.map(({ file }) => path.relative(process.cwd(), file)).join(", ")} — run \`node scripts/generate-erd.mjs\` in worker/`);
    process.exit(1);
  }
  console.log("MER diagrams are up to date");
} else {
  for (const { file, content } of outputs) {
    fs.writeFileSync(file, content);
    console.log(`Wrote ${path.relative(process.cwd(), file)}`);
  }
}
