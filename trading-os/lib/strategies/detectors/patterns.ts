/**
 * Padrões de Elliott (correcções) e de Wyckoff (esquemas de range) sobre velas FECHADAS.
 *
 * Heurísticas determinísticas, não uma contagem "verdadeira": servem para dar contexto e nota aos
 * sinais e para preencher o journal com o mesmo vocabulário que usas (Flat irregular, Re-Distribuição…).
 * Uma leitura ambígua fica marcada como tal em vez de forçar um rótulo.
 */
import type { Candle } from "../types";
import { atr } from "./htfZones";

export type Dir = "bullish" | "bearish";

export interface SwingPoint {
  i: number;
  time: number;
  price: number;
  type: "H" | "L";
  /** false = extremo ainda em curso (o preço ainda não reverteu o limiar). */
  confirmed: boolean;
}

/**
 * Zigzag por limiar: um topo/fundo só fica confirmado quando o preço reverte `threshold` a partir dele.
 * O último ponto é o extremo em curso (confirmed = false).
 */
export function zigzag(candles: Candle[], threshold: number): SwingPoint[] {
  if (!candles || candles.length < 2 || !(threshold > 0)) return [];
  const pts: SwingPoint[] = [];
  let dir: "up" | "down" | null = null;
  let hiI = 0;
  let loI = 0;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (c.high > candles[hiI].high) hiI = i;
    if (c.low < candles[loI].low) loI = i;
    if (dir === null) {
      if (candles[hiI].high - candles[loI].low >= threshold) {
        dir = hiI > loI ? "up" : "down";
        const first = dir === "up" ? loI : hiI;
        pts.push(mk(candles, first, dir === "up" ? "L" : "H", true));
        if (dir === "up") loI = hiI;
        else hiI = loI;
      }
      continue;
    }
    if (dir === "up") {
      if (c.high >= candles[hiI].high) hiI = i;
      if (candles[hiI].high - c.low >= threshold && i > hiI) {
        pts.push(mk(candles, hiI, "H", true));
        dir = "down";
        loI = i;
      }
    } else {
      if (c.low <= candles[loI].low) loI = i;
      if (c.high - candles[loI].low >= threshold && i > loI) {
        pts.push(mk(candles, loI, "L", true));
        dir = "up";
        hiI = i;
      }
    }
  }
  if (dir === "up") pts.push(mk(candles, hiI, "H", false));
  if (dir === "down") pts.push(mk(candles, loI, "L", false));
  return pts;
}

function mk(c: Candle[], i: number, type: "H" | "L", confirmed: boolean): SwingPoint {
  return { i, time: c[i].time, price: type === "H" ? c[i].high : c[i].low, type, confirmed };
}

// ───────────────────────────── Elliott ─────────────────────────────

export type CorrectionType =
  | "zigzag_simples"
  | "zigzag_interrompido"
  | "zigzag_estendido"
  | "flat_regular"
  | "flat_irregular"
  | "flat_corrida"
  | "flat_interrompida"
  | "triangulo_ascendente"
  | "triangulo_descendente"
  | "triangulo_simetrico"
  | "triangulo_expandido"
  | "combinacao_wxy"
  | "onda_a"
  | "onda_b"
  | "indefinida";

export interface CorrectionReading {
  type: CorrectionType;
  /** Texto curto para alertas. */
  label: string;
  /** Rótulo do journal (lista Onda/Padrão de Elliott). */
  journalLabel: string;
  legs: number;
  /** B / A (retração da onda B face à A). */
  bRatio: number | null;
  /** C / A. */
  cRatio: number | null;
  /** A correcção tem as pernas todas (ABC, ABCDE ou WXY). */
  complete: boolean;
  /** Pontos rotulados (A, B, C…). */
  points: { label: string; time: number; price: number }[];
}

