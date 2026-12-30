"use client";
import { useCallback, useEffect, useState } from "react";
import type { ReadinessResponse } from "@/app/components/ReadinessCard";
import type { HealthExtra } from "@/lib/readiness";

/** Estado de um dia: dados de saúde (Intervals.icu) + notas que o Rui vai juntando ao longo do dia. */
export type DayNote = { id: number; date: string; time: string; text: string };
export type DayHealthResponse = ReadinessResponse & { extra?: HealthExtra };
export type DayStateResponse = { date: string; health: DayHealthResponse; notes: DayNote[] };

const C = { green: "#4ade80", amber: "#fbbf24", red: "#f87171", muted: "#475569", secondary: "#94a3b8", border: "#1e2d45", text: "#e2e8f0" };
const COLOR: Record<string, string> = { VERDE: C.green, AMARELO: C.amber, VERMELHO: C.red };
const LABEL: Record<string, string> = { VERDE: "VERDE", AMARELO: "AMARELO", VERMELHO: "VERMELHO", SEM_DADOS: "SEM DADOS", SEM_BASE: "SEM BASE" };
const SLEEP_Q = ["", "ótimo", "bom", "médio", "mau"];
const n = (v: number | null | undefined, dp = 0) => (v == null ? "—" : v.toFixed(dp).replace(".", ","));

export function useDayState(rawDate: string | null | undefined) {
  const date = rawDate ? rawDate.slice(0, 10) : null;
  const [raw, setData] = useState<DayStateResponse | null>(null);
  // Só mostra o que é do dia pedido (ao mudar de dia, fica "a ler" até chegar o novo).
  const data = raw && raw.date === date ? raw : null;
  const load = useCallback(() => {
    if (!date) return;
    fetch(`/api/day-state?date=${encodeURIComponent(date)}`)
      .then((r) => r.json() as Promise<DayStateResponse>)
      .then(setData)
      .catch(() => setData(null));
  }, [date]);
  useEffect(load, [load]);
  const addNote = async (text: string) => {
    const r = await fetch("/api/day-state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, text }) });
    const d = (await r.json()) as { notes?: DayNote[] };
    if (r.ok && d.notes) setData((x) => (x ? { ...x, notes: d.notes! } : x));
  };
  const delNote = async (id: number) => {
    await fetch(`/api/day-state?id=${id}`, { method: "DELETE" });
    setData((x) => (x ? { ...x, notes: x.notes.filter((t) => t.id !== id) } : x));
  };
  return { data, addNote, delNote, reload: load };
}

/** Linha curta com os números do dia (sono, HRV, FC). */
export function healthLine(h: DayHealthResponse | undefined): string {
  if (!h || h.status !== "ok") return "";
  const e = h.extra || {};
  const sono = h.sleepH != null ? `sono ${n(h.sleepH, 1)} h${e.sleepScore ? ` (score ${n(e.sleepScore)})` : ""}` : "sem sono";
  return `${sono} · HRV ${n(h.hrv)} (base ${n(h.hrvBase)}) · FC ${n(h.rhr)} (base ${n(h.rhrBase)})`;
}

function extraItems(h: DayHealthResponse): Array<[string, string]> {
  const e = h.extra || {};
  const out: Array<[string, string]> = [];
  if (e.sleepQuality) out.push(["Sono (relógio)", SLEEP_Q[Math.round(e.sleepQuality)] || n(e.sleepQuality)]);
  if (e.avgSleepingHR) out.push(["FC a dormir", n(e.avgSleepingHR)]);
  if (h.hrv7 != null) out.push(["HRV 7 dias", n(h.hrv7)]);
  if (e.readiness) out.push(["Prontidão relógio", `${n(e.readiness)}/100`]);
  if (e.spO2) out.push(["SpO2", `${n(e.spO2)}%`]);
  if (e.respiration) out.push(["Respiração", n(e.respiration, 1)]);
  if (e.ctl != null && e.atl != null) out.push(["Forma (treino)", n(e.ctl - e.atl)]);
  if (e.steps) out.push(["Passos", n(e.steps)]);
  if (e.weight) out.push(["Peso", `${n(e.weight, 1)} kg`]);
  for (const [k, l] of [["stress", "Stress"], ["mood", "Humor"], ["fatigue", "Fadiga"], ["motivation", "Motivação"], ["soreness", "Dores"]] as const) {
    if (e[k]) out.push([l, `${n(e[k])}/4`]);
  }
  if (e.comments) out.push(["Comentário", e.comments]);
  return out;
}

/**
 * Bloco do estado do dia: cor + números de saúde, "mais dados" fechado por defeito e as notas do dia
 * (com hora), com uma caixa para juntar o que sentes agora.
 */
export default function DayState({ date, state, notesEditable = true }: { date: string; state?: ReturnType<typeof useDayState>; notesEditable?: boolean }) {
  const own = useDayState(state ? null : date);
  const { data, addNote, delNote } = state ?? own;
  const [text, setText] = useState("");

  if (!data) return <div style={{ fontSize: 11, color: C.muted }}>A ler o estado do dia…</div>;
  const h = data.health;
  const ok = h?.status === "ok";
  const color = ok ? h.color || "SEM_DADOS" : "";
  const extra = ok ? extraItems(h) : [];
  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    await addNote(t);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        {ok ? (
          <>
            <span style={{ fontSize: 12, fontWeight: 700, color: COLOR[color] || C.secondary }}>● {LABEL[color] || color}</span>
            <span style={{ fontSize: 11, color: C.text }}>{healthLine(h)}</span>
          </>
        ) : (
          <span style={{ fontSize: 11, color: C.secondary }}>
            {h?.status === "sem_configuracao" ? "Sem dados de saúde: falta INTERVALS_API_KEY no .env.local." : `Sem dados de saúde${h?.error ? ` (${h.error})` : ""}.`}
          </span>
        )}
      </div>

      {ok && (extra.length > 0 || (h.reasons || []).length > 0) && (
        <details>
          <summary style={{ fontSize: 10, color: C.muted, cursor: "pointer" }}>Mais dados do dia</summary>
          <div style={{ marginTop: 6, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: "2px 16px" }}>
            {extra.map(([l, v]) => (
              <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                <span style={{ color: C.secondary }}>{l}</span>
                <span style={{ color: C.text }}>{v}</span>
              </div>
            ))}
          </div>
          {(h.reasons || []).map((r) => (
            <div key={r} style={{ fontSize: 10, color: C.secondary, marginTop: 2 }}>{r}</div>
          ))}
        </details>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {data.notes.map((t) => (
          <div key={t.id} style={{ display: "flex", gap: 8, fontSize: 11, alignItems: "baseline" }}>
            <span style={{ color: C.muted, fontFamily: "monospace", fontSize: 10 }}>{t.time}</span>
            <span style={{ color: C.text, flex: 1 }}>{t.text}</span>
            {notesEditable && (
              <button onClick={() => delNote(t.id)} title="Apagar nota" style={{ background: "none", border: "none", color: C.muted, fontSize: 10, cursor: "pointer" }}>✕</button>
            )}
          </div>
        ))}
        {notesEditable && (
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  submit();
                }
              }}
              placeholder="Como te sentes agora? (Enter para juntar ao dia)"
              style={{ flex: 1, fontSize: 11, padding: "4px 8px" }}
            />
            <button onClick={submit} disabled={!text.trim()} style={{ background: "none", border: `1px solid ${C.border}`, color: C.secondary, borderRadius: 4, fontSize: 11, padding: "2px 10px", cursor: "pointer" }}>+ nota</button>
          </div>
        )}
      </div>
    </div>
  );
}
