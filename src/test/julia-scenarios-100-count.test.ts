import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("Matriz 100 cenários Júlia", () => {
  it("contém exatamente 100 cabeçalhos de cenário (A.1–J.10)", () => {
    const file = path.resolve(
      __dirname,
      "../../supabase/functions/_shared/julia-conversation-scenarios-100.md",
    );
    const md = readFileSync(file, "utf-8");
    const matches = md.match(/^### [A-J]\.\d+ —/gm);
    expect(matches).not.toBeNull();
    expect(matches!.length).toBe(100);
  });
});
