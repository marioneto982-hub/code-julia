#!/usr/bin/env npx tsx
/**
 * CLI: validar respostas reais/coladas contra o golden set.
 *
 * Uso:
 *   npm run julia:golden -- --id A.2 --file ./resposta.txt
 *   npm run julia:golden -- --id A.3 --text "Entendo, faz sentido..."
 *   npm run julia:golden -- --batch ./lote.jsonl
 *   npm run julia:golden -- --batch ./lote.json
 *   type resposta.txt | npm run julia:golden -- --batch -
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  formatBatchConsoleOutput,
  formatHarnessReport,
  parseHarnessJson,
  parseHarnessJsonl,
  runHarnessBatch,
  runHarnessItem,
  summarizeHarnessBatch,
} from "../src/tools/julia-golden-harness.ts";

function parseBatchFile(batchPath: string, raw: string) {
  const lower = batchPath.toLowerCase();
  if (lower.endsWith(".json")) return parseHarnessJson(raw);
  if (lower.endsWith(".jsonl")) return parseHarnessJsonl(raw);
  if (batchPath === "-") {
    try {
      return parseHarnessJson(raw);
    } catch {
      return parseHarnessJsonl(raw);
    }
  }
  try {
    return parseHarnessJson(raw);
  } catch {
    return parseHarnessJsonl(raw);
  }
}

function readStdin(): Promise<string> {
  return new Promise((res, rej) => {
    const chunks: Buffer[] = [];
    process.stdin.on("data", (c) => chunks.push(c));
    process.stdin.on("end", () => res(Buffer.concat(chunks).toString("utf-8")));
    process.stdin.on("error", rej);
  });
}

function printHelp(): void {
  console.log(`
Julia × Golden — harness offline

  --id ID              scenario_id do golden (ex.: A.2)
  --file PATH          arquivo UTF-8 com a resposta da Júlia
  --text TEXTO         resposta curta (preferir --file se for multilinha)
  --batch PATH         .jsonl ou .json (use - para stdin)
  -h, --help           esta ajuda

Exemplos:
  npm run julia:golden -- --id C.5 --file ./msg.txt
  npm run julia:golden -- --batch ./exemplos.jsonl

Formato JSONL (uma linha por caso):
  {"scenario_id":"A.2","response_text":"...","label":"opcional"}

Formato JSON:
  {"items":[{"scenario_id":"A.2","response_text":"..."}]}
`);
}

function getArg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i === -1) return undefined;
  return argv[i + 1];
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(name);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || hasFlag(argv, "--help") || hasFlag(argv, "-h")) {
    printHelp();
    process.exit(0);
    return;
  }

  const batchPath = getArg(argv, "--batch");
  if (batchPath !== undefined) {
    const raw =
      batchPath === "-"
        ? await readStdin()
        : readFileSync(resolve(process.cwd(), batchPath), "utf-8");
    const items = parseBatchFile(batchPath, raw);
    const results = runHarnessBatch(items);
    const summary = summarizeHarnessBatch(results);
    console.log(formatBatchConsoleOutput(results, summary));
    process.exit(summary.failed > 0 ? 1 : 0);
    return;
  }

  const id = getArg(argv, "--id");
  const file = getArg(argv, "--file");
  const text = getArg(argv, "--text");
  if (!id) {
    console.error("Erro: informe --id (ex.: A.2) ou use --batch.");
    process.exit(2);
    return;
  }
  let response = text ?? "";
  if (file) {
    response = readFileSync(resolve(process.cwd(), file), "utf-8");
  }
  if (!file && text === undefined) {
    console.error("Erro: com --id, use --file ou --text.");
    process.exit(2);
    return;
  }

  const result = runHarnessItem({ scenario_id: id, response_text: response });
  console.log(formatHarnessReport(result));
  process.exit(result.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(2);
});
