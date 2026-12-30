/**
 * Prontidão do dia no servidor: lê o wellness do Intervals.icu, calcula a cor (lib/readiness.ts)
 * e guarda-a em `readiness_days`, para cada trade gravar a cor do seu dia.
 * A chave do Intervals.icu (INTERVALS_API_KEY) só existe no servidor; o cliente nunca a vê.
 */
import { db, initDB } from "@/lib/db";
import { computeReadiness, extractExtra, shiftDate, type HealthExtra, type Readiness, type ReadinessColor, type WellnessDay } from "@/lib/readiness";

/** Prontidão + restantes dados de saúde do dia (sono, passos, forma…). */
export type DayHealth = Readiness & { extra: HealthExtra };

export type ReadinessResult =
  | (DayHealth & { status: "ok"; updatedAt: string; stale?: boolean; error?: string })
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
  extra: string | null;
  updated_at: string;
};

function parseJson<T>(s: string | null, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

function fromRow(row: Row): DayHealth & { updatedAt: string } {
  const reasons = parseJson<string[]>(row.reasons, []);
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
    extra: parseJson<HealthExtra>(row.extra, {}),
    updatedAt: row.updated_at,
  };
}

async function readRow(date: string): Promise<Row | null> {
  const r = await db.execute({ sql: "SELECT * FROM readiness_days WHERE date=?", args: [date] });
  return (r.rows[0] as unknown as Row) ?? null;
}

const UPSERT = `INSERT INTO readiness_days (date,color,reasons,hrv,hrv_base,hrv_sd,hrv7,rhr,rhr_base,sleep_h,extra,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(date) DO UPDATE SET color=excluded.color, reasons=excluded.reasons, hrv=excluded.hrv,
            hrv_base=excluded.hrv_base, hrv_sd=excluded.hrv_sd, hrv7=excluded.hrv7, rhr=excluded.rhr,
            rhr_base=excluded.rhr_base, sleep_h=excluded.sleep_h, extra=excluded.extra, updated_at=excluded.updated_at`;
const upsertArgs = (x: DayHealth, now: string) =>
  [x.date, x.color, JSON.stringify(x.reasons), x.hrv, x.hrvBase, x.hrvSd, x.hrv7, x.rhr, x.rhrBase, x.sleepH, JSON.stringify(x.extra), now];

function healthFor(days: WellnessDay[], date: string): DayHealth {
  const raw = days.find((d) => d.id === date) as Record<string, unknown> | undefined;
  return { ...computeReadiness(days, date), extra: extractExtra(raw) };
}

/**
 * Grava hoje e preenche os dias passados que ainda não têm linha (ou dos últimos 3 dias, que o relógio
 * pode corrigir), para cada trade antiga também ter os dados de saúde do seu dia.
 */
async function saveDays(days: WellnessDay[], today: string): Promise<DayHealth> {
  const now = new Date().toISOString();
  const have = new Set(
    ((await db.execute({ sql: "SELECT date FROM readiness_days WHERE date>=?", args: [shiftDate(today, -FETCH_DAYS)] })).rows as unknown as Array<{ date: string }>).map((r) => r.date)
  );
  const recent = shiftDate(today, -3);
  const todayHealth = healthFor(days, today);
  const stmts = [{ sql: UPSERT, args: upsertArgs(todayHealth, now) }];
  for (const d of days) {
    if (d.id >= today || (have.has(d.id) && d.id < recent)) continue;
    const h = healthFor(days, d.id);
    if (h.color === "SEM_DADOS" && !Object.keys(h.extra).length) continue;
    stmts.push({ sql: UPSERT, args: upsertArgs(h, now) });
  }
  await db.batch(stmts, "write");
  lastFetch = Date.now();
  return todayHealth;
}

/** Último pedido ao Intervals.icu (evita voltar a pedir por cada dia antigo sem dados). */
let lastFetch = 0;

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
    const x = await saveDays(days, date);
    return { status: "ok", ...x, updatedAt: new Date().toISOString() };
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

/**
 * Dados de saúde de um dia qualquer (para o estado mental do journal e o detalhe de cada trade).
 * Hoje: igual a getReadiness. Dia passado sem linha: pede o histórico ao Intervals.icu uma vez (no máximo
 * de 30 em 30 min) e preenche-o.
 */
export async function getDayHealth(date: string): Promise<ReadinessResult> {
  await initDB();
  if (date === localToday()) return getReadiness();
  const row = await readRow(date);
  if (row) return { status: "ok", ...fromRow(row) };
  const key = process.env.INTERVALS_API_KEY?.trim();
  if (!key) return { status: "sem_configuracao", date };
  if (date > localToday() || Date.now() - lastFetch < REFRESH_MS) return { status: "ok", ...healthFor([], date), updatedAt: "" };
  try {
    await saveDays(await fetchWellness(key, localToday()), localToday());
  } catch (e: unknown) {
    return { status: "erro", date, error: e instanceof Error ? e.message : String(e) };
  }
  const again = await readRow(date);
  return again ? { status: "ok", ...fromRow(again) } : { status: "ok", ...healthFor([], date), updatedAt: "" };
}
