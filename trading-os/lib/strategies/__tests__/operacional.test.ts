import { describe, expect, it } from "vitest";
import { aggregateCandles } from "@/lib/marketdata/ohlc-utils";
import { createEngineState, runStrategyCycle } from "../engine";
import { STRATEGY_XAUUSD_OPERACIONAL } from "../index";
import {
  countLegs,
  findImpulseLeg,
  findMicroStructure,
  findPoi,
  findRetest,
  gradeSetup,
  retracement,
} from "../detectors/operacional";
import type { Candle, EngineSignal, EngineState } from "../types";
import { patternFields } from "@/lib/signal-journal";

const MIN = 60_000;
const T0 = Date.UTC(2026, 6, 28, 0, 0); // terça-feira

/** Caminho de preço em M1: segmentos lineares com uma ondulação (para haver pivots). */
function path(segments: [target: number, bars: number, amp?: number][], start = 4110): Candle[] {
  const out: Candle[] = [];
  let p = start;
  let t = T0;
  for (const [target, bars, amp = 0.8] of segments) {
    const from = p;
    for (let i = 1; i <= bars; i++) {
      const o = p;
      const c = from + ((target - from) * i) / bars + (i < bars ? amp * Math.sin((i * 2 * Math.PI) / 6) : 0);
      out.push({ time: t, open: o, high: Math.max(o, c) + 0.3, low: Math.min(o, c) - 0.3, close: c, volume: 100 });
      p = c;
      t += MIN;
    }
  }
  return out;
}

/**
 * Short como o de 31/07: impulso M15 de 4125 → 4030, correcção ABC até ~0,55, micro-range no M1,
 * UTAD a 4088, CHoCH abaixo do fundo do range e reteste.
 */
const PHASES: [number, number, number?][] = [
  [4112, 300, 3], // contexto
  [4098, 120, 3], // fundo M15 (swing a quebrar)
  [4125, 120, 2], // origem do impulso
  [4098, 90, 2], // impulso de baixa (BOS)...
  [4050, 15, 0], // ...com deslocamento (FVG M15 na zona 0,5–0,79)
  [4030, 135, 2],
  [4070, 90, 2], // A
  [4056, 60, 2], // B
  [4080, 90, 1], // C → POI
  [4080, 40, 1.5], // micro-range
  [4088, 3, 0], // UTAD
  [4081, 3, 0],
  [4070, 8, 0], // CHoCH com corpo
  [4080, 6, 0], // reteste
  [4079, 4, 0],
];
const M1 = path(PHASES);
const endOf = (k: number) => PHASES.slice(0, k + 1).reduce((n, p) => n + p[1], 0);

function ctxAt(now: number) {
  const m1 = M1.filter((c) => c.time + MIN <= now);
  const price = m1[m1.length - 1].close;
  const M15 = aggregateCandles(m1, "M15");
  return {
    now,
    price,
    calendarClean: true,
    sessionOk: true,
    candlesByTf: { M1: m1, M15, H1: aggregateCandles(m1, "H1"), H4: aggregateCandles(m1, "H4") },
  };
}

describe("detectores do Operacional", () => {
  it("encontra o impulso M15 de baixa e a retração", () => {
    const ctx = ctxAt(T0 + endOf(8) * MIN);
    const leg = findImpulseLeg(ctx.candlesByTf.M15)!;
    expect(leg.direction).toBe("bearish");
    expect(leg.origin).toBeGreaterThan(4120);
    expect(leg.end).toBeLessThan(4032);
    expect(retracement(leg, ctx.price)).toBeGreaterThan(0.5);
  });

  it("POI em premium com correcção ABC", () => {
    const ctx = ctxAt(T0 + endOf(8) * MIN);
    const poi = findPoi(ctx.candlesByTf.M15, ctx.price);
    expect(poi.detected).toBe(true);
    expect(poi.leg!.direction).toBe("bearish");
    expect(poi.abc).toBe(true);
  });

  it("antes de 0,5 ainda não há POI", () => {
    const ctx = ctxAt(T0 + endOf(6) * MIN);
    expect(findPoi(ctx.candlesByTf.M15, ctx.price).reason).toBe("not_in_premium_discount_yet");
  });

  it("UTAD do micro-range + CHoCH do último fundo válido", () => {
    const ctx = ctxAt(T0 + endOf(12) * MIN);
    const since = T0 + endOf(8) * MIN;
    const r = findMicroStructure(ctx.candlesByTf.M1, "bearish", since, { atrM15: 10 });
    expect(r.detected).toBe(true);
    expect(r.kind).toBe("UTAD");
    expect(r.extreme).toBeGreaterThan(4087);
    expect(r.validLevel).toBeLessThan(4081);
  });

  it("sem fecho para lá do fundo válido fica à espera do CHoCH", () => {
    const ctx = ctxAt(T0 + endOf(11) * MIN);
    const r = findMicroStructure(ctx.candlesByTf.M1, "bearish", T0 + endOf(8) * MIN, { atrM15: 10 });
    expect(r.detected).toBe(false);
    expect(r.reason).toBe("waiting_choch");
  });

  it("reteste a 0,5–0,79 da perna da quebra", () => {
    const ctx = ctxAt(T0 + endOf(13) * MIN);
    const m = findMicroStructure(ctx.candlesByTf.M1, "bearish", T0 + endOf(8) * MIN, { atrM15: 10 });
    const r = findRetest(ctx.candlesByTf.M1, "bearish", m.extremeTime!, m.chochTime!, 4080);
    expect(r.detected).toBe(true);
    expect(findRetest(ctx.candlesByTf.M1, "bearish", m.extremeTime!, m.chochTime!, 4071).reason).toBe("waiting_retest");
    expect(findRetest(ctx.candlesByTf.M1, "bearish", m.extremeTime!, m.chochTime!, 4090).reason).toBe("beyond_extreme");
  });

  it("conta pernas: impulso em 5, correcção em 3", () => {
    const five = path([[4010, 5, 0], [4006, 3, 0], [4016, 5, 0], [4012, 3, 0], [4022, 5, 0]], 4000);
    expect(countLegs(five, 0, five.length - 1)).toBe(5);
    const three = path([[4010, 5, 0], [4005, 4, 0], [4015, 5, 0]], 4000);
    expect(countLegs(three, 0, three.length - 1)).toBe(3);
  });

  it("nota do setup", () => {
    expect(gradeSetup({ zone: true, abc: true, wyckoff: true, impulsive: true, htfAligned: false }).grade).toBe("A");
    expect(gradeSetup({ zone: false, abc: true, wyckoff: true, impulsive: false, htfAligned: false }).grade).toBe("B");
    expect(gradeSetup({ zone: false, abc: false, wyckoff: false, impulsive: false, htfAligned: true }).grade).toBe("C");
  });
});

