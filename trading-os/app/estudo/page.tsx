"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ASSET_CONTEXT, PRIORITY_MONTHS, STUDY_BLOCKS, STUDY_PLAN, TOPIC_LABELS, TOPIC_MONTH,
  TRADING_BLOCK, studyDayFor, type StudyPlan, type StudyTopic,
} from "@/lib/study";

const C = {
  accent: "#4af0c4", green: "#4ade80", red: "#f87171", amber: "#fbbf24", purple: "#c084fc",
  muted: "#475569", secondary: "#94a3b8", border: "#1e2d45", card: "#0d1929", elevated: "#111827",
};

const KIND_LABEL: Record<string, { label: string; icon: string }> = {
  livro: { label: "Livro", icon: "📕" },
  video: { label: "Vídeo", icon: "▶" },
  canal: { label: "Canal / blog", icon: "📡" },
  site: { label: "Site / ferramenta", icon: "🔗" },
};

const TOPIC_ORDER = (Object.keys(TOPIC_LABELS) as StudyTopic[]).sort((a, b) => TOPIC_MONTH[a] - TOPIC_MONTH[b]);
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

type Resource = { id: number; title: string; author: string; kind: string; topic: StudyTopic; url: string; note: string; suggested: number };
type StudyState = {
  today: { date: string; done: boolean; note: string };
  streak: number;
  totalDone: number;
  recent: { date: string; done: boolean; note: string }[];
  lastTrade: null | { id: number; date: string; pair: string; direction: string; setup: string; pnl: number; outcome: string; followed_plan: number; lesson: string };
  offPlanLast7: number;
  plan: StudyPlan;
};

function localISO(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const label = (t: string) => <div style={{ fontSize: 9, color: C.muted, letterSpacing: 2, marginBottom: 8 }}>{t}</div>;
const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 16 };

function AssetBadge({ asset }: { asset: string }) {
  const color = asset === "XAUUSD" ? C.amber : asset === "SOLUSD" ? C.purple : C.secondary;
  return <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, border: `1px solid ${color}66`, color }}>{asset === "AMBOS" ? "XAUUSD + SOL" : asset}</span>;
}

