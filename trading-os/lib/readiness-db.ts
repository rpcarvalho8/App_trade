/**
 * Prontidão do dia no servidor: lê o wellness do Intervals.icu, calcula a cor (lib/readiness.ts)
 * e guarda-a em `readiness_days`, para cada trade gravar a cor do seu dia.
 * A chave do Intervals.icu (INTERVALS_API_KEY) só existe no servidor; o cliente nunca a vê.
 */
import { db, initDB } from "@/lib/db";
import { computeReadiness, shiftDate, type Readiness, type ReadinessColor, type WellnessDay } from "@/lib/readiness";

export type ReadinessResult =
  | (Readiness & { status: "ok"; updatedAt: string; stale?: boolean; error?: string })
  | { status: "sem_configuracao"; date: string }
  | { status: "erro"; date: string; error: string };

/** Volta a pedir ao Intervals.icu no máximo de 30 em 30 min (o sono/HRV chegam de manhã). */
const REFRESH_MS = 30 * 60_000;
const FETCH_DAYS = 400;

/** Data local (fuso do PC onde a app corre), como o Intervals.icu indexa o wellness. */
export function localToday(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

async function fetchWellness(key: string, date: string): Promise<WellnessDay[]> {
  const q = new URLSearchParams({ oldest: shiftDate(date, -FETCH_DAYS), newest: date });
  const auth = Buffer.from(`API_KEY:${key}`).toString("base64");
  const r = await fetch(`https://intervals.icu/api/v1/athlete/0/wellness?${q}`, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (r.status === 401 || r.status === 403) throw new Error("Intervals.icu recusou a chave (INTERVALS_API_KEY).");
  if (!r.ok) throw new Error(`Intervals.icu HTTP ${r.status}`);
  const d = (await r.json()) as unknown;
  if (!Array.isArray(d)) throw new Error("Intervals.icu: resposta inesperada.");
  return d as WellnessDay[];
}

type Row = {
  date: string;
  color: string;
  reasons: string;
  hrv: number | null;
  hrv_base: number | null;
  hrv_sd: number | null;
  hrv7: number | null;
  rhr: number | null;
  rhr_base: number | null;
  sleep_h: number | null;
  updated_at: string;
};

function fromRow(row: Row): Readiness & { updatedAt: string } {
  let reasons: string[] = [];
  try {
    reasons = JSON.parse(row.reasons || "[]");
  } catch {
    /* motivos ilegíveis: fica vazio */
  }
  return {
    date: row.date,
    color: row.color as ReadinessColor,
    reasons,
    hrv: row.hrv,
    hrvBase: row.hrv_base,
    hrvSd: row.hrv_sd,
    hrv7: row.hrv7,
    rhr: row.rhr,
    rhrBase: row.rhr_base,
    sleepH: row.sleep_h,
    updatedAt: row.updated_at,
  };
}

async function readRow(date: string): Promise<Row | null> {
  const r = await db.execute({ sql: "SELECT * FROM readiness_days WHERE date=?", args: [date] });
  return (r.rows[0] as unknown as Row) ?? null;
}

async function saveRow(x: Readiness): Promise<string> {
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO readiness_days (date,color,reasons,hrv,hrv_base,hrv_sd,hrv7,rhr,rhr_base,sleep_h,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(date) DO UPDATE SET color=excluded.color, reasons=excluded.reasons, hrv=excluded.hrv,
            hrv_base=excluded.hrv_base, hrv_sd=excluded.hrv_sd, hrv7=excluded.hrv7, rhr=excluded.rhr,
            rhr_base=excluded.rhr_base, sleep_h=excluded.sleep_h, updated_at=excluded.updated_at`,
    args: [x.date, x.color, JSON.stringify(x.reasons), x.hrv, x.hrvBase, x.hrvSd, x.hrv7, x.rhr, x.rhrBase, x.sleepH, now],
  });
  return now;
}

/** Cor de hoje: da tabela se for recente, senão pede ao Intervals.icu e grava. */
export async function getReadiness(opts: { force?: boolean } = {}): Promise<ReadinessResult> {
  await initDB();
  const date = localToday();
  const key = process.env.INTERVALS_API_KEY?.trim();
  if (!key) return { status: "sem_configuracao", date };

  const cached = await readRow(date);
  // Sem dados (relógio ainda não sincronizou de manhã): volta a perguntar ao fim de 5 min.
  const maxAge = cached?.color === "SEM_DADOS" ? 5 * 60_000 : REFRESH_MS;
  const fresh = cached && Date.now() - Date.parse(cached.updated_at) < maxAge;
  if (cached && fresh && !opts.force) return { status: "ok", ...fromRow(cached) };

  try {
    const days = await fetchWellness(key, date);
    const x = computeReadiness(days, date);
    const updatedAt = await saveRow(x);
    return { status: "ok", ...x, updatedAt };
  } catch (e: unknown) {
    const error = e instanceof Error ? e.message : String(e);
    if (cached) return { status: "ok", ...fromRow(cached), stale: true, error };
    return { status: "erro", date, error };
  }
}

/** Cor gravada para um dia (para pôr na trade). Hoje sem linha: tenta calcular. */
export async function readinessColorFor(date: string): Promise<ReadinessColor | null> {
  await initDB();
  const row = await readRow(date);
  if (row) return row.color as ReadinessColor;
  if (date !== localToday()) return null;
  const r = await getReadiness();
  return r.status === "ok" ? r.color : null;
}
