/**
 * Detectores do "Operacional" (o método que o Rui segue e que tem resultado no journal):
 *
 *   1. POI M15 — o M15 fez um impulso que quebrou estrutura (BOS) e o preço corrige agora para
 *      0,5–0,79 desse impulso (premium para vender, desconto para comprar). Uma FVG/OB M15/H1
 *      dentro da zona, e uma correcção em 3 pernas (ABC de Elliott), sobem a qualidade.
 *   2. Estrutura micro M1 — dentro do POI o preço varre liquidez (UTAD / Spring quando há
 *      micro-range de Wyckoff, senão um sweep simples de um topo/fundo M1) e depois fecha
 *      para lá do último fundo/topo válido (CHoCH). Uma quebra em 5 pernas é impulsiva;
 *      em 3 pernas é suspeita (fake CHoCH).
 *   3. Reteste — entrada quando o preço volta à FVG M1 deixada pela quebra, ou a 0,5–0,79
 *      da perna da quebra. SL para lá do extremo do UTAD/Spring.
 *
 * Funções puras sobre velas FECHADAS (o motor faz o corte).
 */
import type { Candle } from "../types";
import { atr, findHtfZones, swingPivots, type HtfZone } from "./htfZones";

export type Dir = "bullish" | "bearish";

export interface ImpulseLeg {
  direction: Dir;
  /** Onde o impulso começou (máximo para um impulso de baixa, mínimo para um de alta). */
  origin: number;
  originTime: number;
  /** Extremo do impulso até agora (mínimo para baixa, máximo para alta). */
  end: number;
  endTime: number;
  /** Nível do swing que foi quebrado (BOS). */
  brokenLevel: number;
  bosTime: number;
}

/**
 * Impulso M15 de referência. Cada fecho para lá do último swing confirmado é um BOS; a origem do
 * impulso é o extremo oposto entre esse swing e a quebra.
 *
 * Um BOS contra o impulso em curso só o substitui se o preço fechar para lá da origem (retração
 * > 100%) ou se o impulso for pequeno demais: a perna C de um ABC costuma quebrar o topo da A, e isso
 * é a correcção a chegar ao POI, não um impulso novo.
 */
export function findImpulseLeg(candles: Candle[], side = 2, lookback = 200, minLeg = 0): ImpulseLeg | null {
  if (!candles || candles.length < side * 2 + 6) return null;
  const c = candles.slice(-lookback);
  const { highs, lows } = swingPivots(c, side);
  let hi = 0;
  let lo = 0;
  let lastHigh: { i: number; v: number } | null = null;
  let lastLow: { i: number; v: number } | null = null;
  type Cur = { k: number; dir: Dir; pivot: { i: number; v: number }; oi: number };
  let cur: Cur | null = null;
  const originOf = (k: number, dir: Dir, pivot: { i: number }) => {
    let oi = pivot.i;
    for (let i = pivot.i; i <= k; i++) if (dir === "bearish" ? c[i].high > c[oi].high : c[i].low < c[oi].low) oi = i;
    return oi;
  };
  const extremeFrom = (k: number, to: number, dir: Dir) => {
    let ei = k;
    for (let i = k; i <= to; i++) if (dir === "bearish" ? c[i].low < c[ei].low : c[i].high > c[ei].high) ei = i;
    return ei;
  };
  for (let k = 0; k < c.length; k++) {
    while (hi < highs.length && highs[hi].i + side <= k) lastHigh = highs[hi++];
    while (lo < lows.length && lows[lo].i + side <= k) lastLow = lows[lo++];
    let ev: { dir: Dir; pivot: { i: number; v: number } } | null = null;
    if (lastHigh && c[k].close > lastHigh.v) {
      ev = { dir: "bullish", pivot: lastHigh };
      lastHigh = null;
    } else if (lastLow && c[k].close < lastLow.v) {
      ev = { dir: "bearish", pivot: lastLow };
      lastLow = null;
    }
    if (!ev) continue;
    const cand: Cur = { k, dir: ev.dir, pivot: ev.pivot, oi: originOf(k, ev.dir, ev.pivot) };
    if (!cur || cur.dir === ev.dir) {
      cur = cand;
      continue;
    }
    const origin = cur.dir === "bearish" ? c[cur.oi].high : c[cur.oi].low;
    const beyondOrigin = cur.dir === "bearish" ? c[k].close > origin : c[k].close < origin;
    const ei = extremeFrom(cur.k, k, cur.dir);
    const size = Math.abs(origin - (cur.dir === "bearish" ? c[ei].low : c[ei].high));
    if (beyondOrigin || size < minLeg) cur = cand;
  }
  if (!cur) return null;
  const { k, dir, pivot, oi } = cur;
  const ei = extremeFrom(k, c.length - 1, dir);
  return {
    direction: dir,
    origin: dir === "bearish" ? c[oi].high : c[oi].low,
    originTime: c[oi].time,
    end: dir === "bearish" ? c[ei].low : c[ei].high,
    endTime: c[ei].time,
    brokenLevel: pivot.v,
    bosTime: c[k].time,
  };
}

