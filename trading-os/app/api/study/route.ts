import { NextRequest, NextResponse } from "next/server";
import { initDB, db } from "@/lib/db";
import { buildStudyPlan, isISODate, studyStreak, studyEmailSubject } from "@/lib/study";
import { sendAlertEmail } from "@/lib/alert-email";

/**
 * GET ?today=YYYY-MM-DD (data local do browser) → registo de hoje, sequência, últimos 14 dias
 * a última trade fechada (para os 5 min de «rever trade anterior») e o plano adaptativo
 * das próximas sessões dentro do bloco de trading.
 */
export async function GET(req: NextRequest) {
  await initDB();
  const today = new URL(req.url).searchParams.get("today");
  if (!isISODate(today)) return NextResponse.json({ error: "Parâmetro today inválido (YYYY-MM-DD)." }, { status: 400 });

  const [log, last, offPlan] = await Promise.all([
    db.execute({ sql: "SELECT date, done, note FROM study_log WHERE date <= ? ORDER BY date DESC LIMIT 400", args: [today] }),
    db.execute(
      `SELECT id, date, pair, direction, setup, pnl, outcome, followed_plan, lesson
         FROM trades WHERE outcome NOT IN ('PENDING','RUNNING') ORDER BY date DESC, id DESC LIMIT 1`
    ),
    db.execute({
      sql: `SELECT COUNT(*) AS n FROM trades
             WHERE outcome NOT IN ('PENDING','RUNNING') AND COALESCE(followed_plan,1)=0 AND date >= date(?, '-6 days')`,
      args: [today],
    }),
  ]);

  const rows = log.rows.map((r) => ({ date: String(r.date), done: Number(r.done) === 1, note: String(r.note ?? "") }));
  const doneDates = rows.filter((r) => r.done).map((r) => r.date);
  const todayRow = rows.find((r) => r.date === today) ?? { date: today, done: false, note: "" };

  return NextResponse.json({
    today: todayRow,
    streak: studyStreak(doneDates, today),
    totalDone: doneDates.length,
    recent: rows.slice(0, 14),
    lastTrade: last.rows[0] ?? null,
    offPlanLast7: Number(offPlan.rows[0]?.n ?? 0),
    plan: buildStudyPlan(doneDates, today, 5),
  });
}

/** POST { date, done?, note? } → grava o registo do dia (upsert). */
export async function POST(req: NextRequest) {
  await initDB();
  const body = await req.json().catch(() => null);
  const date = body?.date;
  if (!isISODate(date)) return NextResponse.json({ error: "Data inválida (YYYY-MM-DD)." }, { status: 400 });
  const done = body.done === undefined ? null : body.done ? 1 : 0;
  const note = body.note === undefined ? null : String(body.note).slice(0, 2000);

  await db.execute({
    sql: `INSERT INTO study_log (date, done, note, updated_at) VALUES (?, COALESCE(?,0), COALESCE(?,''), datetime('now'))
          ON CONFLICT(date) DO UPDATE SET
            done = COALESCE(?, done), note = COALESCE(?, note), updated_at = datetime('now')`,
    args: [date, done, note, done, note],
  });
  // Aviso por e-mail quando o dia é marcado/desmarcado: a atualização noturna do calendário lê-o no Gmail.
  // Destino: STUDY_EMAIL_TO (caixa que a tarefa noturna lê) ou, se faltar, ALERT_EMAIL_TO.
  if (done !== null) {
    sendAlertEmail(studyEmailSubject(date, done === 1), `Estudo ${done === 1 ? "feito" : "desmarcado"}: ${date}\nNota: ${note ?? ""}`,
      process.env.STUDY_EMAIL_TO)
      .catch((e) => console.warn("[study] e-mail não enviado:", e?.message || e));
  }
  return NextResponse.json({ ok: true });
}