const LABELS: Record<CorrectionType, [string, string]> = {
  zigzag_simples: ["Zigue-zague simples (C≈A)", "Zigue-Zague simples ABC (5-3-5)"],
  zigzag_interrompido: ["Zigue-zague interrompido (C≈61,8% A)", "Zigue-Zague simples ABC (5-3-5)"],
  zigzag_estendido: ["Zigue-zague estendido (C≈161,8% A)", "Zigue-Zague simples ABC (5-3-5)"],
  flat_regular: ["Flat regular (3-3-5)", "Flat regular (3-3-5)"],
  flat_irregular: ["Flat irregular (B>início, C além de A)", "Flat irregular (3-3-5, B>topo)"],
  flat_corrida: ["Flat corrida (B>início, C curta)", "Flat irregular (3-3-5, B>topo)"],
  flat_interrompida: ["Flat interrompida (C≈61,8% A)", "Flat interrompida (C=61.8% A)"],
  triangulo_ascendente: ["Triângulo ascendente (a-b-c-d-e)", "Triângulo ascendente (3-3-3-3-3)"],
  triangulo_descendente: ["Triângulo descendente (a-b-c-d-e)", "Triângulo descendente (3-3-3-3-3)"],
  triangulo_simetrico: ["Triângulo simétrico (a-b-c-d-e)", "Triângulo simétrico (3-3-3-3-3)"],
  triangulo_expandido: ["Triângulo expandido (a-b-c-d-e)", "Triângulo simétrico (3-3-3-3-3)"],
  combinacao_wxy: ["Combinação W-X-Y", "Onda C (correção — forte)"],
  onda_a: ["Onda A em curso", "Onda A (correção)"],
  onda_b: ["Onda B em curso", "Onda B (correção — armadilha)"],
  indefinida: ["Correcção sem padrão claro", ""],
};

const reading = (
  type: CorrectionType,
  pts: SwingPoint[],
  names: string[],
  extra: Partial<CorrectionReading> = {}
): CorrectionReading => ({
  type,
  label: LABELS[type][0],
  journalLabel: LABELS[type][1],
  legs: pts.length - 1,
  bRatio: null,
  cRatio: null,
  complete: false,
  points: pts.slice(1, names.length + 1).map((p, k) => ({ label: names[k], time: p.time, price: p.price })),
  ...extra,
});

/**
 * Classifica a correcção de um impulso. `pts[0]` é o fim do impulso; os seguintes alternam.
 * `impulse` = direcção do impulso corrigido (bearish → a correcção sobe).
 */
export function classifyCorrection(pts: SwingPoint[], impulse: Dir): CorrectionReading {
  const n = pts.length - 1;
  if (n < 1) return reading("indefinida", pts, []);
  const s = impulse === "bearish" ? 1 : -1;
  const mv = (k: number) => s * (pts[k].price - pts[k - 1].price) * (k % 2 === 1 ? 1 : -1); // >0 se a perna vai no sentido esperado
  const len = (k: number) => Math.abs(pts[k].price - pts[k - 1].price);
  const A = len(1);
  if (n === 1) return reading("onda_a", pts, ["A"]);
  const bRatio = len(2) / A;
  if (n === 2) return reading("onda_b", pts, ["A", "B"], { bRatio });

  // Triângulo: 5 pernas a-b-c-d-e, cada uma dentro da anterior (contrai) ou maior (expande).
  if (n >= 5) {
    const w = pts.slice(pts.length - 6); // últimas 5 pernas
    const legs = [1, 2, 3, 4, 5].map((k) => Math.abs(w[k].price - w[k - 1].price));
    const contracting = legs.every((l, k) => k === 0 || l <= legs[k - 1] * 1.05);
    const expanding = legs.every((l, k) => k === 0 || l >= legs[k - 1] * 0.95);
    if (contracting || expanding) {
      const tol = legs[0] * 0.12;
      // Lados: pontos a, c, e (1, 3, 5) e b, d (2, 4) do triângulo.
      const sideACE = w[5].price - w[1].price;
      const sideBD = w[4].price - w[2].price;
      const ace = w[1].type; // H ou L
      const upper = ace === "H" ? sideACE : sideBD;
      const lower = ace === "H" ? sideBD : sideACE;
      const flat = (d: number) => Math.abs(d) <= tol;
      let type: CorrectionType = "triangulo_simetrico";
      if (expanding && !contracting) type = "triangulo_expandido";
      else if (flat(upper) && lower > 0) type = "triangulo_ascendente";
      else if (flat(lower) && upper < 0) type = "triangulo_descendente";
      else if (upper < 0 && lower > 0) type = "triangulo_simetrico";
      else type = "indefinida";
      if (type !== "indefinida") {
        return {
          ...reading(type, [w[0], ...w.slice(1)], ["a", "b", "c", "d", "e"]),
          legs: n,
          complete: w[5].confirmed,
        };
      }
    }
  }

  // Combinação W-X-Y: 7+ pernas que não formam triângulo (duas correcções ligadas por uma X).
  if (n >= 7) {
    return { ...reading("combinacao_wxy", pts, ["W", "", "", "X", "", "", "Y"]), legs: n, complete: n === 7 && pts[7].confirmed };
  }

  // ABC (as primeiras três pernas da correcção).
  const C = len(3);
  const cRatio = C / A;
  const names = ["A", "B", "C"];
  const complete = n > 3 || pts[3].confirmed;
  const ok = mv(1) > 0;
  if (!ok) return { ...reading("indefinida", pts, names), bRatio, cRatio };
  let type: CorrectionType;
  if (bRatio >= 0.9) {
    if (bRatio > 1.05) type = cRatio < 0.9 ? "flat_corrida" : "flat_irregular";
    else type = cRatio < 0.8 ? "flat_interrompida" : "flat_regular";
  } else {
    type = cRatio < 0.8 ? "zigzag_interrompido" : cRatio >= 1.38 ? "zigzag_estendido" : "zigzag_simples";
  }
  return { ...reading(type, pts, names), legs: n, bRatio, cRatio, complete };
}