/** Retração do preço face ao impulso: 0 = no extremo do impulso, 1 = de volta à origem. */
export function retracement(leg: Pick<ImpulseLeg, "direction" | "origin" | "end">, price: number): number {
  const size = Math.abs(leg.origin - leg.end);
  if (size <= 0) return 0;
  return leg.direction === "bearish" ? (price - leg.end) / size : (leg.end - price) / size;
}

/** Nível de Fibonacci da retração (0 = extremo do impulso, 1 = origem). */
export function fibLevel(leg: Pick<ImpulseLeg, "direction" | "origin" | "end">, r: number): number {
  const size = Math.abs(leg.origin - leg.end);
  return leg.direction === "bearish" ? leg.end + r * size : leg.end - r * size;
}

/**
 * Pernas alternadas (zigzag por pivots de 1 vela) entre dois índices. Conta como Elliott conta:
 * 3 pernas = correcção (ABC), 5 = impulso. Pernas mais pequenas do que `minAtr` × ATR são ruído.
 */
export function countLegs(candles: Candle[], from: number, to: number, minMove = 0): number {
  if (to - from < 2) return to > from ? 1 : 0;
  const seg = candles.slice(from, to + 1);
  const pts: { i: number; v: number; t: "H" | "L" }[] = [];
  const startUp = seg[seg.length - 1].close >= seg[0].open;
  pts.push(startUp ? { i: 0, v: seg[0].low, t: "L" } : { i: 0, v: seg[0].high, t: "H" });
  for (let i = 1; i < seg.length - 1; i++) {
    const isH = seg[i].high >= seg[i - 1].high && seg[i].high >= seg[i + 1].high;
    const isL = seg[i].low <= seg[i - 1].low && seg[i].low <= seg[i + 1].low;
    for (const [ok, t, v] of [
      [isH, "H", seg[i].high],
      [isL, "L", seg[i].low],
    ] as const) {
      if (!ok) continue;
      const last = pts[pts.length - 1];
      if (last.t === t) {
        // Mesmo tipo seguido: fica o mais extremo.
        if ((t === "H" && v > last.v) || (t === "L" && v < last.v)) pts[pts.length - 1] = { i, v, t };
      } else if (Math.abs(v - last.v) >= minMove) {
        pts.push({ i, v, t });
      }
    }
  }
  const lastBar = seg[seg.length - 1];
  const endPt = startUp ? { i: seg.length - 1, v: lastBar.high, t: "H" as const } : { i: seg.length - 1, v: lastBar.low, t: "L" as const };
  const last = pts[pts.length - 1];
  if (last.t === endPt.t) pts[pts.length - 1] = endPt;
  else pts.push(endPt);
  return pts.length - 1;
}

