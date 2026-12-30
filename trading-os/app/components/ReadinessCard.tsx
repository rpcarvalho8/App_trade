"use client";
import { useEffect, useState } from "react";

/** Cor de prontidão de hoje (HRV, FC de repouso e sono do Intervals.icu), calculada no servidor. */
export type ReadinessResponse = {
  status: "ok" | "sem_configuracao" | "erro";
  date?: string;
  color?: "VERDE" | "AMARELO" | "VERMELHO" | "SEM_DADOS" | "SEM_BASE";
  reasons?: string[];
  hrv?: number | null;
  hrvBase?: number | null;
  hrv7?: number | null;
  rhr?: number | null;
  rhrBase?: number | null;
  sleepH?: number | null;
  stale?: boolean;
  error?: string;
};

const UI: Record<string, { label: string; color: string; bg: string; hint: string }> = {
  VERDE: { label: "VERDE", color: "#4ade80", bg: "#052e16", hint: "Dia normal." },
  AMARELO: { label: "AMARELO", color: "#fbbf24", bg: "#451a03", hint: "Corpo abaixo do normal: atenção redobrada." },
  VERMELHO: { label: "VERMELHO", color: "#f87171", bg: "#3b1a1a", hint: "Corpo em baixo: a app pede confirmação antes de registar entradas." },
  SEM_DADOS: { label: "SEM DADOS", color: "#94a3b8", bg: "#111827", hint: "O relógio ainda não enviou HRV/sono de hoje." },
  SEM_BASE: { label: "SEM BASE", color: "#94a3b8", bg: "#111827", hint: "Poucos dias de histórico para comparar." },
};

export function useReadiness() {
  const [data, setData] = useState<ReadinessResponse | null>(null);
  const load = (refresh = false) =>
    fetch(`/api/readiness${refresh ? "?refresh=1" : ""}`)
      .then((r) => r.json() as Promise<ReadinessResponse>)
      .then(setData)
      .catch((e: unknown) => setData({ status: "erro", error: e instanceof Error ? e.message : String(e) }));
  useEffect(() => {
    load();
  }, []);
  return { data, reload: () => load(true) };
}

/**
 * Antes de registar uma entrada: em dia VERMELHO pede confirmação.
 * Devolve true se pode gravar. Falha a ler a prontidão nunca bloqueia.
 */
export async function confirmIfRedDay(): Promise<boolean> {
  try {
    const d = (await fetch("/api/readiness").then((r) => r.json())) as ReadinessResponse;
    if (d.status !== "ok" || d.color !== "VERMELHO") return true;
    const why = (d.reasons || []).slice(0, 3).join("\n");
    return window.confirm(`Hoje está VERMELHO na prontidão.\n${why}\n\nRegistar a entrada mesmo assim?`);
  } catch {
    return true;
  }
}

const n = (v: number | null | undefined, dp = 0) => (v == null ? "—" : v.toFixed(dp).replace(".", ","));

/** Cartão da cor do dia. `compact` = uma célula para a faixa de estado da Mesa. */
export default function ReadinessCard({ compact = false, state }: { compact?: boolean; state?: ReturnType<typeof useReadiness> }) {
  const own = useReadiness();
  const { data, reload } = state ?? own;

  if (!data) return compact ? null : <div style={{ fontSize: 11, color: "#475569" }}>A ler prontidão…</div>;

  if (data.status === "sem_configuracao") {
    if (compact) return null;
    return (
      <div style={{ background: "#0d1929", border: "1px solid #1e2d45", borderRadius: 8, padding: "10px 14px", fontSize: 11, color: "#94a3b8" }}>
        <span style={{ fontSize: 9, color: "#475569", letterSpacing: 2, marginRight: 10 }}>PRONTIDÃO</span>
        Sem configuração: põe <code>INTERVALS_API_KEY</code> no <code>.env.local</code> e reinicia a app.
      </div>
    );
  }
  if (data.status === "erro") {
    if (compact) return null;
    return (
      <div style={{ background: "#0d1929", border: "1px solid #1e2d45", borderRadius: 8, padding: "10px 14px", fontSize: 11, color: "#fca5a5" }}>
        <span style={{ fontSize: 9, color: "#475569", letterSpacing: 2, marginRight: 10 }}>PRONTIDÃO</span>
        Falha a ler o Intervals.icu: {data.error}{" "}
        <button onClick={reload} style={{ marginLeft: 8, fontSize: 10, background: "none", border: "1px solid #1e2d45", color: "#94a3b8", borderRadius: 4, cursor: "pointer" }}>↻</button>
      </div>
    );
  }

  const ui = UI[data.color || "SEM_DADOS"];
  const nums = `HRV ${n(data.hrv)} (base ${n(data.hrvBase)}) · FC ${n(data.rhr)} (base ${n(data.rhrBase)}) · sono ${n(data.sleepH, 1)} h`;
  const reasons = (data.reasons || []).join("\n");

  if (compact) {
    return (
      <div title={`${ui.hint}\n${reasons}\n${nums}`} style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 14px", borderLeft: "1px solid #1e2d45" }}>
        <div style={{ fontSize: 9, color: "#475569", letterSpacing: 1, marginBottom: 3 }}>PRONTIDÃO</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: ui.color }}>● {ui.label}</div>
        <div style={{ fontSize: 9, color: "#475569" }}>
          HRV {n(data.hrv)}/{n(data.hrvBase)} · sono {n(data.sleepH, 1)}h
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, background: ui.bg, border: `1px solid ${ui.color}55`, borderRadius: 8, padding: "12px 16px" }}>
      <div style={{ minWidth: 110 }}>
        <div style={{ fontSize: 9, color: "#94a3b8", letterSpacing: 2, marginBottom: 4 }}>PRONTIDÃO</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: ui.color }}>● {ui.label}</div>
      </div>
      <div style={{ flex: 1, fontSize: 12, color: "#e2e8f0", lineHeight: 1.5 }}>
        <div style={{ color: ui.color, fontWeight: 600 }}>{ui.hint}</div>
        {(data.reasons || []).map((r) => (
          <div key={r} style={{ color: "#cbd5e1" }}>{r}</div>
        ))}
        <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 2 }}>
          {nums}
          {data.stale ? ` · sem ligação ao Intervals.icu, valor gravado (${data.error})` : ""}
        </div>
      </div>
      <button onClick={reload} title="Pedir de novo ao Intervals.icu" style={{ alignSelf: "flex-start", background: "none", border: "1px solid #1e2d45", color: "#94a3b8", borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↻</button>
    </div>
  );
}
