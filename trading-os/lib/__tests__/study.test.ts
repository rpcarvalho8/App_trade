import { describe, expect, it } from "vitest";
import {
  STUDY_PLAN, SEED_RESOURCES, STUDY_QUEUE, CALENDAR_MARK_START, studyDayFor, studyStreak, weekdayOf, isISODate,
  buildStudyPlan, calendarStudySection, mergeCalendarDescription, studyEmailSubject,
} from "@/lib/study";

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

describe("plano adaptativo no bloco de trading", () => {
  it("sem registos começa no primeiro tema, só em dias de semana", () => {
    const p = buildStudyPlan([], "2026-12-05", 5); // sábado
    expect(p.next.map((s) => s.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(p.next.map((s) => s.day.title)).toEqual(STUDY_QUEUE.slice(0, 5).map((d) => d.title));
    expect(p.missed).toEqual([]);
  });
  it("dia falhado: o tema passa para a sessão seguinte e fica marcado em atraso", () => {
    const p = buildStudyPlan([], "2026-12-08", 3); // segunda falhada
    expect(p.missed.map((m) => m.date)).toEqual(["2026-12-07"]);
    expect(p.next[0]).toMatchObject({ date: "2026-12-08", carriedOver: true });
    expect(p.next[0].day.title).toBe(STUDY_QUEUE[0].title);
    expect(p.next[1].carriedOver).toBe(false);
  });
  it("hoje feito: o plano começa amanhã com o tema seguinte", () => {
    const p = buildStudyPlan(["2026-12-07"], "2026-12-07", 2);
    expect(p.todayDone).toBe(true);
    expect(p.next[0].date).toBe("2026-12-08");
    expect(p.next[0].day.title).toBe(STUDY_QUEUE[1].title);
    expect(p.studied[0]).toEqual({ date: "2026-12-07", title: STUDY_QUEUE[0].title });
  });
  it("a fila volta ao início depois do último tema", () => {
    const done = Array.from({ length: STUDY_QUEUE.length }, (_, i) => `2026-11-${String(10 + i).padStart(2, "0")}`);
    const p = buildStudyPlan(done, "2026-12-15", 1);
    expect(p.next[0].day.title).toBe(STUDY_QUEUE[0].title);
  });
  it("a secção do calendário substitui-se sem apagar o resto da descrição", () => {
    const s = buildStudyPlan([], "2026-12-05", 1).next[0];
    const sec = calendarStudySection(s);
    const first = mergeCalendarDescription("Plano de trades no máximo 200 euros", sec);
    expect(first.endsWith("Plano de trades no máximo 200 euros")).toBe(true);
    const again = mergeCalendarDescription(first, sec.replace("Tema:", "Tema novo:"));
    expect(again.split(CALENDAR_MARK_START).length).toBe(2);
    expect(again).toContain("Tema novo:");
    expect(again.endsWith("Plano de trades no máximo 200 euros")).toBe(true);
  });
});

describe("e-mail de estudo", () => {
  it("assunto com a data, para a tarefa noturna encontrar", () => {
    expect(studyEmailSubject("2026-12-09", true)).toBe("Estudo feito 2026-12-09");
    expect(studyEmailSubject("2026-12-09", false)).toBe("Estudo desmarcado 2026-12-09");
  });
});