export interface PoiResult {
  detected: boolean;
  reason: string;
  leg?: ImpulseLeg;
  /** Retração actual do preço (0–1). */
  retrace?: number;
  zoneLow?: number;
  zoneHigh?: number;
  /** FVG/OB M15/H1 da direcção do impulso dentro da zona 0,5–0,79. */
  zone?: HtfZone | null;
  /** Correcção em 3+ pernas (ABC) até ao POI. */
  abc?: boolean;
  correctionLegs?: number;
}

export interface PoiParams {
  fibMin?: number;
  fibMax?: number;
  /** Impulso mínimo, em ATR M15. */
  minLegAtr?: number;
  /** Zonas que contam como POI (velas por TF). */
  zoneCandles?: { tf: string; candles: Candle[] }[];
}

/** O preço está agora em premium/desconto (0,5–0,79) do último impulso M15? */
export function findPoi(m15: Candle[], price: number, p: PoiParams = {}): PoiResult {
  const fibMin = p.fibMin ?? 0.5;
  const fibMax = p.fibMax ?? 0.79;
  const a = atr(m15, 14);
  const leg = findImpulseLeg(m15, 2, 200, (p.minLegAtr ?? 2) * a);
  if (!leg) return { detected: false, reason: "no_m15_impulse" };
  if (a > 0 && Math.abs(leg.origin - leg.end) < (p.minLegAtr ?? 2) * a) {
    return { detected: false, reason: "impulse_too_small", leg };
  }
  const r = retracement(leg, price);
  const zLo = Math.min(fibLevel(leg, fibMin), fibLevel(leg, fibMax));
  const zHi = Math.max(fibLevel(leg, fibMin), fibLevel(leg, fibMax));
  if (r < fibMin) return { detected: false, reason: "not_in_premium_discount_yet", leg, retrace: r };
  if (r >= 1) return { detected: false, reason: "impulse_invalidated", leg, retrace: r };
  if (r > fibMax) return { detected: false, reason: "beyond_079", leg, retrace: r };

  // FVG/OB a favor do impulso (oferta num impulso de baixa) que toca a zona 0,5–0,79.
  let zone: HtfZone | null = null;
  for (const { tf, candles } of p.zoneCandles || [{ tf: "M15", candles: m15 }]) {
    const zs = findHtfZones(candles, tf, { maxAgeBars: 120, displacementAtr: 1.0, minGapAtr: 0.15 })
      .filter((z) => z.direction === leg.direction && !z.broken && z.createdAt >= leg.originTime)
      .filter((z) => z.high >= zLo && z.low <= zHi);
    if (zs.length) {
      zone = zs.sort((x, y) => y.createdAt - x.createdAt)[0];
      break;
    }
  }
  const endIdx = m15.findIndex((c) => c.time === leg.endTime);
  const legs = endIdx >= 0 ? countLegs(m15, endIdx, m15.length - 1, a * 0.3) : 0;
  return {
    detected: true,
    reason: `${leg.direction}_poi_${Math.round(r * 100)}pct`,
    leg,
    retrace: r,
    zoneLow: zLo,
    zoneHigh: zHi,
    zone,
    abc: legs >= 3,
    correctionLegs: legs,
  };
}

export interface MicroResult {
  detected: boolean;
  reason: string;
  /** Extremo varrido (máximo do UTAD num short, mínimo do Spring num long). */
  extreme?: number;
  extremeTime?: number;
  /** Topo/fundo M1 cuja liquidez foi tomada. */
  sweptLevel?: number;
  /** "UTAD"/"Spring" quando havia micro-range antes; "sweep" quando não. */
  kind?: "UTAD" | "Spring" | "sweep";
  /** Último fundo (short) / topo (long) válido antes do extremo. */
  validLevel?: number;
  chochTime?: number;
  chochClose?: number;
  /** Pernas da quebra: 5+ = impulsiva, 3 = correctiva (fake CHoCH provável). */
  breakLegs?: number;
  impulsive?: boolean;
}

