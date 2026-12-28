"use client";
import { useState, useEffect, type CSSProperties } from "react";
import Link from "next/link";

const C = { accent:"#4af0c4",green:"#4ade80",red:"#f87171",amber:"#fbbf24",blue:"#60a5fa",purple:"#c084fc",muted:"#475569",secondary:"#94a3b8",border:"#1e2d45",card:"#0d1929",elevated:"#111827" };

const IMG_LABELS: Record<string,string> = {
  wyckoff_reaccumulation: "Wyckoff — Exemplos Re-Acumulação",
  wyckoff_redistribution: "Wyckoff — Exemplos Re-Distribuição",
  elliott_corrections: "Elliott — Correções Simples (Zigue-Zague)",
  elliott_complex: "Elliott — Correções Complexas (Flat)",
  elliott_triangles: "Elliott — Correções Complexas (Triângulos)",
  smc_liquidity_sweep: "SMC — Liquidity Inflection Areas (Passo 1)",
  smc_choch: "SMC — Change of Character + FVG (Passo 2)",
  smc_fvg_golden_ratio: "SMC — FVG na Golden Ratio 0.618 (Passo 3)",
};

const CATEGORIES = ["Wyckoff+Elliott","Elliott+Wyckoff","ICT","SMC","Price Action","Custom"];

const SETUP_COLORS: Record<string,string> = {
  "Wyckoff+Elliott": "#4af0c4",
  "Elliott+Wyckoff": "#c084fc",
  "ICT": "#60a5fa",
  "SMC": "#fbbf24",
  "Price Action": "#4ade80",
  "Custom": "#94a3b8",
};

function ImgModal({ src, label, onClose }: { src: string; label: string; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:1000,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",cursor:"zoom-out" }}>
      <div style={{ fontSize:9,color:C.muted,letterSpacing:2,marginBottom:12 }}>{label.toUpperCase()} — CLICA PARA FECHAR</div>
      <img src={src} alt={label} style={{ maxWidth:"90vw",maxHeight:"85vh",objectFit:"contain",borderRadius:8,border:`1px solid ${C.border}` }} onClick={e=>e.stopPropagation()} />
    </div>
  );
}

const ENGINE_LABELS: Record<string, string> = {
  "xauusd-operacional": "XAUUSD · Operacional",
  "solusd-operacional": "SOLUSD · Operacional",
  "xauusd-london-structure": "XAUUSD · London Structure",
  "solusd-smc-3step": "SOLUSD · SMC 3-Step",
  "xauusd-htf-rotation": "XAUUSD · HTF Rotation",
  "solusd-htf-rotation": "SOLUSD · HTF Rotation",
};

/** Mostra se o setup corre no motor de sinais e em que estratégias (liga a /signals). */
function EngineBadge({ raw }: { raw: unknown }) {
  let ids: string[] = [];
  try { ids = JSON.parse(String(raw || "[]")); } catch { ids = []; }
  if (!Array.isArray(ids) || ids.length === 0) return null;
  return (
    <div style={{ display:"flex",flexWrap:"wrap",gap:4,marginTop:6 }} onClick={e=>e.stopPropagation()}>
      {ids.map(id => (
        <Link key={id} href={`/signals#${id}`} title="Ver o cartão deste motor em /signals"
          style={{ fontSize:9,padding:"2px 8px",borderRadius:10,background:"#052e16",color:"#4ade80",border:"1px solid #4ade8055",textDecoration:"none",fontWeight:600 }}>
          ● MOTOR · {ENGINE_LABELS[id] || id}
        </Link>
      ))}
    </div>
  );
}

type Setup = {
  id: number; name: string; category?: string; description?: string; steps?: string;
  timeframes?: string; markets?: string; confluence?: string; invalidation?: string;
  image_refs?: string; engine_strategies?: string;
};
type Perf = { setup: string; total: number; wins: number; pnl: number; avg_rr: number };
type SetupForm = Required<Omit<Setup, "id" | "engine_strategies">>;
const EMPTY_FORM: SetupForm = { name:"",category:"Custom",description:"",steps:"",timeframes:"",markets:"",confluence:"",invalidation:"",image_refs:"[]" };