/** Leitura de Elliott da correcção desde o fim do impulso (velas desse TF). */
export function readCorrection(candles: Candle[], impulse: Dir, impulseEndTime: number, thresholdAtr = 1): CorrectionReading {
  const from = candles.findIndex((c) => c.time >= impulseEndTime);
  if (from < 0) return classifyCorrection([], impulse);
  const seg = candles.slice(from);
  const a = atr(candles, 14) || 0;
  const pts = zigzag(seg, Math.max(a * thresholdAtr, 1e-9)).map((p) => ({ ...p, i: p.i + from }));
  // O zigzag tem de começar no fim do impulso (um fundo para impulso de baixa).
  const startType = impulse === "bearish" ? "L" : "H";
  const start = pts.findIndex((p) => p.type === startType);
  if (start < 0) return classifyCorrection([], impulse);
  const head: SwingPoint = {
    i: from,
    time: seg[0].time,
    price: impulse === "bearish" ? Math.min(seg[0].low, pts[start].price) : Math.max(seg[0].high, pts[start].price),
    type: startType,
    confirmed: true,
  };
  return classifyCorrection([head, ...pts.slice(start + 1)], impulse);
}

// ───────────────────────────── Wyckoff ─────────────────────────────

export type WyckoffSchematic = "acumulacao" | "reacumulacao" | "distribuicao" | "redistribuicao" | "indefinido";
export type WyckoffPhase = "A" | "B" | "C" | "D" | "E";

export interface WyckoffEvent {
  name: string;
  time: number;
  price: number;
}

export interface WyckoffReading {
  detected: boolean;
  reason: string;
  schematic?: WyckoffSchematic;
  phase?: WyckoffPhase;
  /** Direcção que o esquema prepara (acumulação/reacumulação = alta). */
  bias?: Dir | "neutral";
  support?: number;
  resistance?: number;
  /** Range inclinado (topos/fundos a descer ou a subir). */
  inclined?: "ascendente" | "descendente" | null;
  /** Spring/Shakeout (acumulação) ou UTAD (distribuição). */
  phaseCEvent?: "Spring" | "UTAD" | null;
  events: WyckoffEvent[];
  /** Texto curto: "Re-Distribuição · Fase C (UTAD)". */
  label: string;
  /** Rótulo do journal (Fase Wyckoff). */
  journalPhase: string;
  /** Evento mais recente, no vocabulário do journal. */
  journalEvent: string;
}

export interface WyckoffParams {
  /** Limiar do zigzag, em ATR. */
  swingAtr?: number;
  /** Movimento mínimo antes do clímax (o "efeito" anterior), em ATR. */
  trendAtr?: number;
  /** Quanto um evento pode ultrapassar o range e ainda contar como Spring/UTAD, em fracção da altura. */
  overshoot?: number;
}

const SCHEMATIC_TEXT: Record<WyckoffSchematic, string> = {
  acumulacao: "Acumulação",
  reacumulacao: "Re-Acumulação",
  distribuicao: "Distribuição",
  redistribuicao: "Re-Distribuição",
  indefinido: "Range (Fase B, sem leitura)",
};

/**
 * Procura o range de Wyckoff mais recente: clímax depois de um movimento forte (SC/BC), reacção
 * automática (AR) que marca o outro lado, testes dentro do range, e a saída (Spring/UTAD → SOS/SOW).
 *
 * Acumulação vs Re-distribuição (depois de queda) e Re-acumulação vs Distribuição (depois de subida)
 * decidem-se pela evidência: Spring/SOS/fundos a subir/volume nas subidas → alta; UTAD/SOW/topos a
 * descer/volume nas descidas → baixa. Sem evidência fica "indefinido" (Fase B: não se opera o rompimento).
 */
