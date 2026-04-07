#!/usr/bin/env node
/**
 * Confirma: HEAD === origin/main (após fetch) e estado das Edge Functions no projeto fpbpsemgbynkwzbcpixa.
 * Uso: npm run verify:sync
 */
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PROJECT_REF = "fpbpsemgbynkwzbcpixa";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Funções críticas a listar (ajuste conforme o produto). */
const DEFAULT_WATCH = [
  "ai-agent",
  "send-whatsapp",
  "enqueue-inbound-message",
  "process-message-queue",
  "payment-webhook",
  "process-asaas-webhook-post",
  "zapsign-webhook",
  "process-zapsign-post-sign",
  "api-import-cases",
  "overdue-handler",
];

function sh(cmd, opts = {}) {
  return execSync(cmd, {
    encoding: "utf8",
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  }).trim();
}

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

console.log("=== RecuperaCRM — verify:sync ===\n");

try {
  sh("git fetch origin", { stdio: ["ignore", "pipe", "inherit"] });
} catch {
  fail("git fetch origin falhou — rede ou credenciais Git.");
}

let local;
let remote;
try {
  local = sh("git rev-parse HEAD");
  remote = sh("git rev-parse origin/main");
} catch {
  fail("Não foi possível ler HEAD ou origin/main.");
}

const short = (h) => h.slice(0, 7);
console.log("Git:");
console.log(`  HEAD local:  ${short(local)}`);
console.log(`  origin/main: ${short(remote)}`);

if (local !== remote) {
  console.log("\n  ERRO: Local e origin/main divergem — faça push ou pull antes de considerar produção alinhada.\n");
  process.exit(1);
}
console.log("  OK: local = origin/main\n");

let raw;
try {
  raw = sh(`npx supabase functions list --project-ref ${PROJECT_REF} -o json`);
} catch {
  fail("supabase functions list falhou — CLI login / SUPABASE_ACCESS_TOKEN / rede.");
}

let list;
try {
  list = JSON.parse(raw);
} catch {
  fail("Resposta do supabase não é JSON válido.");
}

if (!Array.isArray(list)) fail("Lista de funções inesperada.");

const watch = process.env.VERIFY_SYNC_FUNCTIONS
  ? process.env.VERIFY_SYNC_FUNCTIONS.split(",").map((s) => s.trim()).filter(Boolean)
  : DEFAULT_WATCH;

const bySlug = new Map(list.map((f) => [f.slug, f]));

console.log(`Supabase (${PROJECT_REF}) — funções monitorizadas:`);
let missing = 0;
for (const slug of watch) {
  const f = bySlug.get(slug);
  if (!f) {
    console.log(`  ${slug}: (ausente — não deployada?)`);
    missing++;
    continue;
  }
  const ver = f.version ?? "?";
  const st = f.status ?? "?";
  const updated = f.updated_at != null ? new Date(f.updated_at).toISOString() : "?";
  console.log(`  ${slug}: v${ver} ${st} updated_at=${updated}`);
}

if (missing > 0) {
  console.log("\n  Aviso: algumas funções não existem no projeto — ver deploy.\n");
  process.exit(2);
}

console.log("\nverify:sync concluído com sucesso.\n");
