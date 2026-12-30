/**
 * Cor de prontidão diária (verde/amarelo/vermelho) a partir do wellness do Intervals.icu.
 * Módulo puro (sem rede nem DB): recebe os dias e devolve a cor, os motivos e os números.
 *
 * Regras (dia d: h = HRV, r = FC repouso, sono = sleepSecs/3600):
 *  - sem h ou sem sono hoje → SEM_DADOS
 *  - base = 60 dias anteriores (sem hoje), ignorando vazios; < 20 valores de HRV ou de FC → SEM_BASE
 *  - VERMELHO: h < mh − 1,5·sh; r ≥ mr + 7; sono < 5 h
 *  - AMARELO:  h < mh − 1·sh;   r ≥ mr + 4; sono < 6 h; média HRV 7 dias (com hoje, ≥ 4 valores) < mh − 0,75·sh
 *  - final: VERMELHO se algum vermelho ou 3+ amarelos; senão AMARELO se algum amarelo; senão VERDE
 *  - FC em falta hoje: ignora só o critério da FC.
 */

export type ReadinessColor = "VERDE" | "AMARELO" | "VERMELHO" | "SEM_DADOS" | "SEM_BASE";

export type WellnessDay = {
  /** Data local YYYY-MM-DD (o "id" do wellness no Intervals.icu). */
  id: string;
  hrv?: number | null;
  restingHR?: number | null;
  sleepSecs?: number | null;
};

export type Readiness = {
  date: string;
  color: ReadinessColor;
  reasons: string[];
  hrv: number | null;
  hrvBase: number | null;
  hrvSd: number | null;
  hrv7: number | null;
  rhr: number | null;
  rhrBase: number | null;
  sleepH: number | null;
};

export const BASE_DAYS = 60;
export const MIN_BASE = 20;

const val = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Desvio padrão populacional. */
const sdPop = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);

/** Dia YYYY-MM-DD menos n dias (aritmética em UTC, só sobre a data). */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function computeReadiness(days: WellnessDay[], date: string): Readiness {
  const byDate = new Map(days.map((d) => [d.id, d]));
  const today = byDate.get(date);
  const h = val(today?.hrv);
  const r = val(today?.restingHR);
  const sleepSecs = val(today?.sleepSecs);
  const sleepH = sleepSecs == null ? null : sleepSecs / 3600;

  const out: Readiness = {
    date,
    color: "SEM_DADOS",
    reasons: [],
    hrv: h,
    hrvBase: null,
    hrvSd: null,
    hrv7: null,
    rhr: r,
    rhrBase: null,
    sleepH: r1(sleepH),
  };

  const from = shiftDate(date, -BASE_DAYS);
  const base = days.filter((d) => d.id >= from && d.id < date);
  const baseHrv = base.map((d) => val(d.hrv)).filter((v): v is number => v != null);
  const baseRhr = base.map((d) => val(d.restingHR)).filter((v): v is number => v != null);
  if (baseHrv.length) {
    out.hrvBase = r1(mean(baseHrv));
    out.hrvSd = r1(sdPop(baseHrv));
  }
  if (baseRhr.length) out.rhrBase = r1(mean(baseRhr));

  const last7 = days
    .filter((d) => d.id > shiftDate(date, -7) && d.id <= date)
    .map((d) => val(d.hrv))
    .filter((v): v is number => v != null);
  if (last7.length >= 4) out.hrv7 = r1(mean(last7));

  if (h == null || sleepH == null) {
    out.reasons.push(h == null ? "Sem HRV nesse dia." : "Sem sono nesse dia.");
    return out;
  }
  if (baseHrv.length < MIN_BASE || baseRhr.length < MIN_BASE) {
    out.color = "SEM_BASE";
    out.reasons.push(`Base curta: ${baseHrv.length} dias de HRV e ${baseRhr.length} de FC nos últimos ${BASE_DAYS} (mínimo ${MIN_BASE}).`);
    return out;
  }

  const mh = mean(baseHrv);
  const sh = sdPop(baseHrv);
  const mr = mean(baseRhr);
  const red: string[] = [];
  const yellow: string[] = [];
  const f = (v: number) => (Math.round(v * 10) / 10).toString().replace(".", ",");

  if (h < mh - 1.5 * sh) red.push(`HRV ${f(h)} muito abaixo da base ${f(mh)}.`);
  else if (h < mh - 1 * sh) yellow.push(`HRV ${f(h)} abaixo da base ${f(mh)}.`);

  if (r != null) {
    if (r >= mr + 7) red.push(`FC repouso ${f(r)} bem acima da base ${f(mr)}.`);
    else if (r >= mr + 4) yellow.push(`FC repouso ${f(r)} acima da base ${f(mr)}.`);
  }

  if (sleepH < 5) red.push(`Sono ${f(sleepH)} h (< 5 h).`);
  else if (sleepH < 6) yellow.push(`Sono ${f(sleepH)} h (< 6 h).`);

  if (last7.length >= 4) {
    const m7 = mean(last7);
    if (m7 < mh - 0.75 * sh) yellow.push(`HRV média de 7 dias ${f(m7)} em queda face à base ${f(mh)}.`);
  }

  if (red.length || yellow.length >= 3) out.color = "VERMELHO";
  else if (yellow.length) out.color = "AMARELO";
  else out.color = "VERDE";

  out.reasons = [...red, ...yellow];
  if (r == null) out.reasons.push("Sem FC de repouso nesse dia (critério ignorado).");
  if (!out.reasons.length) out.reasons.push("HRV, FC de repouso e sono dentro da base.");
  return out;
}

