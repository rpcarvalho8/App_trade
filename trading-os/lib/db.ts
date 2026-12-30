import { createClient } from "@libsql/client";
import path from "path";
import fs from "fs";
import { canonicalizePair } from "@/lib/pairs";
import { SEED_RESOURCES } from "@/lib/study";

const DB_PATH = path.join(process.cwd(), "trading.db");

// Guard defensivo: valida se a base de dados existe fisicamente e não está vazia.
// Evita confusões quando o servidor arranca no diretório errado (process.cwd()
// diferente de trading-os/), caso em que uma DB nova e vazia seria criada.
try {
  const stats = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH) : null;
  if (!stats) {
    console.warn(
      `[Aviso DB] O ficheiro 'trading.db' não foi encontrado em ${DB_PATH}. ` +
        `Uma nova base de dados vazia poderá ser criada. ` +
        `Confirma que arrancaste o servidor dentro da pasta 'trading-os/'.`
    );
  } else if (stats.size === 0) {
    console.warn(
      `[Aviso DB] O ficheiro 'trading.db' em ${DB_PATH} tem 0 bytes (vazio). ` +
        `Os teus dados podem estar noutro diretório — confirma o local de arranque do servidor.`
    );
  }
} catch (e: any) {
  console.warn(`[Aviso DB] Falha ao validar '${DB_PATH}':`, e?.message || e);
}

export const db = createClient({ url: `file:${DB_PATH}` });

/**
 * O driver SQLite local é síncrono: cada comando bloqueia o servidor enquanto corre.
 * WAL + synchronous=NORMAL: escritas sem fsync a cada linha e leituras que não esperam pelas escritas.
 */