export function detectWyckoff(candles: Candle[], p: WyckoffParams = {}): WyckoffReading {
  const none = (reason: string): WyckoffReading => ({ detected: false, reason, events: [], label: "", journalPhase: "", journalEvent: "" });
  if (!candles || candles.length < 30) return none("insufficient_candles");
  const a = atr(candles, 14);
  if (!(a > 0)) return none("no_atr");
  const pts = zigzag(candles, a * (p.swingAtr ?? 1.5));
  if (pts.length < 5) return none("few_swings");
  const trendMin = a * (p.trendAtr ?? 4);
  const over = p.overshoot ?? 0.35;

  // Clímax mais antigo cujo range contém tudo o que veio depois (salvo a saída final).
  for (let s = 1; s <= pts.length - 4; s++) {
    const climax = pts[s];
    const ar = pts[s + 1];
    // Efeito anterior: do extremo oposto nas 3 pernas antes até ao clímax.
    const prev = pts.slice(Math.max(0, s - 3), s);
    const trendStart = climax.type === "L" ? Math.max(...prev.map((x) => x.price)) : Math.min(...prev.map((x) => x.price));
    if (!prev.length || Math.abs(climax.price - trendStart) < trendMin) continue;
    const support = Math.min(climax.price, ar.price);
    const resistance = Math.max(climax.price, ar.price);
    const h = resistance - support;
    if (h <= 0 || h > Math.abs(climax.price - trendStart) * 1.2) continue;
    const later = pts.slice(s + 2);
    // Pontos dentro do range (com tolerância para Spring/UTAD); o último pode ser a saída.
    const inside = (x: SwingPoint) => x.price <= resistance + h * over && x.price >= support - h * over;
    const body = later.slice(0, -1);
    if (!body.every(inside)) continue;
    if (later.length < 2) continue;
    return readRange(candles, pts, s, support, resistance, h, over);
  }
  return none("no_range");
}