describe("Operacional XAUUSD no motor", () => {
  /** Corre o motor minuto a minuto, como o runner com M1 ligado. */
  function run(until: number) {
    let st: EngineState = createEngineState(STRATEGY_XAUUSD_OPERACIONAL.id);
    let signal: EngineSignal | null = null;
    const reasons: string[] = [];
    for (let now = T0 + endOf(7) * MIN + 1000; now <= until && !signal; now += MIN) {
      const r = runStrategyCycle(STRATEGY_XAUUSD_OPERACIONAL, st, ctxAt(now));
      st = r.state;
      signal = r.signal;
      const last = r.evaluations[r.evaluations.length - 1];
      if (last?.reason) reasons.push(last.reason);
    }
    return { st, signal, reasons };
  }

  it("POI → UTAD + CHoCH → reteste dá um short com SL além do UTAD e TP na liquidez M15", () => {
    const { signal, reasons } = run(T0 + M1.length * MIN + MIN);
    expect(signal, reasons.slice(-15).join(",")).toBeTruthy();
    const s = signal!;
    expect(s.direction).toBe("short");
    expect(s.stopLoss!).toBeGreaterThan(4088);
    expect(s.takeProfit!).toBeLessThan(s.entry!);
    expect(s.rr).toBeGreaterThanOrEqual(3);
    expect(s.confirmedSteps.map((c) => c.type)).toEqual([
      "calendar_clean",
      "poi_premium_discount",
      "micro_structure",
      "fvg_retest",
    ]);
    const micro = s.confirmedSteps[2].details;
    expect(micro.kind).toBe("UTAD");
    expect(["A", "B"]).toContain(micro.grade);
    // SL além do UTAD, entrada no reteste (não na vela da quebra), TP no extremo do impulso M15.
    expect(s.audit.retest_m1.details.drawSource).toBe("impulse_extreme");
    // Elliott: a correcção até ao POI (A 4070, B 4056, C 4080) é lida e vai para o journal.
    const poi = s.confirmedSteps[1].details;
    expect(String(poi.elliott)).toMatch(/zigzag|flat/);
    const fields = patternFields(s);
    expect(fields.elliott_wave).toBeTruthy();
    expect(fields.htf_bias).toBe("Bearish");
  });

  it("antes do CHoCH não há sinal, só o POI armado", () => {
    const { signal, st } = run(T0 + endOf(11) * MIN);
    expect(signal).toBeNull();
    expect(st.poi?.direction).toBe("bearish");
    expect(st.confirmed.map((c) => c.type)).toEqual(["calendar_clean", "poi_premium_discount"]);
  });

  it("uma M15 a fechar acima da origem do impulso mata o POI", () => {
    let st: EngineState = createEngineState(STRATEGY_XAUUSD_OPERACIONAL.id);
    const ctx = ctxAt(T0 + endOf(9) * MIN);
    st = runStrategyCycle(STRATEGY_XAUUSD_OPERACIONAL, st, ctx).state;
    expect(st.poi).toBeTruthy();
    const m15 = [...ctx.candlesByTf.M15];
    const last = m15[m15.length - 1];
    m15.push({ ...last, time: last.time + 15 * MIN, open: 4100, high: 4140, low: 4099, close: 4135 });
    const r = runStrategyCycle(STRATEGY_XAUUSD_OPERACIONAL, st, {
      ...ctx,
      now: last.time + 31 * MIN,
      candlesByTf: { ...ctx.candlesByTf, M15: m15 },
    });
    expect(r.evaluations[0].reason).toBe("poi_invalidated");
    expect(r.state.poi).toBeUndefined();
  });
});
