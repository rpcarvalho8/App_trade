import type { StrategyDefinition } from "./types";
import xau from "./xauusd-london-structure.json";
import sol from "./solusd-smc-3step.json";
import xauRot from "./xauusd-htf-rotation.json";
import solRot from "./solusd-htf-rotation.json";
import xauOp from "./xauusd-operacional.json";
import solOp from "./solusd-operacional.json";

export const STRATEGY_XAUUSD = xau as unknown as StrategyDefinition;
export const STRATEGY_SOLUSD = sol as unknown as StrategyDefinition;
/** Rotação entre imbalances / order blocks H4–H1 com entrada M5. */
export const STRATEGY_XAUUSD_ROTATION = xauRot as unknown as StrategyDefinition;
export const STRATEGY_SOLUSD_ROTATION = solRot as unknown as StrategyDefinition;

/** O método do Rui (POI M15 → UTAD/Spring + CHoCH M1 → reteste FVG M1). Principal desde dez/2026. */
export const STRATEGY_XAUUSD_OPERACIONAL = xauOp as unknown as StrategyDefinition;
export const STRATEGY_SOLUSD_OPERACIONAL = solOp as unknown as StrategyDefinition;

export const STRATEGIES: Record<string, StrategyDefinition> = {
  [STRATEGY_XAUUSD_OPERACIONAL.id]: STRATEGY_XAUUSD_OPERACIONAL,
  [STRATEGY_SOLUSD_OPERACIONAL.id]: STRATEGY_SOLUSD_OPERACIONAL,
  [STRATEGY_XAUUSD.id]: STRATEGY_XAUUSD,
  [STRATEGY_XAUUSD_ROTATION.id]: STRATEGY_XAUUSD_ROTATION,
  [STRATEGY_SOLUSD.id]: STRATEGY_SOLUSD,
  [STRATEGY_SOLUSD_ROTATION.id]: STRATEGY_SOLUSD_ROTATION,
};

/**
 * Estratégias que o motor corre e que ALERTAM, por activo (a primeira é a principal da Mesa).
 * As antigas (London Structure, SMC 3-Step, HTF Rotation) não seguiam o método do journal:
 * passaram a variantes sombra (só engine_log) para se poder comparar à frente.
 */
export const STRATEGIES_BY_SYMBOL: Record<"XAUUSD" | "SOLUSD", StrategyDefinition[]> = {
  XAUUSD: [STRATEGY_XAUUSD_OPERACIONAL],
  SOLUSD: [STRATEGY_SOLUSD_OPERACIONAL],
};

/** Estratégias antigas, agora só em sombra. */
export const LEGACY_STRATEGIES: StrategyDefinition[] = [
  STRATEGY_XAUUSD,
  STRATEGY_XAUUSD_ROTATION,
  STRATEGY_SOLUSD,
  STRATEGY_SOLUSD_ROTATION,
];

export function getStrategyForSymbol(symbol: string): StrategyDefinition | null {
  const s = String(symbol || "").toUpperCase();
  if (s === "XAUUSD") return STRATEGY_XAUUSD_OPERACIONAL;
  if (s === "SOLUSD") return STRATEGY_SOLUSD_OPERACIONAL;
  return STRATEGIES[s] || null;
}

export * from "./types";
export {
  evaluateStrategy,
  runStrategyCycle,
  createEngineState,
  detectBiasH4,
  calcRR,
  normalizeTf,
  closedCandles,
  tfMs,
} from "./engine";
export * from "./detectors";