const TF_RE = /\b(M1|M2|M3|M5|M15|M30|H1|H4|D1|W1|W|1m|5m|15m)\b/g;

/** Realça os timeframes (M1, H4, D1…) dentro do texto do passo. */
function WithTF({ text }: { text: string }) {
  const parts = text.split(TF_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1
          ? <span key={i} style={{ fontSize:"0.9em",padding:"0 5px",margin:"0 1px",borderRadius:3,background:"#1e293b",color:"#7dd3fc",fontWeight:600 }}>{part}</span>
          : <span key={i}>{part}</span>
      )}
    </>
  );
}

/** "Título: detalhe" → { title, detail }. Sem ":" fica tudo no título. */
function splitStep(raw: string): { title: string; detail: string } {
  const clean = raw.replace(/^\d+[.)]\s*/, "").trim();
  const i = clean.indexOf(":");
  if (i > 0 && i < 110) return { title: clean.slice(0, i).trim(), detail: clean.slice(i + 1).trim() };
  return { title: clean, detail: "" };
}

/** "a | b | c" ou "a + b + c" → lista. */
function splitList(raw: string, sep: RegExp): string[] {
  return String(raw || "").split(sep).map(x => x.trim()).filter(Boolean);
}

const imgSrc = (ref: string) => ref.startsWith("smc_") ? `/smc/${ref}.png` : `/methodology/${ref}.png`;

const label9: CSSProperties = { fontSize:9,color:C.muted,letterSpacing:1.8,textTransform:"uppercase" };