export interface MicroParams {
  /** Velas M1 antes do extremo que formam o micro-range. */
  rangeBars?: number;
  /** Altura máxima do micro-range, em ATR M15. */
  rangeMaxAtr?: number;
  /** ATR M15 (para medir o range). */
  atrM15?: number;
  /** Corpo mínimo da vela da quebra, em ATR M1. */
  breakBodyAtr?: number;
  /** Extremos (M1 time) já usados — o próximo setup precisa de um extremo novo. */
  exclude?: Set<number>;
}

/**
 * Estrutura micro (M1) depois de o preço chegar ao POI (`since`).
 * Short: máximo desde a chegada que varreu um topo M1 anterior → fecho abaixo do último fundo válido.
 */
export function findMicroStructure(m1: Candle[], direction: Dir, since: number, p: MicroParams = {}): MicroResult {
  if (!m1 || m1.length < 12) return { detected: false, reason: "no_m1_data" };
  const short = direction === "bearish";
  const startIdx = m1.findIndex((c) => c.time >= since);
  if (startIdx < 0) return { detected: false, reason: "no_m1_since_poi" };
  // Extremo desde a chegada ao POI.
  let e = startIdx;
  for (let i = startIdx; i < m1.length; i++) {
    if (short ? m1[i].high >= m1[e].high : m1[i].low <= m1[e].low) e = i;
  }
  const ext = short ? m1[e].high : m1[e].low;
  if (p.exclude?.has(m1[e].time)) return { detected: false, reason: "extreme_already_used" };
  if (e >= m1.length - 1) return { detected: false, reason: "extreme_forming", extreme: ext };

  const before = m1.slice(0, e);
  const { highs, lows } = swingPivots(before, 2);
  // Liquidez tomada: um topo (short) / fundo (long) M1 anterior ultrapassado pelo extremo.
  const swept = short
    ? [...highs].reverse().find((h) => h.v < ext && h.i >= e - 240)
    : [...lows].reverse().find((l) => l.v > ext && l.i >= e - 240);
  if (!swept) return { detected: false, reason: "no_liquidity_taken", extreme: ext };
  // Último fundo (short) / topo (long) válido antes do extremo.
  const valid = short ? lows[lows.length - 1] : highs[highs.length - 1];
  if (!valid) return { detected: false, reason: "no_valid_swing", extreme: ext };

  const a1 = atr(m1.slice(0, e + 1), 14);
  let b = -1;
  for (let i = e + 1; i < m1.length; i++) {
    const c = m1[i];
    const broke = short ? c.close < valid.v : c.close > valid.v;
    if (!broke) continue;
    const bodyOk = Math.abs(c.close - c.open) >= (p.breakBodyAtr ?? 0.3) * a1;
    if (bodyOk) {
      b = i;
      break;
    }
  }
  // Micro-range de Wyckoff antes do extremo.
  const rb = p.rangeBars ?? 20;
  const win = m1.slice(Math.max(0, e - rb), e);
  const rHi = Math.max(...win.map((c) => c.high));
  const rLo = Math.min(...win.map((c) => c.low));
  const isRange = win.length >= rb && p.atrM15 != null && rHi - rLo <= (p.rangeMaxAtr ?? 2.5) * p.atrM15;
  const kind: MicroResult["kind"] = isRange ? (short ? "UTAD" : "Spring") : "sweep";
  const base = { extreme: ext, extremeTime: m1[e].time, sweptLevel: swept.v, validLevel: valid.v, kind };
  if (b < 0) return { detected: false, reason: "waiting_choch", ...base };
  const legs = countLegs(m1, e, b, a1 * 0.2);
  return {
    detected: true,
    reason: `${kind}_choch_m1`,
    ...base,
    chochTime: m1[b].time,
    chochClose: m1[b].close,
    breakLegs: legs,
    impulsive: legs >= 5,
  };
}

