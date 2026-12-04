import { describe, expect, it } from "vitest";
import { STUDY_PLAN, SEED_RESOURCES, studyDayFor, studyStreak, weekdayOf, isISODate } from "@/lib/study";

describe("plano de estudo", () => {
  it("tem um dia para cada dia da semana", () => {
    expect(new Set(STUDY_PLAN.map((d) => d.weekday)).size).toBe(7);
  });
  it("alterna XAUUSD (seg, qua, sex) e SOL (ter, qui, sáb)", () => {
    expect([1, 3, 5].map((w) => studyDayFor(w).asset)).toEqual(["XAUUSD", "XAUUSD", "XAUUSD"]);
    expect([2, 4, 6].map((w) => studyDayFor(w).asset)).toEqual(["SOLUSD", "SOLUSD", "SOLUSD"]);
  });
  it("weekdayOf não depende do fuso", () => {
    expect(weekdayOf("2026-12-04")).toBe(5); // sexta
    expect(weekdayOf("2026-12-06")).toBe(0); // domingo
  });
  it("valida datas", () => {
    expect(isISODate("2026-12-04")).toBe(true);
    expect(isISODate("2026-13-40")).toBe(false);
    expect(isISODate("ontem")).toBe(false);
  });
  it("sugestões só com links http(s) ou sem link", () => {
    for (const r of SEED_RESOURCES) expect(r.url === "" || /^https:\/\//.test(r.url)).toBe(true);
  });
});

describe("studyStreak", () => {
  it("conta dias seguidos até hoje", () => {
    expect(studyStreak(["2026-12-02", "2026-12-03", "2026-12-04"], "2026-12-04")).toBe(3);
  });
  it("se hoje ainda não está feito, mantém a sequência até ontem", () => {
    expect(studyStreak(["2026-12-02", "2026-12-03"], "2026-12-04")).toBe(2);
  });
  it("um dia falhado corta a sequência", () => {
    expect(studyStreak(["2026-12-01", "2026-12-03", "2026-12-04"], "2026-12-04")).toBe(2);
    expect(studyStreak(["2026-12-01"], "2026-12-04")).toBe(0);
  });
  it("atravessa mudança de mês", () => {
    expect(studyStreak(["2026-11-30", "2026-12-01"], "2026-12-01")).toBe(2);
  });
});