export default function EstudoPage() {
  const [today] = useState(() => localISO());
  const todayWeekday = useMemo(() => new Date().getDay(), []);
  const [selected, setSelected] = useState(todayWeekday);
  const [state, setState] = useState<StudyState | null>(null);
  const [note, setNote] = useState("");
  const [showLibrary, setShowLibrary] = useState(false);
  const [noteSaved, setNoteSaved] = useState(true);
  const [err, setErr] = useState("");
  const [resources, setResources] = useState<Resource[]>([]);
  const [topicFilter, setTopicFilter] = useState<StudyTopic | "">("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", author: "", kind: "livro", topic: "psicologia", url: "", note: "" });

  const load = useCallback(() => {
    fetch(`/api/study?today=${today}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: StudyState) => { setState(d); setNote(d.today.note); setNoteSaved(true); setErr(""); })
      .catch((e) => setErr(`Falha a carregar o estudo: ${e?.message || e}`));
  }, [today]);
  const loadResources = useCallback(() => {
    fetch("/api/study/resources").then((r) => r.json()).then(setResources).catch(() => {});
  }, []);
  useEffect(() => { load(); loadResources(); }, [load, loadResources]);

  const save = async (patch: { done?: boolean; note?: string }) => {
    const r = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: today, ...patch }) });
    if (!r.ok) { setErr("Não foi possível guardar."); return; }
    load();
  };

  const addResource = async () => {
    if (!form.title.trim()) return;
    const r = await fetch("/api/study/resources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    if (!r.ok) { const d = await r.json().catch(() => ({})); setErr(d.error || "Não foi possível adicionar."); return; }
    setForm({ title: "", author: "", kind: "livro", topic: form.topic, url: "", note: "" });
    setShowForm(false);
    setErr("");
    loadResources();
  };
  const removeResource = async (res: Resource) => {
    if (!confirm(`Remover «${res.title}» da biblioteca?`)) return;
    await fetch(`/api/study/resources?id=${res.id}`, { method: "DELETE" });
    loadResources();
  };

  // Hoje: o tema vem do plano adaptativo (dia falhado = tema repete); outros dias: plano-base da semana.
  const planToday = state?.plan.next[0]?.date === today ? state.plan.next[0] : null;
  const day = selected === todayWeekday && planToday ? planToday.day : studyDayFor(selected);
  const isToday = selected === todayWeekday;
  const done = !!state?.today.done;
  const assetCtx = day.asset === "AMBOS" ? null : ASSET_CONTEXT[day.asset];

  const shownTopics = topicFilter ? [topicFilter] : TOPIC_ORDER;
  const byTopic = (t: StudyTopic) => resources.filter((r) => r.topic === t);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 1100 }}>
      {/* Cabeçalho */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600, color: C.accent }}>Estudo</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>25 min dentro do bloco de trading (seg–sex 05:30–06:00) · o plano ajusta-se ao que ficou por estudar</div>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 22, fontWeight: 600, color: state?.streak ? C.amber : C.muted }}>🔥 {state?.streak ?? 0}</div>
            <div style={{ fontSize: 9, color: C.muted, letterSpacing: 1 }}>DIAS SEGUIDOS · {state?.totalDone ?? 0} NO TOTAL</div>
          </div>
          <button onClick={() => save({ done: !done })} disabled={!state} style={{
            padding: "10px 16px", borderRadius: 6, fontSize: 12, cursor: "pointer", fontWeight: 600,
            border: `1px solid ${done ? C.green : C.accent}`, background: done ? "#14532d" : "#0f4c3a", color: done ? C.green : C.accent,
          }}>{done ? "✓ Estudo de hoje feito" : "Marcar estudo de hoje como feito"}</button>
        </div>
      </div>

      {err && <div style={{ background: "#3b1a1a", border: `1px solid ${C.red}55`, color: "#fca5a5", padding: "8px 12px", borderRadius: 6, fontSize: 12 }}>{err}</div>}

      {/* Plano adaptativo dentro do bloco de trading */}
      {state && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            {label(`PLANO · DENTRO DO BLOCO «${TRADING_BLOCK.title.toUpperCase()}» · SEG–SEX ${TRADING_BLOCK.start}–${TRADING_BLOCK.end}`)}
            <span style={{ fontSize: 10, color: C.muted }}>25 min de estudo + 5 min de preparação · sem blocos novos no calendário</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 16 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <div style={{ fontSize: 10, color: C.green, marginBottom: 4 }}>ESTUDADO (14 DIAS)</div>
                {state.plan.studied.length === 0
                  ? <div style={{ fontSize: 11, color: C.muted }}>Ainda nada marcado como feito.</div>
                  : state.plan.studied.slice(0, 5).map((s) => (
                    <div key={s.date} style={{ fontSize: 11, color: C.secondary }}>✓ {s.date.slice(8)}/{s.date.slice(5, 7)} · {s.title}</div>
                  ))}
              </div>
              <div>
                <div style={{ fontSize: 10, color: state.plan.missed.length ? C.red : C.muted, marginBottom: 4 }}>SESSÕES SEM ESTUDO</div>
                {state.plan.missed.length === 0
                  ? <div style={{ fontSize: 11, color: C.muted }}>Nenhuma.</div>
                  : <div style={{ fontSize: 11, color: C.red }}>{state.plan.missed.map((m) => `${m.weekdayLabel} ${m.date.slice(8)}/${m.date.slice(5, 7)}`).join(" · ")}</div>}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {state.plan.next.map((s, i) => (
                <div key={s.date} style={{
                  display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", borderRadius: 6,
                  background: i === 0 ? "#0f4c3a" : C.elevated, border: `1px solid ${i === 0 ? C.accent + "88" : C.border}`,
                }}>
                  <span style={{ fontSize: 10, color: i === 0 ? C.accent : C.muted, width: 92 }}>
                    {s.date === today ? "HOJE" : s.weekdayLabel.toUpperCase()} {s.date.slice(8)}/{s.date.slice(5, 7)}
                  </span>
                  <span style={{ fontSize: 12, color: "#e2e8f0", flex: 1 }}>{s.day.title}</span>
                  {s.carriedOver && <span style={{ fontSize: 9, color: C.amber, border: `1px solid ${C.amber}55`, borderRadius: 8, padding: "0 6px" }}>em atraso</span>}
                  <AssetBadge asset={s.day.asset} />
                </div>
              ))}
              <div style={{ fontSize: 10, color: C.muted }}>Cada dia marcado como feito avança para o tema seguinte; um dia sem estudo repete o tema na sessão seguinte. O plano é escrito na descrição do bloco de trading no Google Calendar.</div>
            </div>
          </div>
        </div>
      )}

      {/* Semana */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
        {WEEK_ORDER.map((wd) => {
          const d = studyDayFor(wd);
          const active = wd === selected;
          const isT = wd === todayWeekday;
          return (
            <button key={wd} onClick={() => setSelected(wd)} style={{
              textAlign: "left", padding: "8px 10px", borderRadius: 6, cursor: "pointer",
              border: `1px solid ${active ? C.accent : C.border}`, background: active ? "#0f4c3a" : C.card,
            }}>
              <div style={{ fontSize: 9, letterSpacing: 1, color: isT ? C.accent : C.muted }}>{d.label.toUpperCase()}{isT ? " · HOJE" : ""}</div>
              <div style={{ fontSize: 11, color: active ? C.accent : C.secondary, marginTop: 2 }}>{d.title}{d.optional ? " (opc.)" : ""}</div>
            </button>
          );
        })}
      </div>

      {/* Tema do dia em destaque */}
      <div style={{ ...card, borderColor: isToday ? `${C.accent}88` : C.border, padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
          <span style={{ fontSize: 9, color: isToday ? C.accent : C.muted, letterSpacing: 2 }}>{isToday ? (planToday?.carriedOver ? "TEMA DE HOJE · EM ATRASO" : "TEMA DE HOJE") : `PLANO DE ${day.label.toUpperCase()}`}</span>
          <AssetBadge asset={day.asset} />
          {day.optional && <span style={{ fontSize: 10, color: C.muted }}>opcional</span>}
          {!isToday && <button className="btn-ghost" style={{ marginLeft: "auto", fontSize: 10 }} onClick={() => setSelected(todayWeekday)}>Voltar a hoje</button>}
        </div>
        <div style={{ fontSize: 20, fontWeight: 600, color: "#e2e8f0", marginBottom: 14 }}>{day.title}</div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 16 }}>
          {STUDY_BLOCKS.map((b, i) => (
            <div key={b.title} style={{ background: C.elevated, border: `1px solid ${C.border}`, borderRadius: 6, padding: 10 }}>
              <div style={{ fontSize: 10, color: C.accent }}>{i + 1} · {b.min} min</div>
              <div style={{ fontSize: 12, color: "#e2e8f0", margin: "2px 0" }}>{b.title}</div>
              <div style={{ fontSize: 11, color: C.muted }}>{b.body}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "3fr 2fr", gap: 16 }}>
          <div>
            {label("15 MIN · O QUE ESTUDAR")}
            <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
              {day.focus.map((f) => <li key={f} style={{ fontSize: 12, color: C.secondary }}>{f}</li>)}
            </ul>
            <div style={{ marginTop: 14 }}>
              {label("EXERCÍCIO NO GRÁFICO")}
              <div style={{ fontSize: 12, color: "#e2e8f0" }}>{day.exercise}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {assetCtx && (
              <div style={{ background: C.elevated, border: `1px solid ${(assetCtx.tone === "ok" ? C.green : C.amber)}44`, borderRadius: 6, padding: 10 }}>
                <div style={{ fontSize: 10, color: assetCtx.tone === "ok" ? C.green : C.amber, marginBottom: 6 }}>{day.asset} · {assetCtx.status}</div>
                {assetCtx.points.map((p) => <div key={p} style={{ fontSize: 11, color: C.secondary, marginBottom: 4 }}>• {p}</div>)}
              </div>
            )}
            <div style={{ background: C.elevated, border: `1px solid ${C.border}`, borderRadius: 6, padding: 10 }}>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 6 }}>5 MIN · REGRAS E TRADE ANTERIOR</div>
              {state?.lastTrade ? (
                <div style={{ fontSize: 11, color: C.secondary }}>
                  Última trade: <b style={{ color: "#e2e8f0" }}>{state.lastTrade.pair} {state.lastTrade.direction}</b> · {String(state.lastTrade.date).slice(0, 10)} ·{" "}
                  <span style={{ color: Number(state.lastTrade.pnl) >= 0 ? C.green : C.red }}>{Number(state.lastTrade.pnl).toFixed(2)}</span>
                  <div style={{ marginTop: 4, color: Number(state.lastTrade.followed_plan) === 0 ? C.red : C.green }}>
                    {Number(state.lastTrade.followed_plan) === 0 ? "✕ Fora do plano" : "✓ Dentro do plano"}
                  </div>
                  {state.lastTrade.lesson && <div style={{ marginTop: 4, fontStyle: "italic" }}>«{state.lastTrade.lesson}»</div>}
                </div>
              ) : <div style={{ fontSize: 11, color: C.muted }}>Sem trades fechadas no Journal.</div>}
              {!!state?.offPlanLast7 && (
                <div style={{ fontSize: 11, color: C.red, marginTop: 6 }}>{state.offPlanLast7} trade(s) fora do plano nos últimos 7 dias.</div>
              )}
              <div style={{ display: "flex", gap: 12, marginTop: 8, fontSize: 11 }}>
                <Link href="/principles" style={{ color: C.accent }}>Reler regras →</Link>
                <Link href="/journal" style={{ color: C.accent }}>Abrir Journal →</Link>
              </div>
            </div>
          </div>
        </div>

        {/* Nota do dia (só para hoje) */}
        {isToday && (
          <div style={{ marginTop: 16 }}>
            {label("5 MIN · NOTA DE HOJE")}
            <div style={{ fontSize: 11, color: C.secondary, marginBottom: 6 }}>{day.notePrompt}</div>
            <textarea value={note} rows={3} maxLength={2000} placeholder="2–3 frases. O que vais aplicar na próxima sessão?"
              onChange={(e) => { setNote(e.target.value); setNoteSaved(false); }} style={{ width: "100%", resize: "vertical" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center", marginTop: 6 }}>
              <span style={{ fontSize: 10, color: noteSaved ? C.muted : C.amber }}>{noteSaved ? "Guardada" : "Por guardar"}</span>
              <button className="btn-primary" disabled={noteSaved} onClick={() => save({ note })}>Guardar nota</button>
            </div>
          </div>
        )}
      </div>

      {/* Últimos 14 dias */}
      {state && state.recent.length > 0 && (
        <div style={card}>
          {label("ÚLTIMAS NOTAS")}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {state.recent.filter((r) => r.note || r.done).slice(0, 7).map((r) => (
              <div key={r.date} style={{ display: "flex", gap: 10, fontSize: 11 }}>
                <span style={{ color: r.done ? C.green : C.muted, width: 14 }}>{r.done ? "✓" : "·"}</span>
                <span style={{ color: C.muted, width: 84 }}>{r.date}</span>
                <span style={{ color: C.muted, width: 70 }}>{studyDayFor(new Date(r.date + "T12:00:00").getDay()).label}</span>
                <span style={{ color: C.secondary, flex: 1 }}>{r.note || "—"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Prioridade */}
      <div style={card}>
        {label("ORDEM DE PRIORIDADE")}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
          {PRIORITY_MONTHS.map((m) => (
            <div key={m.month} style={{ background: C.elevated, border: `1px solid ${C.border}`, borderRadius: 6, padding: 10 }}>
              <div style={{ fontSize: 11, color: C.accent, marginBottom: 4 }}>{m.title}</div>
              <div style={{ fontSize: 11, color: C.secondary }}>{m.body}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Biblioteca */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <button onClick={() => setShowLibrary((v) => !v)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 16, fontWeight: 600, color: C.accent }}>
              {showLibrary ? "▾" : "▸"} Biblioteca
            </button>
            <div style={{ fontSize: 11, color: C.muted }}>Livros, vídeos e canais por tema. Fica fechada para o foco ficar no tema de hoje.</div>
          </div>
          {showLibrary && <button className="btn-primary" onClick={() => setShowForm((f) => !f)}>{showForm ? "✕ Fechar" : "+ Adicionar recurso"}</button>}
        </div>

        {showLibrary && (<>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {([""] as (StudyTopic | "")[]).concat(TOPIC_ORDER).map((t) => (
            <button key={t || "all"} onClick={() => setTopicFilter(t)} style={{
              padding: "5px 12px", borderRadius: 14, fontSize: 11, cursor: "pointer",
              border: `1px solid ${topicFilter === t ? C.accent : C.border}`,
              background: topicFilter === t ? "#0f4c3a" : C.card, color: topicFilter === t ? C.accent : C.secondary,
            }}>{t ? TOPIC_LABELS[t] : "Todos"}</button>
          ))}
        </div>

        {showForm && (
          <div style={card}>
            {label("NOVO RECURSO")}
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1.5fr 1fr 1.3fr", gap: 10, marginBottom: 10 }}>
              <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Título" />
              <input value={form.author} onChange={(e) => setForm((f) => ({ ...f, author: e.target.value }))} placeholder="Autor / canal" />
              <select value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <select value={form.topic} onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}>
                {TOPIC_ORDER.map((t) => <option key={t} value={t}>{TOPIC_LABELS[t]}</option>)}
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <input value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} placeholder="Link (opcional, https://…)" />
              <input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="Nota (opcional)" />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 10 }}>
              <button className="btn-ghost" onClick={() => setShowForm(false)}>Cancelar</button>
              <button className="btn-primary" onClick={addResource}>Guardar</button>
            </div>
          </div>
        )}

        {shownTopics.map((t) => {
          const items = byTopic(t);
          if (items.length === 0 && !topicFilter) return null;
          return (
            <div key={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <span style={{ fontSize: 11, color: C.accent, letterSpacing: 1 }}>{TOPIC_LABELS[t].toUpperCase()}</span>
                <span style={{ fontSize: 10, color: C.muted }}>{TOPIC_MONTH[t] <= 3 ? `mês ${TOPIC_MONTH[t]}` : "por último"} · {items.length}</span>
                <div style={{ flex: 1, height: 1, background: C.border }} />
              </div>
              {items.length === 0 && <div style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>Sem recursos neste tema.</div>}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 10 }}>
                {items.map((r) => {
                  const k = KIND_LABEL[r.kind] ?? KIND_LABEL.site;
                  return (
                    <div key={r.id} style={{ ...card, padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 10, color: C.muted }}>{k.icon} {k.label}</span>
                        {Number(r.suggested) === 1 && <span style={{ fontSize: 9, color: C.amber, border: `1px solid ${C.amber}55`, borderRadius: 8, padding: "0 6px" }}>sugestão</span>}
                        <button onClick={() => removeResource(r)} title="Remover" style={{ marginLeft: "auto", background: "none", border: "none", color: C.muted, cursor: "pointer", fontSize: 12 }}>✕</button>
                      </div>
                      {r.url
                        ? <a href={r.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: "#e2e8f0", textDecoration: "none", fontWeight: 500 }}>{r.title} <span style={{ color: C.accent, fontSize: 11 }}>↗</span></a>
                        : <div style={{ fontSize: 13, color: "#e2e8f0", fontWeight: 500 }}>{r.title}</div>}
                      {r.author && <div style={{ fontSize: 11, color: C.secondary }}>{r.author}</div>}
                      {r.note && <div style={{ fontSize: 11, color: C.muted }}>{r.note}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        </>)}
      </div>

      <div style={{ fontSize: 10, color: C.muted }}>Plano completo: {STUDY_PLAN.length} dias · Seg/Qua/Sex com exemplos em XAUUSD, Ter/Qui/Sáb em SOL.</div>
    </div>
  );
}