export interface RetestResult {
  detected: boolean;
  reason: string;
  fvgHigh?: number;
  fvgLow?: number;
  /** Retração da perna da quebra (0 = mínimo/máximo depois da quebra, 1 = extremo). */
  retrace?: number;
  legEnd?: number;
}

/**
 * Reteste: o preço voltou à FVG M1 deixada pela quebra, ou a 0,5–0,79 da perna extremo → fim.
 * Short: perna do máximo do UTAD até ao mínimo depois do CHoCH.
 */
export function findRetest(
  m1: Candle[],
  direction: Dir,
  extremeTime: number,
  chochTime: number,
  price: number,
  p: { fibMin?: number; fibMax?: number } = {}
): RetestResult {
  const short = direction === "bearish";
  const e = m1.findIndex((c) => c.time === extremeTime);
  const b = m1.findIndex((c) => c.time === chochTime);
  if (e < 0 || b < 0) return { detected: false, reason: "micro_bars_missing" };
  const ext = short ? m1[e].high : m1[e].low;
  let end = short ? Infinity : -Infinity;
  for (let i = e; i < m1.length; i++) end = short ? Math.min(end, m1[i].low) : Math.max(end, m1[i].high);
  const size = Math.abs(ext - end);
  if (size <= 0) return { detected: false, reason: "no_leg" };
  const r = short ? (price - end) / size : (end - price) / size;
  if (r >= 1) return { detected: false, reason: "beyond_extreme", retrace: r };

  // FVG da quebra: entre o extremo e 3 velas depois do CHoCH.
  let fvg: { hi: number; lo: number } | null = null;
  for (let i = e + 2; i <= Math.min(b + 3, m1.length - 1); i++) {
    const c0 = m1[i - 2];
    const c2 = m1[i];
    if (short && c0.low > c2.high) fvg = { hi: c0.low, lo: c2.high };
    if (!short && c0.high < c2.low) fvg = { hi: c2.low, lo: c0.high };
  }
  const inFvg = fvg != null && price <= fvg.hi && price >= fvg.lo;
  const inFib = r >= (p.fibMin ?? 0.5) && r <= (p.fibMax ?? 0.79);
  const out = { fvgHigh: fvg?.hi, fvgLow: fvg?.lo, retrace: r, legEnd: end };
  if (!inFvg && !inFib) return { detected: false, reason: r < (p.fibMin ?? 0.5) ? "waiting_retest" : "beyond_079", ...out };
  return { detected: true, reason: inFvg ? "retest_fvg_m1" : "retest_fib_m1", ...out };
}

/** Máximo e mínimo do dia UTC anterior (PDH / PDL) a partir de velas intradiárias. */
export function previousDayLevels(candles: Candle[], now: number): { pdh: number; pdl: number } | null {
  const day = Math.floor(now / 86_400_000);
  const prev = candles.filter((c) => Math.floor(c.time / 86_400_000) === day - 1);
  if (!prev.length) return null;
  return { pdh: Math.max(...prev.map((c) => c.high)), pdl: Math.min(...prev.map((c) => c.low)) };
}

export type Grade = "A" | "B" | "C";

/** Nota do setup: quantas das confluências do método estão presentes. */
export function gradeSetup(f: { zone: boolean; abc: boolean; wyckoff: boolean; impulsive: boolean; htfAligned: boolean }): {
  grade: Grade;
  points: number;
} {
  const points = [f.zone, f.abc, f.wyckoff, f.impulsive, f.htfAligned].filter(Boolean).length;
  return { grade: points >= 4 ? "A" : points >= 2 ? "B" : "C", points };
}

export const GRADE_RANK: Record<Grade, number> = { A: 3, B: 2, C: 1 };
