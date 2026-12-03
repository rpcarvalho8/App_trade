/**
 * Contas (prop firm ou corretora) e custos por trade (funções puras, usáveis no cliente e no servidor).
 */

import type { PropRules } from "@/lib/prop-rules";
import { canonicalizePair } from "@/lib/pairs";

export type AccountKind = "prop" | "broker";
export type AccountCurrency = "EUR" | "USD";
/** Estado da conta: um desafio falhado ou passado fica como histórico, com as trades dele. */
export type AccountStatus = "active" | "failed" | "passed" | "funded";

export const STATUS_LABEL: Record<AccountStatus, string> = {
  active: "Activa",
  failed: "Falhada",
  passed: "Passada",
  funded: "Financiada",
};

/** Conta em uso (activa ou financiada): só estas contam para travões e barra de risco. */
export function isOpenAccount(a: { status?: AccountStatus | null }): boolean {
  return a.status !== "failed" && a.status !== "passed";
}

export function isAccountStatus(v: unknown): v is AccountStatus {
  return v === "active" || v === "failed" || v === "passed" || v === "funded";
}

/** Conta onde operas: prop firm (ex.: FundingPips) ou corretora (ex.: Kraken). Regras de prop firm em PropRules. */
export interface Account extends Partial<PropRules> {
  /** Nome único da conta, ex.: "FundingPips" ou "Kraken". */
  name: string;
  kind: AccountKind;
  currency: AccountCurrency;
  /** Activos operados nesta conta (cada activo pertence a uma só conta). */
  symbols: string[];
  /** Capital actual, na moeda da conta. */
  equity: number;
  /** Maior capital já registado (base do drawdown total da Fase 3). */
  peak_equity: number;
  updated_at?: string;
  /** Activa por omissão. Falhada/Passada = desafio encerrado (sem activos). */
  status?: AccountStatus;
  /** Início e fim do desafio (AAAA-MM-DD). */
  started_at?: string | null;
  ended_at?: string | null;
}

export const KIND_LABEL: Record<AccountKind, string> = { prop: "Prop firm", broker: "Corretora" };

/** Contas iniciais: ouro no desafio FundingPips, SOL na Kraken. */
export const DEFAULT_ACCOUNTS: Array<Pick<Account, "name" | "kind" | "currency" | "symbols">> = [
  { name: "FundingPips", kind: "prop", currency: "USD", symbols: ["XAUUSD"] },
  { name: "Kraken", kind: "broker", currency: "USD", symbols: ["SOLUSD"] },
];

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** "XAUUSD, solusd" → ["XAUUSD","SOLUSD"] (também aceita array). */
export function parseSymbols(v: unknown): string[] {
  const list = Array.isArray(v) ? v : String(v ?? "").split(/[,\s]+/);
  return [...new Set(list.map((x) => String(x).trim().toUpperCase()).filter(Boolean))];
}

export function isAccountKind(v: unknown): v is AccountKind {
  return v === "prop" || v === "broker";
}

/** Conta a que o activo está atribuído. */
export function accountForSymbolIn<T extends Pick<Account, "symbols">>(accounts: T[], symbol: string): T | null {
  const s = String(symbol || "").toUpperCase();
  return accounts.find((a) => a.symbols.includes(s)) ?? null;
}

/** USD por 1 unidade da moeda da conta (o que o positionSize espera). */
export function usdPerAccountUnit(currency: AccountCurrency | string | null | undefined, eurusd: number | null): number {
  if (currency === "EUR") return isNum(eurusd) && eurusd > 0 ? eurusd : 1;
  return 1;
}

/** Novo pico: nunca desce. */
export function nextPeak(prevPeak: number | null | undefined, equity: number): number {
  const p = isNum(Number(prevPeak)) ? Number(prevPeak) : 0;
  return Math.max(p, isNum(equity) ? equity : 0);
}

/** Converte um valor da moeda da conta para EUR (moeda de referência da barra de risco). */
export function toEur(value: number, currency: AccountCurrency | string, eurusd: number | null): number {
  if (currency === "USD" && isNum(eurusd) && eurusd > 0) return value / eurusd;
  return value;
}

export interface CostFields {
  pnl?: unknown;
  commission?: unknown;
  swap_funding?: unknown;
  spread_pts?: unknown;
  entry?: unknown;
  stop_loss?: unknown;
  rr_real?: unknown;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? 0 : n;
};

/** Custos pagos na trade (comissão + swap/funding; positivo = pagaste, negativo = recebeste). */
export function tradeFees(t: CostFields): number {
  return num(t.commission) + num(t.swap_funding);
}

/** P&L líquido = P&L − comissão − swap/funding. O spread já está nos preços de execução. */
export function netPnl(t: CostFields): number {
  return num(t.pnl) - tradeFees(t);
}