export default function SetupsPage() {
  const [setups, setSetups] = useState<Setup[]>([]);
  const [perfMap, setPerfMap] = useState<Record<string, Perf>>({});
  const [selectedId, setSelectedId] = useState<number|null>(null);
  const [editing, setEditing] = useState<Setup|null>(null);
  const [showForm, setShowForm] = useState(false);
  const [modal, setModal] = useState<{src:string;label:string}|null>(null);
  const [form, setForm] = useState<SetupForm>(EMPTY_FORM);
  const [showRefs, setShowRefs] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [done, setDone] = useState<Record<number, boolean>>({});

  const [loadErr, setLoadErr] = useState("");

  const load = () => {
    Promise.all([
      fetch("/api/setups").then(r=>{ if(!r.ok) throw new Error("setups "+r.status); return r.json(); }),
      fetch("/api/stats").then(r=>{ if(!r.ok) throw new Error("stats "+r.status); return r.json(); }),
    ]).then(([setupsData, s])=>{
      setSetups(setupsData);
      const m: Record<string, Perf> = {};
      ((s.bySetup||[]) as Perf[]).forEach(x=>{m[x.setup]=x;});
      setPerfMap(m);
      setLoadErr("");
    }).catch(e=>setLoadErr(String(e?.message||e)));
  };
  useEffect(()=>{load();},[]);

  const set = (k: keyof SetupForm) => (e: { target: { value: string } }) => setForm(f=>({...f,[k]:e.target.value}));

  const save = async () => {
    if (!form.name) return;
    const method = editing ? "PUT" : "POST";
    await fetch(`/api/setups${editing?`?id=${editing.id}`:""}`, {
      method, headers:{"Content-Type":"application/json"},
      body: JSON.stringify(editing?{...form,id:editing.id}:form),
    });
    setForm(EMPTY_FORM);
    setShowForm(false); setEditing(null); load();
  };

  const startEdit = (s: Setup) => {
    setForm({name:s.name,category:s.category||"Custom",description:s.description||"",steps:typeof s.steps==="string"?s.steps:"",timeframes:s.timeframes||"",markets:s.markets||"",confluence:s.confluence||"",invalidation:s.invalidation||"",image_refs:s.image_refs||"[]"});
    setEditing(s); setShowForm(true);
  };

  const parseSteps = (raw: unknown): string[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try { const p = JSON.parse(String(raw)); return Array.isArray(p) ? p : []; } catch { return String(raw).split("\n").filter(Boolean); }
  };

  const parseImgRefs = (raw: unknown): string[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try { const p = JSON.parse(String(raw)); return Array.isArray(p) ? p : []; } catch { return []; }
  };

  const engineIds = (s: Setup): string[] => {
    try { const ids = JSON.parse(String(s.engine_strategies || "[]")); return Array.isArray(ids) ? ids : []; } catch { return []; }
  };

  // Grupos: o que corre no motor primeiro, depois o método W/E, depois a biblioteca.
  const inEngine = setups.filter(s => engineIds(s).length > 0).sort((a, b) => engineIds(b).length - engineIds(a).length);
  const method = setups.filter(s => engineIds(s).length === 0 && ["Wyckoff+Elliott","Elliott+Wyckoff"].includes(s.category||""));
  const library = setups.filter(s => !inEngine.includes(s) && !method.includes(s));
  const groups: [string, Setup[]][] = [["No motor", inEngine], ["Método W/E", method], ["Biblioteca", library]];

  const selected = setups.find(s => s.id === selectedId) || inEngine[0] || method[0] || setups[0] || null;

  const pick = (id: number) => { setSelectedId(id); setDone({}); setShowRefs(false); };

  const steps = selected ? parseSteps(selected.steps).map(splitStep) : [];
  const imgs = selected ? parseImgRefs(selected.image_refs) : [];
  const confl = selected ? splitList(selected.confluence || "", /\s\+\s|\s\|\s/) : [];
  const inval = selected ? splitList(selected.invalidation || "", /\s\|\s/) : [];
  const p = selected ? perfMap[selected.name] : null;
  const wr = p && p.total > 0 ? Math.round((p.wins / p.total) * 100) : null;
  const col = selected ? (SETUP_COLORS[selected.category||""] || C.accent) : C.accent;
  const doneCount = steps.filter((_, i) => done[i]).length;

  return (
    <div style={{ display:"flex",flexDirection:"column",gap:18 }}>
      {modal && <ImgModal src={modal.src} label={modal.label} onClose={()=>setModal(null)} />}

      {loadErr && (
        <div style={{ background:"#3b1a1a",border:`1px solid ${C.red}55`,color:"#fca5a5",padding:"8px 12px",borderRadius:6,fontSize:12 }}>
          Falha a carregar setups: {loadErr}
        </div>
      )}

      {/* Cabeçalho */}
      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap" }}>
        <div>
          <div style={{ fontSize:22,fontWeight:600,color:C.accent }}>Setups</div>
          <div style={{ fontSize:11,color:C.muted,marginTop:2 }}>Escolhe um setup e segue os passos por ordem.</div>
        </div>
        <div style={{ display:"flex",gap:8 }}>
          <Link href="/sessao" style={{ background:"#0f4c3a",color:C.accent,border:`1px solid ${C.accent}`,padding:"7px 16px",borderRadius:4,fontSize:12,textDecoration:"none" }}>▶ Abrir sessão</Link>
          <button onClick={()=>{setShowForm(f=>!(f&&!editing));setEditing(null);}} style={{ background:"transparent",color:C.secondary,border:`1px solid ${C.border}`,padding:"7px 14px",borderRadius:4,fontSize:12 }}>
            {showForm&&!editing?"✕ Fechar":"+ Novo setup"}
          </button>
        </div>
      </div>

      <div style={{ display:"grid",gridTemplateColumns:"220px minmax(0,1fr)",gap:18,alignItems:"start" }}>
        {/* Lista de setups */}
        <nav style={{ display:"flex",flexDirection:"column",gap:14,position:"sticky",top:12 }}>
          {groups.filter(([,list]) => list.length > 0).map(([title, list]) => (
            <div key={title}>
              <div style={{ ...label9, marginBottom:6, paddingLeft:10 }}>{title}</div>
              {list.map(s => {
                const active = selected?.id === s.id;
                const c = SETUP_COLORS[s.category||""] || C.accent;
                const sp = perfMap[s.name];
                const swr = sp?.total > 0 ? Math.round((sp.wins / sp.total) * 100) : null;
                return (
                  <button key={s.id} onClick={()=>pick(s.id)} style={{
                    display:"flex",alignItems:"center",gap:8,width:"100%",textAlign:"left",
                    padding:"7px 10px",marginBottom:2,borderRadius:5,fontSize:12,cursor:"pointer",
                    background: active ? c+"18" : "transparent",
                    color: active ? "#e2e8f0" : C.secondary,
                    border: "none", borderLeft: `2px solid ${active ? c : "transparent"}`,
                  }}>
                    <span style={{ width:6,height:6,borderRadius:"50%",background:c,flexShrink:0 }} />
                    <span style={{ flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{s.name}</span>
                    {swr !== null && <span style={{ fontSize:10,color:C.muted }}>{swr}%</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Setup selecionado */}
        {selected ? (
          <div style={{ background:C.card,border:`1px solid ${C.border}`,borderRadius:10,overflow:"hidden" }}>
            {/* Identidade */}
            <div style={{ padding:"18px 22px",borderBottom:`1px solid ${C.border}`,borderTop:`3px solid ${col}` }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:16 }}>
                <div style={{ minWidth:0 }}>
                  <div style={{ display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
                    <div style={{ fontSize:18,fontWeight:700,color:"#e2e8f0" }}>{selected.name}</div>
                    <span style={{ fontSize:9,padding:"2px 10px",borderRadius:10,background:col+"22",color:col,fontWeight:600 }}>{selected.category}</span>
                  </div>
                  {selected.description && <div style={{ fontSize:12,color:C.secondary,marginTop:6,lineHeight:1.6,maxWidth:760 }}>{selected.description}</div>}
                  <EngineBadge raw={selected.engine_strategies} />
                </div>
                <button onClick={()=>startEdit(selected)} style={{ background:"transparent",color:C.muted,border:`1px solid ${C.border}`,padding:"4px 12px",borderRadius:4,fontSize:11,flexShrink:0 }}>Editar</button>
              </div>

              {/* Números + contexto numa linha */}
              <div style={{ display:"flex",gap:22,marginTop:14,flexWrap:"wrap",fontSize:11 }}>
                {selected.markets && <div><div style={label9}>Mercados</div><div style={{ color:"#e2e8f0",marginTop:2 }}>{selected.markets}</div></div>}
                {p && <>
                  <div><div style={label9}>Trades</div><div style={{ color:"#e2e8f0",marginTop:2 }}>{p.total}</div></div>
                  {wr !== null && <div><div style={label9}>Win rate</div><div style={{ marginTop:2,fontWeight:600,color:wr>=60?C.green:wr>=45?C.amber:C.red }}>{wr}%</div></div>}
                  <div><div style={label9}>P&amp;L</div><div style={{ marginTop:2,fontWeight:600,color:Number(p.pnl)>=0?C.green:C.red }}>${Number(p.pnl).toFixed(0)}</div></div>
                  <div><div style={label9}>RR médio</div><div style={{ marginTop:2,color:C.amber }}>1:{Number(p.avg_rr||0).toFixed(1)}</div></div>
                </>}
              </div>
              {selected.timeframes && (
                <div style={{ marginTop:10,fontSize:11,color:C.secondary }}>
                  <span style={{ ...label9, marginRight:8 }}>Timeframes</span><WithTF text={selected.timeframes} />
                </div>
              )}
            </div>

            {/* Passos */}
            <div style={{ padding:"20px 22px" }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16 }}>
                <div style={{ ...label9, color:col }}>Passos de entrada</div>
                {steps.length > 0 && (
                  <div style={{ display:"flex",alignItems:"center",gap:10,fontSize:10,color:C.muted }}>
                    <span>{doneCount}/{steps.length} confirmados</span>
                    {doneCount > 0 && <button onClick={()=>setDone({})} style={{ background:"transparent",border:"none",color:C.muted,fontSize:10,textDecoration:"underline",cursor:"pointer",padding:0 }}>limpar</button>}
                  </div>
                )}
              </div>

              {steps.length === 0 && <div style={{ fontSize:12,color:C.muted }}>Este setup ainda não tem passos. Usa “Editar” para os escrever.</div>}

              <ol style={{ listStyle:"none",margin:0,padding:0 }}>
                {steps.map((st, i) => {
                  const isDone = !!done[i];
                  const last = i === steps.length - 1;
                  return (
                    <li key={i} style={{ display:"flex",gap:14 }}>
                      {/* Marcador + linha */}
                      <div style={{ display:"flex",flexDirection:"column",alignItems:"center" }}>
                        <button onClick={()=>setDone(d=>({...d,[i]:!d[i]}))} title={isDone?"Desmarcar":"Marcar como confirmado"} style={{
                          width:28,height:28,borderRadius:"50%",flexShrink:0,cursor:"pointer",padding:0,
                          display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,
                          background: isDone ? col : "transparent", color: isDone ? "#04121c" : col,
                          border:`1.5px solid ${col}`,
                        }}>{isDone ? "✓" : i + 1}</button>
                        {!last && <div style={{ width:1.5,flex:1,minHeight:14,background: isDone ? col : C.border }} />}
                      </div>
                      {/* Texto */}
                      <div style={{ paddingBottom: last ? 0 : 18, paddingTop:3, opacity: isDone ? 0.55 : 1 }}>
                        <div style={{ fontSize:13,fontWeight:600,color:"#e2e8f0",lineHeight:1.45 }}><WithTF text={st.title} /></div>
                        {st.detail && <div style={{ fontSize:12,color:C.secondary,lineHeight:1.6,marginTop:3 }}><WithTF text={st.detail} /></div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Entrar só se / Não entrar se */}
            {(confl.length > 0 || inval.length > 0) && (
              <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",borderTop:`1px solid ${C.border}` }}>
                <div style={{ padding:"16px 22px",borderRight:`1px solid ${C.border}` }}>
                  <div style={{ ...label9, color:C.green, marginBottom:10 }}>✓ Entrar só com</div>
                  {confl.map((x, i) => (
                    <div key={i} style={{ display:"flex",gap:8,fontSize:12,color:C.secondary,lineHeight:1.5,marginBottom:5 }}>
                      <span style={{ color:C.green }}>•</span><span><WithTF text={x} /></span>
                    </div>
                  ))}
                  {confl.length === 0 && <div style={{ fontSize:11,color:C.muted }}>—</div>}
                </div>
                <div style={{ padding:"16px 22px",background:"#1a0d1033" }}>
                  <div style={{ ...label9, color:C.red, marginBottom:10 }}>✕ Não entrar se</div>
                  {inval.map((x, i) => (
                    <div key={i} style={{ display:"flex",gap:8,fontSize:12,color:"#fca5a5",lineHeight:1.5,marginBottom:5 }}>
                      <span>•</span><span><WithTF text={x} /></span>
                    </div>
                  ))}
                  {inval.length === 0 && <div style={{ fontSize:11,color:C.muted }}>—</div>}
                </div>
              </div>
            )}

            {/* Referências visuais (fechadas por defeito) */}
            {imgs.length > 0 && (
              <div style={{ borderTop:`1px solid ${C.border}`,padding:"12px 22px" }}>
                <button onClick={()=>setShowRefs(v=>!v)} style={{ background:"transparent",border:"none",padding:0,cursor:"pointer",...label9 }}>
                  {showRefs ? "▾" : "▸"} Referências visuais ({imgs.length})
                </button>
                {showRefs && (
                  <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",gap:10,marginTop:12 }}>
                    {imgs.map((ref:string)=>(
                      <div key={ref} onClick={()=>setModal({src:imgSrc(ref),label:IMG_LABELS[ref]||ref})}
                        style={{ background:C.elevated,borderRadius:6,overflow:"hidden",cursor:"zoom-in",border:`1px solid ${C.border}` }}>
                        <img src={imgSrc(ref)} alt={IMG_LABELS[ref]||ref}
                          style={{ width:"100%",height:90,objectFit:"cover",objectPosition:"top" }}
                          onError={e=>{(e.target as HTMLImageElement).style.display="none";}} />
                        <div style={{ padding:"5px 7px",fontSize:9,color:C.muted,lineHeight:1.3 }}>{IMG_LABELS[ref]||ref}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontSize:12,color:C.muted }}>{loadErr ? "" : "A carregar setups…"}</div>
        )}
      </div>

      {/* Biblioteca visual (fechada por defeito) */}
      <div style={{ borderTop:`1px solid ${C.border}`,paddingTop:12 }}>
        <button onClick={()=>setShowLibrary(v=>!v)} style={{ background:"transparent",border:"none",padding:0,cursor:"pointer",...label9 }}>
          {showLibrary ? "▾" : "▸"} Biblioteca visual — Elliott e Wyckoff
        </button>
        {showLibrary && (
          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(170px,1fr))",gap:10,marginTop:12 }}>
            {Object.entries(IMG_LABELS).filter(([key])=>!key.startsWith("smc_")).map(([key,label])=>(
              <div key={key} onClick={()=>setModal({src:`/methodology/${key}.png`,label})}
                style={{ background:C.elevated,border:`1px solid ${C.border}`,borderRadius:8,overflow:"hidden",cursor:"zoom-in" }}>
                <img src={`/methodology/${key}.png`} alt={label} style={{ width:"100%",height:90,objectFit:"cover",objectPosition:"top" }} />
                <div style={{ padding:"6px 8px",fontSize:9,color:C.secondary,lineHeight:1.4 }}>{label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <div style={{ background:C.card,border:`1px solid ${C.border}`,borderRadius:8,padding:20 }}>
          <div style={{ fontSize:9,color:C.muted,letterSpacing:2,marginBottom:14 }}>{editing?"EDITAR SETUP":"NOVO SETUP"}</div>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:12,marginBottom:12 }}>
            {([["name","Nome"],["category","Categoria"],["timeframes","Timeframes"],["markets","Mercados"]] as [keyof SetupForm, string][]).map(([k,l])=>(
              <div key={k}>
                <div style={{ fontSize:9,color:C.muted,letterSpacing:1.5,marginBottom:4 }}>{l.toUpperCase()}</div>
                {k==="category"
                  ?<select value={form.category} onChange={set("category")} style={{ width:"100%" }}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select>
                  :<input value={form[k]} onChange={set(k)} style={{ width:"100%" }} />
                }
              </div>
            ))}
          </div>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12 }}>
            <div><div style={{ fontSize:9,color:C.muted,letterSpacing:1.5,marginBottom:4 }}>DESCRIÇÃO</div><textarea value={form.description} onChange={set("description")} rows={3} style={{ width:"100%",resize:"vertical" }}/></div>
            <div><div style={{ fontSize:9,color:C.muted,letterSpacing:1.5,marginBottom:4 }}>CONFLUÊNCIAS</div><textarea value={form.confluence} onChange={set("confluence")} rows={3} style={{ width:"100%",resize:"vertical" }}/></div>
          </div>
          <div style={{ marginBottom:12 }}>
            <div style={{ fontSize:9,color:C.muted,letterSpacing:1.5,marginBottom:4 }}>PASSOS (JSON array ou um por linha)</div>
            <textarea value={form.steps} onChange={set("steps")} rows={6} placeholder={'["1. Passo um","2. Passo dois"]'} style={{ width:"100%",resize:"vertical" }}/>
          </div>
          <div style={{ marginBottom:16 }}>
            <div style={{ fontSize:9,color:C.muted,letterSpacing:1.5,marginBottom:4 }}>INVALIDAÇÃO</div>
            <textarea value={form.invalidation} onChange={set("invalidation")} rows={2} style={{ width:"100%",resize:"vertical" }}/>
          </div>
          <div style={{ display:"flex",gap:10,justifyContent:"flex-end" }}>
            <button onClick={()=>{setShowForm(false);setEditing(null);}} style={{ background:"transparent",color:C.muted,border:`1px solid ${C.border}`,padding:"6px 14px",borderRadius:4,fontSize:12 }}>Cancelar</button>
            <button onClick={save} style={{ background:"#0f4c3a",color:C.accent,border:`1px solid ${C.accent}`,padding:"6px 16px",borderRadius:4,fontSize:12 }}>✓ Guardar</button>
          </div>
        </div>
      )}
    </div>
  );
}
