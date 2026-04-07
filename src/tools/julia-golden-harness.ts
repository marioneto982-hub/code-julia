/**
 * Harness offline: associa texto de resposta (real ou colado) a scenario_id do golden set
 * e roda validateGoldenBehavior. Sem banco, LLM ou WhatsApp.
 */

import {
  JULIA_GOLDEN_SCENARIO_IDS,
  JULIA_SCENARIO_CATALOG,
  buildGoldenSet,
  validateGoldenBehavior,
} from "../../supabase/functions/_shared/julia-scenarios/index.ts";
import type { JuliaGoldenScenario } from "../../supabase/functions/_shared/julia-scenarios/types.ts";

export type HarnessInputItem = {
  scenario_id: string;
  response_text: string;
  /** Rótulo opcional para relatórios em lote */
  label?: string;
};

export type HarnessResult = {
  ok: boolean;
  scenario_id: string;
  response_text: string;
  label?: string;
  golden: JuliaGoldenScenario | null;
  checks: string[];
  failures: string[];
};

let goldenById: Map<string, JuliaGoldenScenario> | null = null;

export function getGoldenMap(): Map<string, JuliaGoldenScenario> {
  if (!goldenById) {
    goldenById = new Map(buildGoldenSet(JULIA_SCENARIO_CATALOG).map((g) => [g.id, g]));
  }
  return goldenById;
}

export function resetGoldenMapForTests(): void {
  goldenById = null;
}

export function runHarnessItem(item: HarnessInputItem): HarnessResult {
  const golden = getGoldenMap().get(item.scenario_id);
  if (!golden) {
    return {
      ok: false,
      scenario_id: item.scenario_id,
      response_text: item.response_text,
      label: item.label,
      golden: null,
      checks: [],
      failures: [
        `scenario_id "${item.scenario_id}" não está no golden set (20 críticos). IDs: ${JULIA_GOLDEN_SCENARIO_IDS.join(", ")}`,
      ],
    };
  }
  const r = validateGoldenBehavior(item.response_text, golden);
  if (r.ok) {
    return {
      ok: true,
      scenario_id: item.scenario_id,
      response_text: item.response_text,
      label: item.label,
      golden,
      checks: r.checks,
      failures: [],
    };
  }
  return {
    ok: false,
    scenario_id: item.scenario_id,
    response_text: item.response_text,
    label: item.label,
    golden,
    checks: r.checks,
    failures: r.failures,
  };
}

export function runHarnessBatch(items: HarnessInputItem[]): HarnessResult[] {
  return items.map(runHarnessItem);
}

export type HarnessBatchSummary = {
  total: number;
  passed: number;
  failed: number;
  /** Contagem por mensagem de falha (útil para ver o que mais quebra). */
  failureReasonCounts: Record<string, number>;
};

export function summarizeHarnessBatch(results: HarnessResult[]): HarnessBatchSummary {
  const failureReasonCounts: Record<string, number> = {};
  let passed = 0;
  let failed = 0;
  for (const r of results) {
    if (r.ok) {
      passed++;
      continue;
    }
    failed++;
    for (const f of r.failures) {
      failureReasonCounts[f] = (failureReasonCounts[f] ?? 0) + 1;
    }
  }
  return { total: results.length, passed, failed, failureReasonCounts };
}

const MAX_RESPONSE_PRINT = 4000;

