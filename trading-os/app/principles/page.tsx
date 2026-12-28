"use client";
import { useState, useEffect } from "react";

const C = {
  accent: "#4af0c4", green: "#4ade80", red: "#f87171", amber: "#fbbf24",
  muted: "#475569", secondary: "#94a3b8", border: "#1e2d45", card: "#0d1929", elevated: "#111827",
};

const ASSETS = [
  { value: "", label: "Todos" },
  { value: "global", label: "Globais" },
  { value: "XAUUSD", label: "XAUUSD" },
  { value: "SOLUSD", label: "SOLUSD" },
];

const CATEGORIES = [
  { value: "discipline", label: "Disciplina", color: C.accent, icon: "◈" },
  { value: "risk", label: "Gestão de Risco", color: C.amber, icon: "◆" },
  { value: "psychology", label: "Psicologia", color: "#c084fc", icon: "◎" },
  { value: "strategy", label: "Estratégia", color: C.green, icon: "▲" },
  { value: "general", label: "Geral", color: C.muted, icon: "○" },
];

export default function PrinciplesPage() {
  const [principles, setPrinciples] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", category: "discipline", asset: "global" });
  const [filter, setFilter] = useState("");
  const [assetFilter, setAssetFilter] = useState("");
  const [showLegacy, setShowLegacy] = useState(false);
  const [loadErr, setLoadErr] = useState("");

  const fetchAll = () => {
    fetch("/api/principles")
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(d => { setPrinciples(d); setLoadErr(""); })
      .catch(e => setLoadErr(String(e?.message || e)));
  };
  useEffect(fetchAll, []);

  const save = async () => {
    if (!form.title || !form.body) return;
    await fetch("/api/principles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setForm({ title: "", body: "", category: "discipline", asset: "global" });
    setShowForm(false);
    fetchAll();
  };

  const remove = async (id: number) => {
    if (!confirm("Apagar este princípio?")) return;
    await fetch(`/api/principles?id=${id}`, { method: "DELETE" });
    fetchAll();
  };

  const grouped = CATEGORIES.reduce((acc, cat) => {
    acc[cat.value] = principles.filter(p =>
      p.category === cat.value &&
      (showLegacy || Number(p.active) !== 0) &&
      (!assetFilter || (p.asset || "global") === assetFilter) &&
      (!filter || p.title.toLowerCase().includes(filter.toLowerCase()) || p.body.toLowerCase().includes(filter.toLowerCase()))
    );
    return acc;
  }, {} as any);

  const legacyCount = principles.filter(p => Number(p.active) === 0).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600, color: C.accent }}>Princípios de Trading</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Regras globais vs por ativo — na sessão só valem as do ativo escolhido</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={filter} onChange={e => setFilter(e.target.value)}
            placeholder="Pesquisar..." style={{ width: 180 }} />
          <button className="btn-primary" onClick={() => setShowForm(f => !f)}>
            {showForm ? "✕ Fechar" : "+ Novo Princípio"}
          </button>
        </div>
      </div>

      {loadErr && (
        <div style={{ background: "#3b1a1a", border: `1px solid ${C.red}55`, color: "#fca5a5", padding: "8px 12px", borderRadius: 6, fontSize: 12 }}>
          Falha a carregar princípios: {loadErr}
        </div>
      )}

      <div style={{ display: "flex", gap: 6 }}>
        {ASSETS.map(a => (
          <button key={a.value} onClick={() => setAssetFilter(a.value)} style={{
            padding: "5px 12px", borderRadius: 14, fontSize: 11, cursor: "pointer",
            border: `1px solid ${assetFilter === a.value ? C.accent : C.border}`,
            background: assetFilter === a.value ? "#0f4c3a" : C.card,
            color: assetFilter === a.value ? C.accent : C.secondary,
          }}>{a.label}</button>
        ))}
      </div>

      {showForm && (
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 20 }}>
          <div style={{ fontSize: 9, color: C.muted, letterSpacing: 2, marginBottom: 14 }}>NOVO PRINCÍPIO</div>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 9, color: C.muted, letterSpacing: 1.5, marginBottom: 4 }}>TÍTULO</div>
              <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="ex: Nunca entrar sem setup válido" style={{ width: "100%" }} />
            </div>
            <div>
              <div style={{ fontSize: 9, color: C.muted, letterSpacing: 1.5, marginBottom: 4 }}>CATEGORIA</div>
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={{ width: "100%" }}>
                {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 9, color: C.muted, letterSpacing: 1.5, marginBottom: 4 }}>ATIVO</div>
              <select value={form.asset} onChange={e => setForm(f => ({ ...f, asset: e.target.value }))} style={{ width: "100%" }}>
                <option value="global">Global</option>
                <option value="XAUUSD">XAUUSD</option>
                <option value="SOLUSD">SOLUSD</option>
              </select>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 9, color: C.muted, letterSpacing: 1.5, marginBottom: 4 }}>REGRA / EXPLICAÇÃO</div>
            <textarea value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
              placeholder="Escreve a regra em detalhe. Porquê existe? O que acontece quando quebras?" rows={4}
              style={{ width: "100%", resize: "vertical" }} />
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 12 }}>
            <button className="btn-ghost" onClick={() => setShowForm(false)}>Cancelar</button>
            <button className="btn-primary" onClick={save}>Guardar</button>
          </div>
        </div>
      )}

      {CATEGORIES.map(cat => {
        const items = grouped[cat.value] || [];
        if (items.length === 0) return null;
        return (
          <div key={cat.value}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <span style={{ color: cat.color, fontSize: 12 }}>{cat.icon}</span>
              <span style={{ fontSize: 11, color: cat.color, letterSpacing: 1, fontWeight: 500 }}>{cat.label.toUpperCase()}</span>
              <span style={{ fontSize: 10, color: C.muted }}>({items.length})</span>
              <div style={{ flex: 1, height: 1, background: C.border }} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 12, marginBottom: 16 }}>
              {items.map((p: any) => (
                <div key={p.id} style={{
                  background: C.card, borderLeft: `3px solid ${Number(p.active) === 0 ? C.muted : cat.color}`,
                  border: `1px solid ${C.border}`, borderLeftWidth: 3,
                  borderRadius: 8, padding: 16, position: "relative",
                  opacity: Number(p.active) === 0 ? 0.55 : 1,
                }}>
                  <button onClick={() => remove(p.id)} style={{
                    position: "absolute", top: 10, right: 10,
                    background: "none", border: "none", color: C.muted, fontSize: 12,
                  }}>✕</button>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0", marginBottom: 8, paddingRight: 20 }}>
                    {p.title}
                    {Number(p.active) === 0 && (
                      <span style={{ marginLeft: 8, fontSize: 9, color: C.muted, letterSpacing: 1, fontWeight: 500 }}>
                        LEGADO INATIVO
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 9, color: (p.asset === "XAUUSD" ? C.amber : p.asset === "SOLUSD" ? "#c084fc" : C.muted), marginBottom: 6, letterSpacing: 1 }}>
                    {(p.asset || "global").toUpperCase()}
                  </div>
                  <div style={{ fontSize: 12, color: C.secondary, lineHeight: 1.7 }}>{p.body}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {legacyCount > 0 && (
        <button onClick={() => setShowLegacy(v => !v)} style={{ alignSelf: "flex-start", background: "none", border: "none", padding: 0, color: C.muted, fontSize: 11, cursor: "pointer", textDecoration: "underline" }}>
          {showLegacy ? "Esconder" : "Mostrar"} {legacyCount} {legacyCount === 1 ? "princípio inativo" : "princípios inativos"} (legado)
        </button>
      )}
    </div>
  );
}