/**
 * Custo da trade em R (fracção do risco inicial):
 *   spread em preço / distância do SL  +  taxas / risco em dinheiro (estimado por |P&L| / |R realizado|).
 * Devolve null quando não há dados para estimar.
 */
export function costInR(t: CostFields): number | null {
  const dist = Math.abs(num(t.entry) - num(t.stop_loss));
  const spread = num(t.spread_pts);
  const fees = tradeFees(t);
  let total = 0;
  let known = false;
  if (spread > 0 && dist > 0) {
    total += spread / dist;
    known = true;
  }
  if (fees !== 0) {
    const r = Math.abs(num(t.rr_real));
    const p = Math.abs(num(t.pnl));
    if (r > 0 && p > 0) {
      total += fees / (p / r);
      known = true;
    }
  }
  return known ? total : null;
}

export interface AccountCostSummary {
  account: string;
  trades: number;
  fees: number;
  avgCostR: number | null;
  netPnl: number;
  grossPnl: number;
}

/** Custos agregados por conta (a partir do par da trade e da atribuição activo → conta). */
export function costsByAccount(
  rows: Array<CostFields & { pair?: unknown }>,
  accounts: Array<Pick<Account, "name" | "symbols">>
): AccountCostSummary[] {
  const map = new Map<string, { trades: number; fees: number; rSum: number; rN: number; net: number; gross: number }>();
  for (const t of rows) {
    const key = accountForSymbolIn(accounts, String(t.pair ?? ""))?.name ?? "Outra";
    const cur = map.get(key) ?? { trades: 0, fees: 0, rSum: 0, rN: 0, net: 0, gross: 0 };
    cur.trades++;
    cur.fees += tradeFees(t);
    cur.gross += num(t.pnl);
    cur.net += netPnl(t);
    const c = costInR(t);
    if (c != null) {
      cur.rSum += c;
      cur.rN++;
    }
    map.set(key, cur);
  }
  return [...map.entries()].map(([account, v]) => ({
    account,
    trades: v.trades,
    fees: v.fees,
    avgCostR: v.rN ? v.rSum / v.rN : null,
    netPnl: v.net,
    grossPnl: v.gross,
  }));
}

/**
 * Quanto a trade deve mexer no capital da conta: o P&L líquido se estiver fechada (WIN/LOSS/BE),
 * zero se não estiver; menos o que já foi aplicado antes (edições não contam duas vezes).
 */
export function equityDelta(
  t: CostFields & { outcome?: unknown },
  applied: unknown
): { target: number; delta: number } {
  const closed = t.outcome === "WIN" || t.outcome === "LOSS" || t.outcome === "BE";
  const target = closed && t.pnl != null && t.pnl !== "" ? Math.round(netPnl(t) * 100) / 100 : 0;
  const prev = Number(applied) || 0;
  return { target, delta: Math.round((target - prev) * 100) / 100 };
}

/**
 * Conta de uma trade no journal: a conta onde o P&L foi aplicado (equity_account) ou,
 * para trades ainda abertas/pendentes, a conta a que o activo está atribuído agora.
 */
export function tradeAccountName(
  t: { equity_account?: unknown; outcome?: unknown; pair?: unknown },
  accounts: Array<Pick<Account, "name" | "symbols">>
): string | null {
  const applied = typeof t.equity_account === "string" && t.equity_account.trim() ? t.equity_account.trim() : null;
  if (applied) return applied;
  const open = t.outcome === "PENDING" || t.outcome === "RUNNING";
  return open ? accountForSymbolIn(accounts, canonicalizePair(String(t.pair ?? "")))?.name ?? null : null;
}

/**
 * Novo desafio a partir de um que acabou: mesmas regras, tipo, moeda e activos;
 * capital e pico repostos no tamanho da conta; começa hoje.
 */
export function nextChallenge<T extends Account>(old: T, today: string): Omit<Account, "name"> {
  const size = typeof old.start_balance === "number" && old.start_balance > 0 ? old.start_balance : old.peak_equity || old.equity;
  return {
    kind: old.kind,
    currency: old.currency,
    symbols: [...old.symbols],
    equity: size,
    peak_equity: size,
    status: "active",
    started_at: today,
    ended_at: null,
    start_balance: old.start_balance ?? null,
    daily_dd_pct: old.daily_dd_pct ?? null,
    max_dd_pct: old.max_dd_pct ?? null,
    max_dd_type: old.max_dd_type ?? "static",
    profit_target_pct: old.profit_target_pct ?? null,
    day_start_equity: size,
    day_start_date: null,
    reset_hour_utc: old.reset_hour_utc ?? 22,
    phase: old.phase ?? null,
  };
}