/** Outros dados de saúde do dia que o Intervals.icu fornece (só os que vierem preenchidos). */
export type HealthExtra = {
  sleepScore?: number;
  /** Qualidade do sono no Intervals.icu: 1 = ótima, 2 = boa, 3 = média, 4 = má. */
  sleepQuality?: number;
  avgSleepingHR?: number;
  spO2?: number;
  respiration?: number;
  steps?: number;
  weight?: number;
  /** Forma do treino: fitness (CTL) − fadiga (ATL). */
  ctl?: number;
  atl?: number;
  /** Registos subjetivos do Intervals.icu (escala 1–4) e prontidão do relógio (0–100). */
  stress?: number;
  mood?: number;
  fatigue?: number;
  motivation?: number;
  soreness?: number;
  readiness?: number;
  comments?: string;
};

const EXTRA_NUM = ["sleepScore", "sleepQuality", "avgSleepingHR", "spO2", "respiration", "steps", "weight", "ctl", "atl", "stress", "mood", "fatigue", "motivation", "soreness", "readiness"] as const;

export function extractExtra(day: Record<string, unknown> | undefined): HealthExtra {
  const out: HealthExtra = {};
  if (!day) return out;
  for (const k of EXTRA_NUM) {
    const v = day[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = Math.round(v * 10) / 10;
  }
  if (typeof day.comments === "string" && day.comments.trim()) out.comments = day.comments.trim();
  return out;
}

/**
 * Qualidade do sono 1–10 para o estado mental do journal: score do sono do relógio se houver,
 * senão pelas horas (8 h+ → 9, 7 h → 8, 6 h → 6, 5 h → 4, menos → 2). Sem dados → null.
 */
export function sleepQuality10(sleepH: number | null | undefined, extra?: HealthExtra): number | null {
  if (extra?.sleepScore) return Math.min(10, Math.max(1, Math.round(extra.sleepScore / 10)));
  if (sleepH == null) return null;
  if (sleepH >= 8) return 9;
  if (sleepH >= 7) return 8;
  if (sleepH >= 6) return 6;
  if (sleepH >= 5) return 4;
  return 2;
}
