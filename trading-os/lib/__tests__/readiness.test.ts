import { describe, expect, it } from "vitest";
import { computeReadiness, shiftDate, type WellnessDay } from "@/lib/readiness";

const TODAY = "2026-12-30";

/** 60 dias de base: HRV alterna 45/55 (média 50, dp 5), FC 55, sono 7 h. */
function base(n = 60): WellnessDay[] {
  return Array.from({ length: n }, (_, i) => ({
    id: shiftDate(TODAY, -(n - i)),
    hrv: i % 2 ? 55 : 45,
    restingHR: 55,
    sleepSecs: 7 * 3600,
  }));
}
const day = (x: Partial<WellnessDay>): WellnessDay => ({ id: TODAY, hrv: 50, restingHR: 55, sleepSecs: 7 * 3600, ...x });

describe("computeReadiness", () => {
  it("verde quando tudo está na base", () => {
    const r = computeReadiness([...base(), day({})], TODAY);
    expect(r.color).toBe("VERDE");
    expect(r.hrvBase).toBe(50);
    expect(r.hrvSd).toBe(5);
    expect(r.rhrBase).toBe(55);
  });

  it("sem HRV ou sem sono hoje: SEM_DADOS", () => {
    expect(computeReadiness([...base(), day({ hrv: null })], TODAY).color).toBe("SEM_DADOS");
    expect(computeReadiness([...base(), day({ sleepSecs: null })], TODAY).color).toBe("SEM_DADOS");
    expect(computeReadiness(base(), TODAY).color).toBe("SEM_DADOS");
  });

  it("menos de 20 valores na base: SEM_BASE (vazios ignorados, dias fora dos 60 não contam)", () => {
    expect(computeReadiness([...base(19), day({})], TODAY).color).toBe("SEM_BASE");
    const gaps = base().map((d, i) => (i % 4 ? { ...d, hrv: null } : d)); // 15 valores
    expect(computeReadiness([...gaps, day({})], TODAY).color).toBe("SEM_BASE");
    const old = base(100).slice(0, 40); // dias 61–100 atrás
    expect(computeReadiness([...old, day({})], TODAY).color).toBe("SEM_BASE");
  });

  it("HRV: amarelo abaixo de 1 dp, vermelho abaixo de 1,5 dp", () => {
    expect(computeReadiness([...base(), day({ hrv: 44 })], TODAY).color).toBe("AMARELO");
    expect(computeReadiness([...base(), day({ hrv: 42 })], TODAY).color).toBe("VERMELHO");
  });

  it("FC: amarelo a +4, vermelho a +7; FC em falta ignora só esse critério", () => {
    expect(computeReadiness([...base(), day({ restingHR: 59 })], TODAY).color).toBe("AMARELO");
    expect(computeReadiness([...base(), day({ restingHR: 62 })], TODAY).color).toBe("VERMELHO");
    const r = computeReadiness([...base(), day({ restingHR: null })], TODAY);
    expect(r.color).toBe("VERDE");
    expect(r.reasons.join(" ")).toMatch(/FC/);
  });

  it("sono: amarelo < 6 h, vermelho < 5 h", () => {
    expect(computeReadiness([...base(), day({ sleepSecs: 5.5 * 3600 })], TODAY).color).toBe("AMARELO");
    expect(computeReadiness([...base(), day({ sleepSecs: 4.9 * 3600 })], TODAY).color).toBe("VERMELHO");
  });

  it("média de 7 dias em queda dá amarelo (precisa de 4 valores)", () => {
    const b = base();
    // últimos 6 dias da base com HRV 45 → média 7d (com hoje 50) ≈ 45,7 < 50 − 3,75
    const drop = b.map((d, i) => (i >= b.length - 6 ? { ...d, hrv: 45 } : d));
    expect(computeReadiness([...drop, day({})], TODAY).color).toBe("AMARELO");
    // só 3 valores nos 7 dias (45, 45 e hoje 50): critério ignorado → verde
    const few = drop.map((d, i) => (i >= b.length - 6 && i < b.length - 2 ? { ...d, hrv: null } : d));
    expect(computeReadiness([...few, day({})], TODAY).color).toBe("VERDE");
  });

  it("3 amarelos dão vermelho", () => {
    const r = computeReadiness([...base(), day({ hrv: 44, restingHR: 59, sleepSecs: 5.5 * 3600 })], TODAY);
    expect(r.color).toBe("VERMELHO");
    expect(r.reasons).toHaveLength(3);
  });
});

describe("dados extra de saúde", () => {
  it("guarda só os campos preenchidos", async () => {
    const { extractExtra } = await import("@/lib/readiness");
    expect(extractExtra({ id: TODAY, sleepScore: 86, sleepQuality: 2, steps: 1371, stress: null, spO2: 0, comments: " ok " }))
      .toEqual({ sleepScore: 86, sleepQuality: 2, steps: 1371, comments: "ok" });
    expect(extractExtra(undefined)).toEqual({});
  });

  it("qualidade do sono 1–10: score do relógio, senão horas", async () => {
    const { sleepQuality10 } = await import("@/lib/readiness");
    expect(sleepQuality10(7.8, { sleepScore: 86 })).toBe(9);
    expect(sleepQuality10(7.2)).toBe(8);
    expect(sleepQuality10(5.5)).toBe(4);
    expect(sleepQuality10(4)).toBe(2);
    expect(sleepQuality10(null)).toBeNull();
  });
});