function readRange(
  candles: Candle[],
  pts: SwingPoint[],
  s: number,
  support: number,
  resistance: number,
  h: number,
  over: number
): WyckoffReading {
  const climax = pts[s];
  const priorUp = climax.type === "H";
  const events: WyckoffEvent[] = [];
  const ev = (name: string, x: { time: number; price: number }) => events.push({ name, time: x.time, price: x.price });
  ev(priorUp ? "BC" : "SC", climax);
  ev("AR", pts[s + 1]);
  const tol = h * 0.1;
  let spring: SwingPoint | null = null;
  let utad: SwingPoint | null = null;
  let sos: number | null = null;
  let sow: number | null = null;
  const later = pts.slice(s + 2);
  for (const x of later) {
    if (x.type === "L") {
      if (x.price < support - tol && x.price >= support - h * over) {
        spring = x;
        ev("Spring", x);
      } else if (spring && x.time > spring.time && x.price >= spring.price) ev("Test de Spring", x);
      else if (Math.abs(x.price - support) <= tol * 2) ev(priorUp ? "mSOW" : "ST", x);
      else if (sos != null && x.price > (support + resistance) / 2) ev("LPS", x);
      else if (utad || sow != null) ev("LPSY", x);
    } else {
      if (x.price > resistance + tol && x.price <= resistance + h * over) {
        utad = x;
        ev(priorUp ? "UTAD" : "UT", x);
      } else if (utad && x.time > utad.time && x.price <= utad.price) ev("Test de UTAD", x);
      else if (Math.abs(x.price - resistance) <= tol * 2) ev(priorUp ? "UT" : "UA", x);
      else if (sow != null) ev("LPSY", x);
    }
  }
  // Saídas por fecho (SOS acima da resistência / SOW abaixo do suporte) depois do AR.
  const startI = pts[s + 1].i;
  for (let i = startI + 1; i < candles.length; i++) {
    const c = candles[i];
    if (sos == null && c.close > resistance + tol) {
      sos = i;
      ev("SOS", { time: c.time, price: c.close });
    }
    if (sow == null && c.close < support - tol && !(spring && Math.abs(c.time - spring.time) < 1)) {
      // Um fecho abaixo que volta para dentro é Spring, não SOW: só conta se o fecho seguinte também ficar abaixo.
      const next = candles[i + 1];
      if (!next || next.close < support - tol) {
        sow = i;
        ev("SOW", { time: c.time, price: c.close });
      }
    }
  }
  events.sort((x, y) => x.time - y.time);
  // UT de uma acumulação não é UTAD (nome já tratado). Spring numa distribuição = "mSOW" largo: mantém Spring.

  // Inclinação: regressão dos fundos e topos dentro do range.
  const lows = later.filter((x) => x.type === "L");
  const highs = later.filter((x) => x.type === "H");
  const slope = (xs: SwingPoint[]) => (xs.length >= 2 ? (xs[xs.length - 1].price - xs[0].price) / h : 0);
  const sl = slope(lows);
  const sh = slope(highs);
  const inclined = sl > 0.5 && sh > 0.3 ? "ascendente" : sl < -0.3 && sh < -0.5 ? "descendente" : null;

  // Volume: subidas vs descidas dentro do range.
  const legVol = (up: boolean) => {
    let v = 0;
    let n = 0;
    const seq = [pts[s], ...pts.slice(s + 1)];
    for (let k = 1; k < seq.length; k++) {
      if ((seq[k].price > seq[k - 1].price) !== up) continue;
      for (let i = seq[k - 1].i + 1; i <= seq[k].i; i++) {
        v += candles[i].volume;
        n++;
      }
    }
    return n ? v / n : 0;
  };
  const vUp = legVol(true);
  const vDown = legVol(false);

  let bull = 0;
  let bear = 0;
  if (spring) bull += 2;
  if (sos != null) bull += 2;
  if (utad && priorUp) bear += 2;
  if (sow != null) bear += 2;
  if (sl > 0.2) bull += 1;
  if (sh < -0.2) bear += 1;
  if (vUp > vDown * 1.15) bull += 1;
  if (vDown > vUp * 1.15) bear += 1;
  let schematic: WyckoffSchematic = "indefinido";
  if (bull > bear) schematic = priorUp ? "reacumulacao" : "acumulacao";
  else if (bear > bull) schematic = priorUp ? "distribuicao" : "redistribuicao";

  const lastClose = candles[candles.length - 1].close;
  const outside = lastClose > resistance + h || lastClose < support - h;
  let phase: WyckoffPhase = later.length <= 1 ? "A" : "B";
  const cEvent = bull > bear ? spring : bear > bull ? utad : null;
  if (cEvent) phase = "C";
  if ((bull > bear && sos != null) || (bear > bull && sow != null)) phase = "D";
  if (phase === "D" && outside) phase = "E";

  const bullish = schematic === "acumulacao" || schematic === "reacumulacao";
  const bias: Dir | "neutral" = schematic === "indefinido" ? "neutral" : bullish ? "bullish" : "bearish";
  const phaseCEvent: WyckoffReading["phaseCEvent"] = cEvent ? (bullish ? "Spring" : "UTAD") : null;
  const name = SCHEMATIC_TEXT[schematic];
  const variant = [inclined ? `inclinada ${inclined}` : null, phase === "D" && !phaseCEvent ? (bullish ? "sem Spring" : "sem UTAD") : null]
    .filter(Boolean)
    .join(", ");
  const label = `${name} · Fase ${phase}${phaseCEvent && phase === "C" ? ` (${phaseCEvent})` : ""}${variant ? ` · ${variant}` : ""}`;
  return {
    detected: true,
    reason: `${schematic}_fase_${phase}`,
    schematic,
    phase,
    bias,
    support,
    resistance,
    inclined,
    phaseCEvent,
    events,
    label,
    journalPhase: journalPhase(schematic, phase),
    journalEvent: journalEvent(events[events.length - 1]?.name),
  };
}

function journalPhase(s: WyckoffSchematic, phase: WyckoffPhase): string {
  if (s === "reacumulacao") return "Re-Acumulação";
  if (s === "redistribuicao") return "Re-Distribuição";
  if (s === "indefinido") return "";
  const base = s === "acumulacao" ? "Acumulação" : "Distribuição";
  if (phase === "C") return `${base} Fase C (${s === "acumulacao" ? "Spring" : "UTAD"})`;
  return `${base} Fase ${phase}`;
}

function journalEvent(name: string | undefined): string {
  const map: Record<string, string> = {
    SC: "SC (Selling Climax)",
    BC: "BC (Buying Climax)",
    AR: "AR (Auto Rally)",
    ST: "ST (Secondary Test)",
    UA: "UA (Upthrust Action)",
    UT: "UA (Upthrust Action)",
    mSOW: "mSOW (minor SOW)",
    SOS: "SOS (Sign of Strength)",
    SOW: "SOW (Sign of Weakness)",
    LPS: "LPS (Last Point of Support)",
    LPSY: "LPSY (Last Point of Supply)",
  };
  if (!name) return "";
  return map[name] ?? name;
}
