import { describe, expect, it } from "vitest";
import { classifyCorrection, detectWyckoff, readCorrection, zigzag, type SwingPoint } from "../detectors/patterns";
import type { Candle } from "../types";

/** Pontos alternados a partir de preços (o primeiro é o fim do impulso). */
function pts(prices: number[], lastConfirmed = true): SwingPoint[] {
  return prices.map((price, k) => ({
    i: k * 10,
    time: k * 600_000,
    price,
    type: k === 0 ? (prices[1] > prices[0] ? "L" : "H") : prices[k] > prices[k - 1] ? "H" : "L",
    confirmed: k < prices.length - 1 || lastConfirmed,
  }));
}

/** Velas M1 por segmentos lineares com uma ondulação pequena. */
function path(segments: [number, number][], start: number, volume: (up: boolean) => number = () => 100): Candle[] {
  const out: Candle[] = [];
  let p = start;
  let t = Date.UTC(2026, 6, 28);
  for (const [target, bars] of segments) {
    const from = p;
    for (let i = 1; i <= bars; i++) {
      const o = p;
      const c = from + ((target - from) * i) / bars + (i < bars ? 0.3 * Math.sin(i) : 0);
      out.push({ time: t, open: o, high: Math.max(o, c) + 0.2, low: Math.min(o, c) - 0.2, close: c, volume: volume(target > from) });
      p = c;
      t += 60_000;
    }
  }
  return out;
}

describe("correcções de Elliott", () => {
  // Impulso de baixa terminou em 100; a correcção sobe.
  it("zigue-zague simples, interrompido e estendido", () => {
    expect(classifyCorrection(pts([100, 110, 105, 115]), "bearish").type).toBe("zigzag_simples");
    expect(classifyCorrection(pts([100, 110, 104, 110.2]), "bearish").type).toBe("zigzag_interrompido");
    expect(classifyCorrection(pts([100, 110, 105, 121]), "bearish").type).toBe("zigzag_estendido");
  });

  it("flat regular, irregular (B além do início), corrida e interrompida", () => {
    expect(classifyCorrection(pts([100, 110, 100.5, 110.5]), "bearish").type).toBe("flat_regular");
    const irr = classifyCorrection(pts([100, 110, 97, 113]), "bearish");
    expect(irr.type).toBe("flat_irregular");
    expect(irr.journalLabel).toBe("Flat irregular (3-3-5, B>topo)");
    expect(irr.bRatio).toBeCloseTo(1.3);
    expect(classifyCorrection(pts([100, 110, 97, 104]), "bearish").type).toBe("flat_corrida");
    expect(classifyCorrection(pts([100, 110, 100.5, 106.5]), "bearish").type).toBe("flat_interrompida");
  });

  it("triângulos a-b-c-d-e", () => {
    // depois de um impulso de alta (correcção desce): a,c,e fundos; b,d topos
    expect(classifyCorrection(pts([120, 100, 118, 104, 113, 108]), "bullish").type).toBe("triangulo_simetrico");
    expect(classifyCorrection(pts([120, 100, 116, 104, 116.3, 108]), "bullish").type).toBe("triangulo_ascendente");
    expect(classifyCorrection(pts([120, 100, 118, 100.4, 112, 100.2]), "bullish").type).toBe("triangulo_descendente");
    expect(classifyCorrection(pts([120, 117, 121, 113, 123, 109]), "bullish").type).toBe("triangulo_expandido");
  });

  it("combinação W-X-Y quando a correcção anda de lado em 7 pernas", () => {
    expect(classifyCorrection(pts([100, 110, 104, 112, 106, 113, 105, 111]), "bearish").type).toBe("combinacao_wxy");
  });

  it("onda A / onda B em curso", () => {
    expect(classifyCorrection(pts([100, 110], false), "bearish").type).toBe("onda_a");
    expect(classifyCorrection(pts([100, 110, 103], false), "bearish").type).toBe("onda_b");
  });

  it("lê a correcção a partir das velas", () => {
    const c = path([[90, 30], [100, 20], [95, 15], [105, 20]], 120);
    const r = readCorrection(c, "bearish", c[29].time, 1);
    expect(r.legs).toBeGreaterThanOrEqual(3);
    expect(r.type).toMatch(/zigzag/);
  });

  it("zigzag alterna topos e fundos", () => {
    const z = zigzag(path([[110, 20], [104, 10], [115, 20]], 100), 3);
    for (let k = 1; k < z.length; k++) expect(z[k].type).not.toBe(z[k - 1].type);
  });
});

describe("esquemas de Wyckoff", () => {
  it("distribuição: BC, AR, UT, UTAD e SOW depois de uma subida", () => {
    const c = path(
      [
        [140, 80], // subida (efeito anterior)
        [128, 25], // AR
        [139, 25], // ST / UT
        [129, 25],
        [143, 20], // UTAD
        [131, 20],
        [120, 25], // SOW
      ],
      100,
      (up) => (up ? 80 : 140)
    );
    const w = detectWyckoff(c, { swingAtr: 2 });
    expect(w.detected).toBe(true);
    expect(w.schematic).toBe("distribuicao");
    expect(w.events.map((e) => e.name)).toContain("UTAD");
    expect(w.events.map((e) => e.name)).toContain("SOW");
    expect(["D", "E"]).toContain(w.phase);
    expect(w.bias).toBe("bearish");
  });

  it("acumulação com Spring e SOS depois de uma queda", () => {
    const c = path(
      [
        [100, 80], // queda
        [112, 25], // AR
        [101, 25], // ST
        [111, 25],
        [96, 20], // Spring
        [108, 20],
        [120, 25], // SOS
      ],
      140,
      (up) => (up ? 140 : 80)
    );
    const w = detectWyckoff(c, { swingAtr: 2 });
    expect(w.detected).toBe(true);
    expect(w.schematic).toBe("acumulacao");
    expect(w.events.map((e) => e.name)).toContain("Spring");
    expect(w.bias).toBe("bullish");
  });

  it("re-acumulação: range depois de subida com Spring", () => {
    const c = path(
      [
        [140, 80],
        [130, 25],
        [139, 25],
        [131, 25],
        [127, 20], // Spring
        [137, 20],
      ],
      100,
      (up) => (up ? 140 : 80)
    );
    const w = detectWyckoff(c, { swingAtr: 2 });
    expect(w.schematic).toBe("reacumulacao");
    expect(w.journalPhase).toBe("Re-Acumulação");
  });

  it("sem range não inventa esquema", () => {
    const c = path([[150, 200]], 100);
    expect(detectWyckoff(c).detected).toBe(false);
  });
});