let pragmas: Promise<void> | null = null;
function ensurePragmas(): Promise<void> {
  if (!pragmas) {
    pragmas = db
      .executeMultiple(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;`)
      .catch((e: unknown) => {
        console.warn("[DB] pragmas:", e instanceof Error ? e.message : e);
      });
  }
  return pragmas;
}

/**
 * Cria tabelas e migra uma vez por processo. Antes corria ~40 comandos (com escritas) em cada
 * pedido: a página de Sinais chamava-o a cada 8 s e o servidor ficava lento.
 */
export function initDB(): Promise<void> {
  const g = globalThis as { __tosInitDB?: Promise<void> | null };
  if (!g.__tosInitDB) {
    g.__tosInitDB = ensurePragmas()
      .then(runInitDB)
      .catch((e: unknown) => {
        g.__tosInitDB = null; // tenta de novo no próximo pedido
        throw e;
      });
  }
  return g.__tosInitDB;
}

async function runInitDB() {
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      pair TEXT NOT NULL,
      direction TEXT NOT NULL,
      setup TEXT NOT NULL,
      session TEXT DEFAULT 'London',
      entry REAL NOT NULL,
      exit_price REAL,
      stop_loss REAL DEFAULT 0,
      take_profit REAL,
      risk_percent REAL DEFAULT 1,
      pnl REAL DEFAULT 0,
      rr_planned REAL,
      rr_real REAL,
      outcome TEXT DEFAULT 'WIN',
      elliott_wave TEXT DEFAULT '',
      wyckoff_phase TEXT DEFAULT '',
      wyckoff_event TEXT DEFAULT '',
      imbalance_zone TEXT DEFAULT '',
      htf_bias TEXT DEFAULT '',
      confluences TEXT DEFAULT '',
      entry_reason TEXT DEFAULT '',
      shock_type TEXT DEFAULT '',
      shock_timeframe TEXT DEFAULT '',
      management TEXT DEFAULT '',
      lesson TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      screenshot_before TEXT DEFAULT '',
      screenshot_after TEXT DEFAULT '',
      screenshot_entry TEXT DEFAULT '',
      tags TEXT DEFAULT '',
      mental_state TEXT DEFAULT 'B',
      followed_plan INTEGER DEFAULT 1,
      sleep_quality INTEGER DEFAULT 5,
      fatigue_level INTEGER DEFAULT 5,
      stress_level INTEGER DEFAULT 5,
      anxiety_level INTEGER DEFAULT 5,
      focus_level INTEGER DEFAULT 5,
      confidence_level INTEGER DEFAULT 5,
      emotional_state TEXT DEFAULT '',
      pre_session_notes TEXT DEFAULT '',
      post_trade_emotion TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS setups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT DEFAULT 'Custom',
      description TEXT DEFAULT '',
      steps TEXT DEFAULT '',
      timeframes TEXT DEFAULT '',
      markets TEXT DEFAULT '',
      confluence TEXT DEFAULT '',
      invalidation TEXT DEFAULT '',
      image_refs TEXT DEFAULT '[]',
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS principles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT DEFAULT 'general',
      asset TEXT DEFAULT 'global',
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS signals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      strategy_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      direction TEXT NOT NULL,
      entry REAL,
      stop_loss REAL,
      take_profit REAL,
      rr REAL,
      rr_min REAL,
      confluences TEXT DEFAULT '[]',
      confirmed_steps TEXT DEFAULT '[]',
      audit_json TEXT DEFAULT '{}',
      payload_json TEXT DEFAULT '{}',
      alerted INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS candle_cache (
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      time INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume REAL DEFAULT 0,
      source TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (symbol, timeframe, time)
    );

    CREATE TABLE IF NOT EXISTS mental_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      sleep_hours REAL DEFAULT 7,
      sleep_quality INTEGER DEFAULT 5,
      fatigue_level INTEGER DEFAULT 5,
      stress_level INTEGER DEFAULT 5,
      anxiety_level INTEGER DEFAULT 5,
      focus_level INTEGER DEFAULT 5,
      confidence_level INTEGER DEFAULT 5,
      mood_score INTEGER DEFAULT 5,
      physical_state TEXT DEFAULT '',
      before_session TEXT DEFAULT '',
      after_session TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weekly_journals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_start TEXT NOT NULL UNIQUE,
      week_end TEXT NOT NULL,
      overall_grade TEXT DEFAULT 'B',
      pnl_total REAL DEFAULT 0,
      trades_count INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      violations INTEGER DEFAULT 0,
      best_trade TEXT DEFAULT '',
      worst_trade TEXT DEFAULT '',
      technical_review TEXT DEFAULT '',
      psychological_review TEXT DEFAULT '',
      rule_compliance TEXT DEFAULT '',
      setups_analysis TEXT DEFAULT '',
      goals_met TEXT DEFAULT '',
      goals_next_week TEXT DEFAULT '',
      mindset_notes TEXT DEFAULT '',
      lessons TEXT DEFAULT '',
      avg_sleep REAL DEFAULT 0,
      avg_stress REAL DEFAULT 0,
      avg_focus REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      period TEXT NOT NULL,
      analysis TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Migrate ai_analyses for weekly reports (safe if columns already exist).
  const aiCols = await db.execute("PRAGMA table_info(ai_analyses)");
  const aiColNames = aiCols.rows.map((r: any) => r.name);
  if (!aiColNames.includes("week_start")) {
    await db.execute("ALTER TABLE ai_analyses ADD COLUMN week_start TEXT DEFAULT ''");
  }
  if (!aiColNames.includes("week_end")) {
    await db.execute("ALTER TABLE ai_analyses ADD COLUMN week_end TEXT DEFAULT ''");
  }

  const prinCols = await db.execute("PRAGMA table_info(principles)");
  const prinColNames = prinCols.rows.map((r: any) => r.name);
  if (!prinColNames.includes("asset")) {
    await db.execute("ALTER TABLE principles ADD COLUMN asset TEXT DEFAULT 'global'");
  }
  if (!prinColNames.includes("active")) {
    await db.execute("ALTER TABLE principles ADD COLUMN active INTEGER DEFAULT 1");
  }

  await migrateSignalJournal();
  await seedSetups();
  await linkSetupsToEngine();
  await ensurePrinciples();
  await deactivateLegacyChockPrinciple();
}

/** Acrescenta colunas que faltem (migração aditiva, nunca apaga dados). */
async function addColumns(table: string, cols: Array<[string, string]>): Promise<void> {
  const info = await db.execute(`PRAGMA table_info(${table})`);
  const have = new Set(info.rows.map((r: any) => String(r.name)));
  for (const [name, def] of cols) {
    if (!have.has(name)) await db.execute(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
  }
}

/**
 * Sinais do motor → journal.
 *  - trades: linha com outcome='PENDING' ("Pendente de Validação") criada no momento do sinal.
 *  - signal_events: contra-triggers (invalidação, expiração, sinal oposto) ligados ao sinal original,
 *    NUNCA como trade nova (não entram em Win Rate nem Profit Factor).
 *  - settings: capital da conta guardado no servidor, para o motor calcular o lote.
 */
async function migrateSignalJournal(): Promise<void> {
  await addColumns("trades", [
    ["signal_id", "INTEGER"],
    ["signal_status", "TEXT DEFAULT ''"],
    ["tp1", "REAL"],
    ["lot_suggested", "REAL"],
    ["max_stop", "REAL"],
    ["executable", "INTEGER"],
    ["expires_at", "TEXT"],
    ["invalidation_price", "REAL"],
    // Fase 2: custos por trade, na moeda da conta (positivo = pago).
    ["commission", "REAL"],
    ["swap_funding", "REAL"],
    // Spread na entrada, em unidades de preço.
    ["spread_pts", "REAL"],
    // P&L líquido já somado ao capital da conta (para não contar duas vezes ao editar a trade).
    ["equity_applied", "REAL"],
    ["equity_account", "TEXT"],
  ]);
  await addColumns("signals", [
    ["status", "TEXT DEFAULT 'active'"],
    ["expires_at", "TEXT"],
    ["invalidation_price", "REAL"],
    ["trade_id", "INTEGER"],
  ]);
  await addColumns("setups", [["engine_strategies", "TEXT DEFAULT '[]'"]]);
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS signal_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      signal_id INTEGER NOT NULL,
      trade_id INTEGER,
      strategy_id TEXT,
      symbol TEXT,
      type TEXT NOT NULL,
      reason TEXT DEFAULT '',
      price REAL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_signal_events_signal ON signal_events(signal_id);
    CREATE TABLE IF NOT EXISTS trade_accounts (
      name TEXT PRIMARY KEY,
      kind TEXT NOT NULL DEFAULT 'broker',
      currency TEXT NOT NULL DEFAULT 'USD',
      symbols TEXT NOT NULL DEFAULT '',
      equity REAL,
      peak_equity REAL,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
  // Fase 3: regras de prop firm por conta.
  await addColumns("trade_accounts", [
    ["start_balance", "REAL"],
    ["daily_dd_pct", "REAL"],
    ["max_dd_pct", "REAL"],
    ["max_dd_type", "TEXT DEFAULT 'static'"],
    ["profit_target_pct", "REAL"],
    ["day_start_equity", "REAL"],
    ["day_start_date", "TEXT"],
    ["reset_hour_utc", "INTEGER DEFAULT 22"],
    ["phase", "TEXT"],
  ]);
  // Contas iniciais só numa base vazia: ouro no desafio FundingPips, SOL na Kraken.
  const n = await db.execute("SELECT COUNT(*) AS n FROM trade_accounts");
  if (Number((n.rows[0] as any)?.n) === 0) {
    await db.batch(
      [
        { sql: "INSERT OR IGNORE INTO trade_accounts (name, kind, currency, symbols) VALUES (?,?,?,?)", args: ["FundingPips", "prop", "USD", "XAUUSD"] },
        { sql: "INSERT OR IGNORE INTO trade_accounts (name, kind, currency, symbols) VALUES (?,?,?,?)", args: ["Kraken", "broker", "USD", "SOLUSD"] },
      ],
      "write"
    );
  }
  // Desafio FundingPips 5k Two Step (Fase 1): 5% diário do equity de início do dia, 10% total estático, target 8%.
  await db.execute(
    `UPDATE trade_accounts SET start_balance=5000, daily_dd_pct=5, max_dd_pct=10, max_dd_type='static',
       profit_target_pct=8, reset_hour_utc=22, phase='Fase 1'
     WHERE name='FundingPips' AND kind='prop' AND start_balance IS NULL`
  );
  await migrateChallenges();
  await ensureStudyTables();
}

/**
 * Área de Estudo: um registo por dia (feito + nota curta) e a biblioteca de recursos.
 * As sugestões iniciais entram uma única vez; se o Rui as apagar, não voltam.
 */
async function ensureStudyTables(): Promise<void> {
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS study_log (
      date TEXT PRIMARY KEY,
      done INTEGER NOT NULL DEFAULT 0,
      note TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS study_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'livro',
      topic TEXT NOT NULL DEFAULT 'geral',
      url TEXT DEFAULT '',
      note TEXT DEFAULT '',
      suggested INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  if ((await getSetting("study_resources_seeded")) === "1") return;
  await db.batch(
    SEED_RESOURCES.map((r) => ({
      sql: "INSERT INTO study_resources (title, author, kind, topic, url, note, suggested) VALUES (?,?,?,?,?,?,1)",
      args: [r.title, r.author, r.kind, r.topic, r.url, r.note],
    })),
    "write"
  );
  await setSetting("study_resources_seeded", "1");
}

/**
 * Ciclo de vida dos desafios: cada conta tem estado (activa / falhado / passado) e cada trade fica
 * presa à conta onde foi feita. Assim, ao abrir um desafio novo, as trades do desafio falhado
 * não passam para o novo (nem o capital, nem as estatísticas).
 */
async function migrateChallenges(): Promise<void> {
  await addColumns("trade_accounts", [
    ["status", "TEXT DEFAULT 'active'"],
    ["started_at", "TEXT"],
    ["ended_at", "TEXT"],
  ]);
  await addColumns("trades", [["account", "TEXT"]]);
  // Prontidão diária (Intervals.icu): cor do dia e cor gravada em cada trade.
  await db.execute(`CREATE TABLE IF NOT EXISTS readiness_days (
      date TEXT PRIMARY KEY,
      color TEXT NOT NULL,
      reasons TEXT DEFAULT '[]',
      hrv REAL, hrv_base REAL, hrv_sd REAL, hrv7 REAL,
      rhr REAL, rhr_base REAL, sleep_h REAL,
      updated_at TEXT
    )`);
  await addColumns("trades", [["readiness", "TEXT"]]);
  await addColumns("readiness_days", [["extra", "TEXT"]]);
  // Notas do dia (como me sinto agora): várias por dia, cada trade lê as do seu dia.
  await db.execute(`CREATE TABLE IF NOT EXISTS day_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_day_notes_date ON day_notes(date)");
  // Trades antigas: a conta onde o P&L já entrou.
  await db.execute("UPDATE trades SET account=equity_account WHERE (account IS NULL OR account='') AND equity_account IS NOT NULL AND equity_account!=''");
  const accts = await db.execute("SELECT name, symbols FROM trade_accounts WHERE COALESCE(status,'active')='active'");
  const owner = new Map<string, string>();
  for (const row of accts.rows as unknown as Array<{ name: unknown; symbols: unknown }>) {
    for (const sym of String(row.symbols || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean)) owner.set(sym, String(row.name));
  }
  // Só trades ainda abertas (pendentes/em curso) vão para a conta activa do par. Trades fechadas sem P&L aplicado
  // são de antes do registo de contas (ex.: XTB) — ficam sem conta; atribuis no journal se quiseres.
  const orphans = await db.execute("SELECT id, pair FROM trades WHERE (account IS NULL OR account='') AND outcome IN ('PENDING','RUNNING')");
  for (const t of orphans.rows as unknown as Array<{ id: number; pair: string }>) {
    const name = owner.get(canonicalizePair(t.pair));
    if (name) await db.execute({ sql: "UPDATE trades SET account=? WHERE id=?", args: [name, t.id] });
  }
}

export async function getSetting(key: string): Promise<string | null> {
  const r = await db.execute({ sql: "SELECT value FROM settings WHERE key=?", args: [key] });
  const v = (r.rows[0] as any)?.value;
  return v == null ? null : String(v);
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.execute({
    sql: `INSERT INTO settings (key,value,updated_at) VALUES (?,?,datetime('now'))
          ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`,
    args: [key, value],
  });
}

/**
 * Liga cada setup do catálogo às estratégias que o motor corre (ids em lib/strategies/*.json).
 * O "Liquidity Sweep" não é um motor próprio: é um passo do London Structure (XAU) e do SMC 3-Step (SOL).
 */
export const SETUP_ENGINE_LINKS: Record<string, string[]> = {
  "XAUUSD — London Structure": ["xauusd-london-structure"],
  "SMC 3-Step Scalping": ["xauusd-operacional", "solusd-operacional", "solusd-smc-3step"],
  "HTF Imbalance Rotation": ["xauusd-htf-rotation", "solusd-htf-rotation"],
  "Liquidity Sweep": ["xauusd-london-structure", "solusd-smc-3step"],
};

async function linkSetupsToEngine(): Promise<void> {
  for (const [name, ids] of Object.entries(SETUP_ENGINE_LINKS)) {
    await db.execute({ sql: "UPDATE setups SET engine_strategies=? WHERE name=?", args: [JSON.stringify(ids), name] });
  }
  // O sweep genérico era de Forex; no motor só corre em XAUUSD e SOLUSD.
  await db.execute({
    sql: `UPDATE setups SET markets='XAUUSD, SOLUSD',
            description='Sweep de liquidez (BSL/SSL) com fecho de volta. No motor é o passo 3 do London Structure (XAU, M15) e o passo 1 do SMC 3-Step (SOL, 15m).'
          WHERE name='Liquidity Sweep' AND markets='Forex'`,
  });
}

async function seedSetups() {
  const setups = [
    {
      name: "W-E Macro Flow",
      category: "Wyckoff+Elliott",
      description: "Leitura macro Wyckoff-first combinada com Elliott Wave. Entry em chock nos imbalances macro. Confluência máxima — todos os timeframes alinhados.",
      steps: JSON.stringify([
        "1. Identificar a onda Elliott na macro (D1/W): determinar se impulso (1-3-5) ou correção (A-B-C, flat, triangle). Marcar onde estamos na contagem.",
        "2. Assinalar estrutura Wyckoff na macro: Acumulação, Distribuição, Re-acumulação ou Re-distribuição. Identificar a fase atual (A/B/C/D/E).",
        "3. Identificar Imbalances/Fair Values na macro (H4/D1): marcar FVGs e zonas de desequilíbrio não preenchidas. Estas são as zonas-alvo de entrada.",
        "4. Timeframes intermédios (H1/H4): identificar estruturas Wyckoff em curso — tipo, fase atual, eventos presentes (Spring/UTAD/SOS/SOW).",
        "5. Aguardar chock (Spring ou UTAD) nos M2/M5 dentro da região de imbalance macro. Confirmar com volume e SOS/SOW bar. SL além do chock."
      ]),
      timeframes: "D1/W (Elliott+Wyckoff macro) | H4/H1 (Wyckoff estrutura) | M15/M5/M2 (entrada)",
      markets: "Forex, Indices, Crypto, Futuros",
      confluence: "Onda Elliott clara + Wyckoff fase D/E + FVG H4 + Spring/UTAD M5 + volume + SOS/SOW bar",
      invalidation: "Onda Elliott ambígua | Wyckoff Fase B | Sem imbalance | Chock sem volume | Contra HTF bias",
      image_refs: JSON.stringify(["wyckoff_reaccumulation","wyckoff_redistribution","elliott_corrections","elliott_complex","elliott_triangles"])
    },
    {
      name: "E-W Impulse Rider",
      category: "Elliott+Wyckoff",
      description: "Leitura macro Elliott-first. Identifica a onda, valida com Wyckoff macro, procura padrões corretivos intermédios e entra no chock dentro do imbalance macro.",
      steps: JSON.stringify([
        "1. Identificar a onda Elliott na macro (D1/W): contar ondas, determinar posição. Marcar níveis de Fibonacci da onda em curso.",
        "2. Assinalar estrutura Wyckoff na macro (D1/H4): validar contexto direcional da onda Elliott identificada.",
        "3. Identificar Imbalances/Fair Values na macro (H4/D1): marcar FVGs que coincidem com retrocessos de Fibonacci.",
        "4. Timeframes intermédios (H1/H4): identificar padrão Elliott — flat irregular, retração regular, triângulo, ABCD, ABC. Medir extensões Fibonacci para TP.",
        "5. Aguardar chock (Spring/UTAD) nos M2/M5 dentro da região de imbalance + Fibonacci. Confirmar com SOS/SOW bar. SL além do chock."
      ]),
      timeframes: "D1/W (Elliott + Wyckoff) | H4/H1 (padrão corretivo Elliott) | M5/M2 (entrada chock)",
      markets: "Forex, Indices, Crypto, Futuros",
      confluence: "Elliott clara + padrão corretivo completo + FVG na zona Fibonacci + Chock M5 + SOS/SOW bar",
      invalidation: "Contagem Elliott ambígua | Padrão corretivo incompleto | Sem FVG | Chock sem confirmação",
      image_refs: JSON.stringify(["elliott_corrections","elliott_complex","elliott_triangles","wyckoff_reaccumulation","wyckoff_redistribution"])
    },
    {
      name: "ICT MSS + OB",
      category: "ICT",
      description: "Market Structure Shift seguido de reentrada no Order Block.",
      steps: JSON.stringify([
        "1. Identificar trend dominante no H4/D1 — determinar bias geral",
        "2. Aguardar MSS (Market Structure Shift / BOS) no H1",
        "3. Identificar o Order Block que causou o MSS",
        "4. Aguardar retorno ao OB com diminuição de volume",
        "5. Confirmar rejeição no M15/M5 com vela de inversão",
        "6. SL abaixo/acima do OB | TP no próximo nível de liquidez"
      ]),
      timeframes: "D1/H4 (bias) | H1 (MSS) | M15/M5 (entrada)",
      markets: "Forex, Indices",
      confluence: "BOS H4 + OB H1 + FVG M15 + Volume decrescente no retorno",
      invalidation: "Vela fecha dentro do OB | OB violado sem recuperação",
      image_refs: "[]"
    },
    {
      name: "FVG + OB",
      category: "ICT",
      description: "Fair Value Gap combinado com Order Block.",
      steps: JSON.stringify([
        "1. Identificar FVG no H1 após movimento impulsivo",
        "2. Verificar OB na zona do FVG (confluência)",
        "3. Aguardar retorno à zona",
        "4. Confirmar rejeição no M15",
        "5. Entrar na sobreposição FVG+OB com SL além da zona"
      ]),
      timeframes: "H4/H1 (FVG+OB) | M15 (confirmação)",
      markets: "Forex, Indices, Crypto",
      confluence: "FVG + OB alinhados + EQH/EQL como target",
      invalidation: "Preço fecha através do FVG | OB sem rejeição",
      image_refs: "[]"
    },
    {
      name: "Liquidity Sweep",
      category: "ICT",
      description: "Sweep de liquidez (BSL/SSL) seguido de reversão.",
      steps: JSON.stringify([
        "1. Identificar pool de liquidez clara (EQH/EQL, highs/lows anteriores)",
        "2. Aguardar sweep com wick pronunciado",
        "3. Confirmar CISD no M15",
        "4. Entrada após close de confirmação",
        "5. SL acima/abaixo do wick | TP no nível oposto"
      ]),
      timeframes: "H4/H1 | M15/M5",
      markets: "Forex",
      confluence: "Sweep limpo + CISD M15 + FVG na direção",
      invalidation: "Preço continua na direção do sweep",
      image_refs: "[]"
    },
    {
      name: "XAUUSD — London Structure",
      category: "ICT",
      description: "Playbook único de sessão para XAUUSD: bias H4 + sweep/MSS M15 + entrada M5. Janela London / London+NY. R:R mínimo 1:2. Elliott fica na revisão, não na entrada.",
      steps: JSON.stringify([
        "1. Calendário: nenhum high-impact US nos próximos 30 min (NFP, CPI, FOMC, Powell).",
        "2. Bias H4 claro (não Fase B / range incerto).",
        "3. Sweep de liquidez M15 (EQH/EQL) com fecho de volta.",
        "4. CISD / MSS M15 na direção do bias H4.",
        "5. Zona de entrada: OB ou FVG M5 que causou o MSS.",
        "6. GATE R:R: até liquidez oposta H1/M15 ≥ 2.0. Senão rejeitar.",
        "7. Risco 1% (0.5% se score mental < 5). SL além do sweep. TP1 50% em 1R → BE."
      ]),
      timeframes: "H4 (bias) | M15 (sweep + MSS) | M5 (entrada)",
      markets: "XAUUSD",
      confluence: "Bias H4 + Sweep M15 + MSS/CISD + OB/FVG M5 + R:R ≥ 2.0 + janela London/NY + sem notícia US 30m",
      invalidation: "Vela fecha através da zona | Notícia a sair | H4 vira contra | Fase B | R:R < 2.0 | 2 losses seguidos | 2 trades no dia | DD diário ≥ 1.5%",
      image_refs: "[]"
    },
    {
      name: "HTF Imbalance Rotation",
      category: "SMC",
      description: "Rotação entre FVG/OB frescas de H4/H1 a favor do bias, com entrada no MSS do M5. Corre no motor para XAUUSD e SOLUSD.",
      steps: JSON.stringify([
        "1. Calendário: sem notícia forte nos próximos 30 min.",
        "2. Preço toca uma FVG ou OB fresca de H4/H1 a favor do bias (alerta ARMADO).",
        "3. MSS no M5 dentro da zona (sinal com PE/SL/TP).",
        "4. SL no extremo do toque; TP na zona oposta, entre 2R e 4R.",
      ]),
      timeframes: "H4 (bias) | H1 (zonas) | M5 (entrada)",
      markets: "XAUUSD, SOLUSD",
      confluence: "Bias H4 + zona H4/H1 fresca + MSS M5 + R:R ≥ 2",
      invalidation: "Zona partida (M15 fecha para lá) | bias H4 muda | notícia forte",
      image_refs: "[]"
    },
    {
      name: "SMC 3-Step Scalping",
      category: "SMC",
      description: "Playbook oficial de SOLUSD. Sequência obrigatória: Sweep 15m → ChoCH 1m com volume → FVG 1m na Golden Ratio. R:R ≥ 3.0. Sem pular etapas.",
      steps: JSON.stringify([
        "PASSO 1 — HTF 15m (Direção): Identificar Liquidity Sweep. Preço viola máximo ou mínimo chave de 15m mas fecha de volta para dentro (wick de desvio). Tolerância ≤ 0.2% do preço. Janela ativa: máximo 30 velas de 1m. RSI confluente valorizado.",
        "PASSO 2 — LTF 1m (Confirmação): Após o toque na zona de 15m, aguardar Change of Character (ChoCH) claro no gráfico de 1m. ChoCH Bullish = close acima do último Lower High. ChoCH Bearish = close abaixo do último Higher Low. OBRIGATÓRIO: volume da vela do ChoCH > média 20 velas × 1.5. Janela ativa: máximo 20 velas de 1m após o Passo 1.",
        "PASSO 3 — Execução 1m (Entrada Precisa): Traçar Fibonacci do início ao extremo do impulso do ChoCH. Identificar FVG de 1m (gap high[2] < low[0], mínimo 0.10% do preço) que coincida com a Golden Ratio 0.618–0.786. Colocar ordem LIMITE no topo do FVG (Long) ou base do FVG (Short).",
        "GATE R:R — Antes de confirmar: calcular R:R disponível até ao próximo pool de liquidez oposta de 15m. SE R:R < 3.0 → REJEITAR o setup sem exceções.",
        "GESTÃO — SL Agressivo: 1 tick além do fundo/topo do FVG (apenas se FVG > 0.15%). SL Conservador: 1 tick além do extremo do impulso do ChoCH. TP Parcial (50%) no 1:2 → mover SL para Break-Even. TP Final (50%) no 1:3+ ou liquidez oposta de 15m."
      ]),
      timeframes: "15m (Direção + Liquidez) | 1m (ChoCH + FVG + Execução)",
      markets: "SOLUSD",
      confluence: "15m Liquidity Sweep ativo + 1m ChoCH com volume × 1.5 + FVG de 1m na Golden Ratio 0.618–0.786 + R:R disponível ≥ 3.0 + Spread < 50% do FVG",
      invalidation: "Sem Liquidity Sweep de 15m claro | ChoCH sem spike de volume | FVG fora da zona 0.618–0.786 | R:R calculado < 3.0 | ATR > 1.5% (volatilidade extrema) | Anúncio macro de alto impacto nos próximos 30m | Drawdown diário ≥ 3% | Spread > 50% do FVG",
      image_refs: JSON.stringify(["smc_liquidity_sweep", "smc_choch", "smc_fvg_golden_ratio"])
    }
  ];

  for (const s of setups) {
    // Não sobrescrever setups que o utilizador já editou — só inserir se o nome ainda não existir.
    await db.execute({
      sql: `INSERT INTO setups (name,category,description,steps,timeframes,markets,confluence,invalidation,image_refs)
            VALUES (?,?,?,?,?,?,?,?,?)
            ON CONFLICT(name) DO NOTHING`,
      args: [s.name,s.category,s.description,s.steps,s.timeframes,s.markets,s.confluence,s.invalidation,s.image_refs],
    });
  }

  // Migração pontual: SMC antigo falava em SOL/USDT; o playbook oficial é SOLUSD.
  await db.execute({
    sql: `UPDATE setups SET markets = 'SOLUSD' WHERE name = 'SMC 3-Step Scalping' AND (markets LIKE '%SOL/USDT%' OR markets = '')`,
  });
}

const PRINCIPLE_SEED: Array<[string, string, string, string]> = [
  ["Só trades com setup catalogado","Nunca entrar sem o playbook do ativo (XAUUSD London Structure ou SOLUSD SMC 3-Step). O resto é estudo.","discipline","global"],
  ["Pausa após 2 losses consecutivos","30 minutos de pausa obrigatória após 2 perdas — em qualquer ativo.","risk","global"],
  ["Risk máximo 1% por trade","Nunca arriscar mais de 1%. Score mental <5: máximo 0.5%.","risk","global"],
  ["Sem trading com sono <6h ou stress >7","Condições de não-trading.","psychology","global"],
  ["Estado mental D = sem trading","Fechar plataforma, sem exceções.","psychology","global"],
  ["Sem trading antes de High Impact News","Fechar posições 30min antes de NFP, CPI, FOMC. Crítico em XAUUSD.","risk","global"],
  ["Journal obrigatório em cada trade","Registo completo depois da execução — não durante o setup.","discipline","global"],
  ["Revisão semanal todo domingo","Journal semanal, ajustar metas.","discipline","global"],
  ["Elliott + Wyckoff na revisão, não na entrada","Contagem e fases ficam no journal/domingo. Na sessão só gates SIM/NÃO.","strategy","global"],
  ["Chock obrigatório para entrar","[LEGADO INATIVO] Sem Spring/UTAD nos M5/M2: sem entrada. Aplicava-se a setups Wyckoff. O playbook oficial XAUUSD (London Structure / ICT) NÃO exige Chock — mantido só para histórico.","strategy","XAUUSD"],
  ["XAUUSD: máximo 2 trades por dia","Após 2 trades em ouro, encerrar a sessão desse ativo.","discipline","XAUUSD"],
  ["XAUUSD: R:R mínimo 1:2","Até à liquidez oposta H1/M15. Abaixo de 2.0: rejeitar. Não forçar 3R em ouro.","risk","XAUUSD"],
  ["XAUUSD: drawdown diário máx 1.5%","Parar XAUUSD ao atingir 1.5% de DD no dia.","risk","XAUUSD"],
  ["XAUUSD: só London / London+NY","Fora da janela: observação. Sem execução.","discipline","XAUUSD"],
  ["Máximo 3 trades por dia","Após 3 trades em SOLUSD (SMC 3-Step), encerrar a sessão desse ativo.","discipline","SOLUSD"],
  ["SMC 3-Step: R:R mínimo 1:3 obrigatório","Nunca entrar se o R:R até à liquidez oposta de 15m for inferior a 3.0. Sem exceções.","risk","SOLUSD"],
  ["SMC 3-Step: 3 passos obrigatoriamente sequenciais","O Passo 2 (ChoCH) só é válido após o Passo 1 (Sweep). O Passo 3 (FVG) só é válido após o Passo 2. Nunca pular etapas.","strategy","SOLUSD"],
  ["SMC 3-Step: drawdown diário máx 3%","Parar SOLUSD ao atingir 3% de drawdown no dia.","risk","SOLUSD"],
];

async function seedPrinciples() {
  for (const p of PRINCIPLE_SEED) {
    await db.execute({ sql:`INSERT INTO principles (title,body,category,asset) VALUES (?,?,?,?)`, args:p });
  }
}

async function ensurePrinciples() {
  const cnt = await db.execute("SELECT COUNT(*) as c FROM principles");
  if ((cnt.rows[0] as any).c === 0) {
    await seedPrinciples();
    return;
  }

  for (const p of PRINCIPLE_SEED) {
    const existing = await db.execute({ sql: "SELECT id FROM principles WHERE title=?", args: [p[0]] });
    if (existing.rows.length === 0) {
      await db.execute({ sql:`INSERT INTO principles (title,body,category,asset) VALUES (?,?,?,?)`, args:p });
    }
  }

  const assetByTitle: Record<string, string> = {
    "Chock obrigatório para entrar": "XAUUSD",
    "SMC 3-Step: R:R mínimo 1:3 obrigatório": "SOLUSD",
    "SMC 3-Step: 3 passos obrigatoriamente sequenciais": "SOLUSD",
    "SMC 3-Step: drawdown diário máx 3%": "SOLUSD",
    "Máximo 3 trades por dia": "SOLUSD",
  };
  for (const [title, asset] of Object.entries(assetByTitle)) {
    await db.execute({ sql: "UPDATE principles SET asset=? WHERE title=? AND (asset IS NULL OR asset='' OR asset='global')", args: [asset, title] });
  }
}

/**
 * Desativa o princípio "Chock obrigatório" associado a XAUUSD.
 * Mantém o registo (legado inativo) — não apaga do histórico.
 * O setup London Structure (ICT) não usa Chock; só W-E / E-W Wyckoff o usavam.
 */
async function deactivateLegacyChockPrinciple(): Promise<void> {
  await db.execute({
    sql: `UPDATE principles
          SET active = 0,
              body = CASE
                WHEN body LIKE '%LEGADO INATIVO%' THEN body
                ELSE '[LEGADO INATIVO] ' || body
              END
          WHERE title = 'Chock obrigatório para entrar'
            AND (asset = 'XAUUSD' OR asset IS NULL OR asset = '' OR asset = 'global')`,
  });
  // Nota no setup London Structure: garantir que confluence/invalidation não listam Chock.
  await db.execute({
    sql: `UPDATE setups
          SET confluence = REPLACE(REPLACE(confluence, ' + Chock M5', ''), 'Chock M5 + ', ''),
              invalidation = REPLACE(REPLACE(invalidation, ' | Chock sem confirmação', ''), 'Chock sem confirmação | ', '')
          WHERE name = 'XAUUSD — London Structure'`,
  });
}
