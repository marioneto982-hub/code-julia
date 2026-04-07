export type {
  ClassifierIntentHint,
  JuliaGoldenScenario,
  JuliaScenarioGroup,
  JuliaScenarioOutcome,
  JuliaScenarioSpec,
} from "./types.ts";
export { JULIA_SCENARIO_CATALOG, buildJuliaScenarioCatalog, grupoFromId } from "./catalog.ts";
export {
  JULIA_GOLDEN_SCENARIO_IDS,
  buildGoldenSet,
  checkGoldenHeuristic,
} from "./golden.ts";
export type { JuliaGoldenScenarioId } from "./golden.ts";
export {
  formatGoldenBehaviorReport,
  validateGoldenBehavior,
} from "./golden-behavior.ts";
export type { GoldenBehaviorResult } from "./golden-behavior.ts";
export { GOLDEN_GOOD_REFERENCE_STUBS } from "./golden-reference-stubs.ts";
export { JULIA_SCENARIO_ID_TITLES } from "./id-titles.ts";
export {
  deriveClassifierHint,
  deriveFaseProvavel,
  deriveIntencaoCliente,
  deriveOutcome,
  deriveRiscoPrincipal,
  deriveSinais,
} from "./derive.ts";