export function formatHarnessReport(result: HarnessResult): string {
  const lines: string[] = [];
  lines.push("=== Julia × Golden (harness offline) ===");
  lines.push("");
  if (result.label) lines.push(`Rótulo: ${result.label}`);
  if (result.golden) {
    lines.push(`Cenário: ${result.scenario_id} — ${result.golden.titulo}`);
  } else {
    lines.push(`Cenário: ${result.scenario_id} (ID fora do golden set)`);
  }
  lines.push(`Resultado: ${result.ok ? "PASSOU" : "FALHOU"}`);
  lines.push("");
  lines.push("Checks:");
  if (result.checks.length === 0) lines.push("  (nenhum)");
  else result.checks.forEach((c) => lines.push(`  ✓ ${c}`));
  lines.push("");
  lines.push("Failures:");
  if (result.failures.length === 0) lines.push("  (nenhuma)");
  else result.failures.forEach((f) => lines.push(`  ✗ ${f}`));
  lines.push("");
  lines.push("--- Resposta analisada ---");
  const t = result.response_text.trim();
  if (!t) lines.push("(vazia)");
  else if (t.length > MAX_RESPONSE_PRINT)
    lines.push(`${t.slice(0, MAX_RESPONSE_PRINT)}\n… [truncado, ${t.length} caracteres]`);
  else lines.push(t);
  lines.push("");
  lines.push("--- Resumo ---");
  lines.push(
    result.ok
      ? "Comportamento compatível com as regras heurísticas deste golden."
      : "Ajustar redação ou fluxo: ver failures acima.",
  );
  return lines.join("\n");
}

export function formatBatchConsoleOutput(results: HarnessResult[], summary: HarnessBatchSummary): string {
  const parts: string[] = [];
  results.forEach((r, i) => {
    parts.push(`────────── #${i + 1} ──────────`);
    parts.push(formatHarnessReport(r));
  });
  parts.push("══════════ RESUMO DO LOTE ══════════");
  parts.push(`Total: ${summary.total}`);
  parts.push(`Passaram: ${summary.passed}`);
  parts.push(`Falharam: ${summary.failed}`);
  const reasons = Object.entries(summary.failureReasonCounts).sort((a, b) => b[1] - a[1]);
  if (reasons.length > 0) {
    parts.push("");
    parts.push("Falhas mais frequentes:");
    for (const [msg, n] of reasons.slice(0, 12)) {
      parts.push(`  [${n}×] ${msg}`);
    }
    if (reasons.length > 12) parts.push(`  … e mais ${reasons.length - 12} tipos distintos`);
  }
  return parts.join("\n");
}

/** JSONL: uma linha JSON por item `{ "scenario_id", "response_text" [, "label"] }`. */
export function parseHarnessJsonl(content: string): HarnessInputItem[] {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const items: HarnessInputItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    let row: unknown;
    try {
      row = JSON.parse(lines[i]) as unknown;
    } catch {
      throw new Error(`JSONL linha ${i + 1}: JSON inválido`);
    }
    const item = normalizeHarnessInputRow(row, `jsonl:${i + 1}`);
    items.push(item);
  }
  return items;
}

/** JSON: array de itens ou `{ "items": [...] }`. */
export function parseHarnessJson(content: string): HarnessInputItem[] {
  let root: unknown;
  try {
    root = JSON.parse(content) as unknown;
  } catch {
    throw new Error("JSON inválido");
  }
  if (Array.isArray(root)) {
    return root.map((row, i) => normalizeHarnessInputRow(row, `json:${i + 1}`));
  }
  if (root && typeof root === "object" && Array.isArray((root as { items?: unknown }).items)) {
    const arr = (root as { items: unknown[] }).items;
    return arr.map((row, i) => normalizeHarnessInputRow(row, `json:items[${i}]`));
  }
  throw new Error('JSON deve ser um array ou { "items": [...] }');
}

function normalizeHarnessInputRow(row: unknown, ctx: string): HarnessInputItem {
  if (!row || typeof row !== "object") throw new Error(`${ctx}: cada item deve ser um objeto`);
  const o = row as Record<string, unknown>;
  const scenario_id = o.scenario_id;
  const response_text = o.response_text;
  if (typeof scenario_id !== "string" || !scenario_id.trim()) {
    throw new Error(`${ctx}: "scenario_id" deve ser string não vazia`);
  }
  if (typeof response_text !== "string") {
    throw new Error(`${ctx}: "response_text" deve ser string`);
  }
  const label = o.label;
  return {
    scenario_id: scenario_id.trim(),
    response_text,
    label: typeof label === "string" ? label : undefined,
  };
}
