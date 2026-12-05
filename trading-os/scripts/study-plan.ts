/**
 * Plano de estudo para o calendário (usado pela tarefa agendada que atualiza o bloco de trading).
 *
 *   npx tsx scripts/study-plan.ts [--today YYYY-MM-DD] [--count 5] [--done 2026-12-07,2026-12-08]
 *
 * Lê só o study_log da trading.db (ou usa --done, se dado) e imprime JSON com o plano e, para cada sessão,
 * a secção a pôr na descrição do evento «Trading: Preparação e Estudo (P1)». Não cria eventos.
 */
import path from "path";
import { createClient } from "@libsql/client";
import { buildStudyPlan, calendarStudySection, isISODate, TRADING_BLOCK } from "../lib/study";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

function lisbonToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
}

async function main() {
  const today = arg("today") ?? lisbonToday();
  if (!isISODate(today)) throw new Error("--today inválido (YYYY-MM-DD)");
  const count = Math.max(1, Math.min(10, Number(arg("count") ?? 5)));
  const doneArg = arg("done");
  let doneDates: string[] = [];
  if (doneArg !== undefined) {
    doneDates = doneArg.split(",").map((s) => s.trim()).filter(isISODate);
  } else try {
    const db = createClient({ url: `file:${path.join(__dirname, "..", "trading.db")}` });
    const r = await db.execute("SELECT date FROM study_log WHERE done = 1");
    doneDates = r.rows.map((x) => String(x.date));
  } catch {
    // Tabela ainda não existe (app não foi aberta depois da atualização): plano sem registos.
  }
  const plan = buildStudyPlan(doneDates, today, count);
  const out = {
    block: TRADING_BLOCK,
    today: plan.today,
    todayDone: plan.todayDone,
    missed: plan.missed,
    studied: plan.studied,
    sessions: plan.next.map((s) => ({
      date: s.date,
      weekday: s.weekdayLabel,
      title: s.day.title,
      asset: s.day.asset,
      carriedOver: s.carriedOver,
      descriptionSection: calendarStudySection(s, plan),
    })),
  };
  process.stdout.write(JSON.stringify(out, null, 2) + "\n");
}

main().catch((e) => { console.error(e?.message || e); process.exit(1); });
