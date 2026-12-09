/**
 * Área de Estudo: plano diário de 20–30 min que muda com o dia da semana, biblioteca de recursos
 * sugeridos e cálculo da sequência de dias. Só dados e funções puras (sem DB), para testar à parte.
 */

export type StudyAsset = "XAUUSD" | "SOLUSD" | "AMBOS";

export type StudyTopic =
  | "risco"
  | "psicologia"
  | "smc"
  | "estrutura"
  | "backtest"
  | "wyckoff"
  | "sol"
  | "elliott"
  | "geral";

export interface StudyDay {
  /** 0 = domingo … 6 = sábado (Date.getDay()). */
  weekday: number;
  label: string;
  title: string;
  topic: StudyTopic;
  asset: StudyAsset;
  optional?: boolean;
  /** O que estudar nos 15 min do tema. */
  focus: string[];
  /** Exercício concreto no gráfico. */
  exercise: string;
  /** Pergunta para a nota escrita de 5 min. */
  notePrompt: string;
}

/** Estrutura fixa de cada sessão (20–30 min). */
export const STUDY_BLOCKS = [
  { min: 5, title: "Regras e trade anterior", body: "Relê as tuas regras do ativo e revê a última trade: estava dentro do plano?" },
  { min: 15, title: "Tema do dia", body: "Estuda o tema de hoje com exemplos reais do ativo indicado." },
  { min: 5, title: "Nota escrita", body: "Escreve em 2–3 frases o que vais aplicar na próxima sessão." },
] as const;

export const TOPIC_LABELS: Record<StudyTopic, string> = {
  risco: "Risco e prop firm",
  psicologia: "Psicologia",
  smc: "SMC",
  estrutura: "Estrutura e multi-timeframe",
  backtest: "Backtest",
  wyckoff: "Wyckoff",
  sol: "SOL: funding e open interest",
  elliott: "Elliott",
  geral: "Base geral",
};

/**
 * Ordem de prioridade: mês 1 risco, psicologia e SMC; mês 2 multi-timeframe e backtest;
 * mês 3 Wyckoff e funding/open interest para SOL; Elliott fica por último.
 */
export const TOPIC_MONTH: Record<StudyTopic, number> = {
  risco: 1,
  psicologia: 1,
  smc: 1,
  geral: 1,
  estrutura: 2,
  backtest: 2,
  wyckoff: 3,
  sol: 3,
  elliott: 4,
};

export const PRIORITY_MONTHS = [
  { month: 1, title: "Mês 1", body: "Risco, psicologia (revenge trading) e SMC. É aqui que estão as tuas perdas: trades fora do plano." },
  { month: 2, title: "Mês 2", body: "Multi-timeframe (viés HTF, sessões) e backtest dos teus setups." },
  { month: 3, title: "Mês 3", body: "Wyckoff e, para SOL, funding rate e open interest." },
  { month: 4, title: "Depois", body: "Elliott, só como leitura complementar." },
];

/** Contexto fixo por ativo, mostrado no plano do dia. */
export const ASSET_CONTEXT: Record<"XAUUSD" | "SOLUSD", { status: string; tone: "ok" | "warn"; points: string[] }> = {
  XAUUSD: {
    status: "Edge confirmado dentro do plano",
    tone: "ok",
    points: [
      "O teu edge está no ouro quando segues o plano. As perdas vêm de trades fora do plano e de revenge trading.",
      "Usa os exemplos de hoje para reforçar o setup que já funciona, não para inventar setups novos.",
    ],
  },
  SOLUSD: {
    status: "Setup em validação (ainda não positivo)",
    tone: "warn",
    points: [
      "SOL segue o BTC: confirma o viés do BTC no H4 antes de olhar para SOL.",
      "Kraken Perpetual: conta com funding e taxas maker/taker no custo de cada trade.",
      "Stop mais largo em % do que no ouro, por isso o lote tem de ser menor para o mesmo risco.",
    ],
  },
};

export const STUDY_PLAN: StudyDay[] = [
  {
    weekday: 1,
    label: "Segunda",
    title: "Risco e prop firm",
    topic: "risco",
    asset: "XAUUSD",
    focus: [
      "Risco por trade fixo (% da conta) e cálculo do lote a partir da distância do stop.",
      "Regras da conta de desafio: perda diária máxima, drawdown total e objetivo.",
      "Quantas perdas seguidas aguentas antes de tocar no limite diário?",
    ],
    exercise: "Pega numa trade recente de XAUUSD e recalcula o lote correto para 0,5% e 1% de risco.",
    notePrompt: "Qual é o meu limite de perda para hoje e o que faço quando lá chegar?",
  },
  {
    weekday: 2,
    label: "Terça",
    title: "Psicologia e revenge trading",
    topic: "psicologia",
    asset: "SOLUSD",
    focus: [
      "Reconhecer o gatilho do revenge trading: perda, frustração, entrada sem setup.",
      "Regra de paragem: depois de X perdas ou de uma trade fora do plano, fecha a plataforma.",
      "Diferença entre perder dentro do plano (normal) e perder fora do plano (erro).",
    ],
    exercise: "Revê uma trade de SOL em que entraste por impulso. Escreve o que sentiste antes da entrada.",
    notePrompt: "Qual é o meu sinal de alerta antes de uma trade de vingança, e o que faço quando aparece?",
  },
  {
    weekday: 3,
    label: "Quarta",
    title: "SMC: liquidez e entradas",
    topic: "smc",
    asset: "XAUUSD",
    focus: [
      "Liquidity sweep: onde está a liquidez (máximos/mínimos iguais, sessão anterior).",
      "CHoCH / MSS: a mudança de estrutura que confirma a inversão.",
      "Order block e FVG como zona de entrada, em premium (venda) ou discount (compra).",
    ],
    exercise: "Marca no XAUUSD de ontem: sweep → MSS → FVG/OB. A entrada estava em premium ou discount?",
    notePrompt: "O que tem de estar presente no gráfico para eu considerar a entrada válida?",
  },
  {
    weekday: 4,
    label: "Quinta",
    title: "Estrutura, sessões e viés HTF",
    topic: "estrutura",
    asset: "SOLUSD",
    focus: [
      "Viés no timeframe alto (D1/H4) antes de descer para a entrada.",
      "Sessões: Ásia faz o range, Londres e Nova Iorque fazem o movimento.",
      "Para SOL: o viés do BTC no H4 manda.",
    ],
    exercise: "Define o viés H4 do BTC e do SOL desta semana. Estão alinhados?",
    notePrompt: "Qual é o meu viés para a próxima sessão e o que o invalida?",
  },
  {
    weekday: 5,
    label: "Sexta",
    title: "Revisão e backtest de um setup",
    topic: "backtest",
    asset: "XAUUSD",
    focus: [
      "Escolhe um setup e corre 10–20 ocorrências no histórico do XAUUSD.",
      "Regista entrada, stop, alvo e resultado em R, sem olhar para a direita do gráfico.",
      "Compara com as tuas trades reais: estás a executar o setup como no backtest?",
    ],
    exercise: "Backtest de 10 ocorrências do teu setup principal no ouro. Anota win rate e R médio.",
    notePrompt: "O que o backtest me diz sobre o setup, e o que mudo (ou não) na execução?",
  },
  {
    weekday: 6,
    label: "Sábado",
    title: "Wyckoff",
    topic: "wyckoff",
    asset: "SOLUSD",
    optional: true,
    focus: [
      "Fases de acumulação e distribuição (A–E).",
      "Eventos-chave: spring, upthrust, sign of strength / weakness.",
      "Ligar o spring/upthrust ao liquidity sweep que já usas.",
    ],
    exercise: "Procura um range recente de SOL no H4 e identifica as fases.",
    notePrompt: "Onde vejo Wyckoff a confirmar (ou contradizer) o meu viés atual?",
  },
  {
    weekday: 0,
    label: "Domingo",
    title: "Revisão semanal",
    topic: "geral",
    asset: "AMBOS",
    focus: [
      "Quantas trades fizeste dentro e fora do plano esta semana?",
      "Qual foi a maior perda e porque aconteceu?",
      "Uma única coisa a melhorar na próxima semana.",
    ],
    exercise: "Abre o Journal Semanal e preenche a revisão da semana.",
    notePrompt: "Qual é a única regra que vou proteger na próxima semana?",
  },
];

export function studyDayFor(weekday: number): StudyDay {
  return STUDY_PLAN.find((d) => d.weekday === weekday) ?? STUDY_PLAN[0];
}

/** Data local YYYY-MM-DD → dia da semana (0–6), sem depender do fuso do servidor. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isISODate(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
}

function shiftDay(date: string, days: number): string {
  const t = Date.parse(date + "T00:00:00Z") + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * Sequência de dias seguidos com estudo feito, a terminar hoje.
 * Se hoje ainda não está feito, a sequência de ontem continua viva (conta até ontem).
 */
export function studyStreak(doneDates: Iterable<string>, today: string): number {
  const done = new Set(doneDates);
  let day = done.has(today) ? today : shiftDay(today, -1);
  let n = 0;
  while (done.has(day)) {
    n++;
    day = shiftDay(day, -1);
  }
  return n;
}

export type ResourceKind = "livro" | "video" | "canal" | "site";

export interface SeedResource {
  title: string;
  author: string;
  kind: ResourceKind;
  topic: StudyTopic;
  /** Só links confirmados. Sem link confirmado → string vazia (mostra só nome e autor). */
  url: string;
  note: string;
}

/**
 * Sugestões iniciais. Cada título foi confirmado numa pesquisa web; os links apontam para páginas
 * que apareceram nessa pesquisa (editora, Goodreads ou o site do próprio autor/serviço).
 */
export const SEED_RESOURCES: SeedResource[] = [
  // Mês 1 — risco
  { title: "Trade Your Way to Financial Freedom", author: "Van K. Tharp", kind: "livro", topic: "risco", url: "", note: "Expectativa e dimensionamento de posição (position sizing)." },
  { title: "School of Pipsology", author: "BabyPips", kind: "site", topic: "geral", url: "https://www.babypips.com/learn/forex", note: "Curso gratuito de base: alavancagem, lote, gestão de risco." },
  // Mês 1 — psicologia
  { title: "Trading in the Zone", author: "Mark Douglas", kind: "livro", topic: "psicologia", url: "https://www.penguinrandomhouse.com/books/350665/trading-in-the-zone-by-mark-douglas/9780735201446", note: "Pensar em probabilidades; aceitar a perda dentro do plano." },
  { title: "The Mental Game of Trading", author: "Jared Tendler", kind: "livro", topic: "psicologia", url: "https://www.goodreads.com/book/show/57814130", note: "Tilt e revenge trading: como identificar e corrigir o padrão." },
  { title: "Best Loser Wins", author: "Tom Hougaard", kind: "livro", topic: "psicologia", url: "https://www.harriman-house.com/bestloserwins", note: "Saber perder bem; comportamento de um day trader de alto risco." },
  { title: "The Daily Trading Coach", author: "Brett N. Steenbarger", kind: "livro", topic: "psicologia", url: "https://www.barnesandnoble.com/w/the-daily-trading-coach-brett-n-steenbarger/1100296970", note: "101 lições curtas: boas para os 15 min de terça." },
  { title: "TraderFeed (blog)", author: "Brett N. Steenbarger", kind: "canal", topic: "psicologia", url: "https://traderfeed.blogspot.com", note: "Artigos curtos sobre psicologia e processo de trading." },
  // Mês 1 — SMC
  { title: "The Inner Circle Trader (YouTube)", author: "Michael J. Huddleston (ICT)", kind: "canal", topic: "smc", url: "https://www.youtube.com/@InnerCircleTrader", note: "Origem dos conceitos de liquidez, MSS, FVG e OB. Muito conteúdo: escolhe um tema por sessão." },
  // Mês 2 — estrutura e backtest
  { title: "Technical Analysis of the Financial Markets", author: "John J. Murphy", kind: "livro", topic: "estrutura", url: "https://www.penguinrandomhouse.com/books/350647/technical-analysis-of-the-financial-markets-by-john-j-murphy", note: "Referência de estrutura de mercado e tendência." },
  { title: "Murphy's Ten Laws of Technical Trading (PDF)", author: "John J. Murphy / StockCharts", kind: "site", topic: "estrutura", url: "https://stockcharts.com/ten-laws/murphys-ten-laws.pdf", note: "Resumo de uma página sobre tendência e timeframes." },
  { title: "Building Winning Algorithmic Trading Systems", author: "Kevin J. Davey", kind: "livro", topic: "backtest", url: "https://www.goodreads.com/book/show/20308746", note: "Como testar um setup sem enganar a ti próprio (amostra, walk-forward)." },
  // Mês 3 — Wyckoff e SOL
  { title: "The Wyckoff Methodology in Depth", author: "Rubén Villahermosa", kind: "livro", topic: "wyckoff", url: "https://www.goodreads.com/book/show/48645256", note: "Fases, eventos e esquemas de acumulação/distribuição." },
  { title: "Trading Wyckoff — vídeos", author: "Rubén Villahermosa", kind: "video", topic: "wyckoff", url: "https://tradingwyckoff.com/en/videos/", note: "Vídeos do autor do livro acima." },
  { title: "Wyckoff Analytics", author: "Wyckoff Analytics", kind: "site", topic: "wyckoff", url: "https://www.wyckoffanalytics.com", note: "Cursos e webinars sobre o método Wyckoff (inclui cripto)." },
  { title: "Kraken Pro — Funding rates", author: "Kraken", kind: "site", topic: "sol", url: "https://www.kraken.com/pro/perps/crypto-perpetuals/funding-rates", note: "Como funciona o funding nos perpétuos da Kraken." },
  { title: "Funding rates as a strategy signal", author: "Kraken Learn", kind: "site", topic: "sol", url: "https://www.kraken.com/gb/learn/futures-trading-funding-rate-strategy", note: "Ler o funding como sinal de posicionamento." },
  { title: "SOL Funding Rate", author: "CoinGlass", kind: "site", topic: "sol", url: "https://www.coinglass.com/FundingRate/SOL", note: "Funding do SOL por exchange." },
  { title: "SOL Futures (open interest)", author: "CoinGlass", kind: "site", topic: "sol", url: "https://www.coinglass.com/currencies/SOL/futures/", note: "Open interest e liquidações do SOL." },
  // Por último — Elliott
  { title: "Elliott Wave Principle", author: "A. J. Frost e Robert R. Prechter", kind: "livro", topic: "elliott", url: "https://www.goodreads.com/book/show/1008122", note: "Leitura complementar, depois dos meses 1–3." },
];

// ─── Plano adaptativo dentro do bloco de trading ───────────────────────────────────────────────
//
// O estudo não tem bloco próprio no calendário: vive dentro do bloco «Trading: Preparação e
// Estudo (P1)», de segunda a sexta, 05:30–06:00. O plano é uma fila de temas: cada dia marcado
// como feito avança para o tema seguinte; um dia não feito repete o tema na sessão seguinte.

/** Bloco de trading existente no Google Calendar (não se criam blocos novos). */
export const TRADING_BLOCK = {
  title: "Trading: Preparação e Estudo (P1) 📈",
  start: "05:30",
  end: "06:00",
  /** Dias com sessão (Date.getDay()): segunda a sexta, como a recorrência do evento. */
  weekdays: [1, 2, 3, 4, 5],
} as const;

/** Divisão dos 30 min do bloco: 25 min de estudo + 5 min de preparação do dia. */
export const BLOCK_SLOTS = [
  { from: "05:30", to: "05:35", title: "Regras e trade anterior" },
  { from: "05:35", to: "05:50", title: "Tema" },
  { from: "05:50", to: "05:55", title: "Nota escrita" },
  { from: "05:55", to: "06:00", title: "Preparação do dia: plano de trades (máx. 200 €)" },
] as const;

/**
 * Temas extra que estavam em eventos próprios de domingo («📈 Estudo Trading 3/6–6/6», removidos para
 * não haver blocos a mais). Entram na fila do bloco P1. weekday = -1: não pertencem a um dia fixo.
 */
export const EXTRA_TOPICS: StudyDay[] = [
  {
    weekday: -1, label: "Extra", title: "SMC: estrutura e liquidez", topic: "smc", asset: "XAUUSD",
    focus: [
      "BOS só com fecho de corpo; CHoCH verdadeiro vs fake CHoCH.",
      "Mapa de liquidez: PDH/PDL, PWH/PWL, máximos/mínimos iguais.",
      "Guia knowledge/guia-estudo-xau-sol.md, secções 4 (semanas 1–2) e 5 (XAUUSD).",
    ],
    exercise: "No M15 do ouro desta semana: marca os PDH/PDL varridos e encontra 3 fake CHoCH/BOS.",
    notePrompt: "Quando é que um sweep é entrada e quando é ruído?",
  },
  {
    weekday: -1, label: "Extra", title: "Wyckoff + Elliott + SMC juntos", topic: "wyckoff", asset: "AMBOS",
    focus: [
      "Ler o mesmo setup nas três linguagens e só considerar a trade quando concordam.",
      "SOLUSD: beta ao BTC, funding e liquidações (guia, secção 6).",
      "Guia, secção 1 (mapa único).",
    ],
    exercise: "3 gráficos (2 XAU, 1 SOL): leitura Wyckoff / Elliott / SMC e decisão. Passa 1 pela Análise Visual da app e compara com a IA.",
    notePrompt: "Que escola me dá mais falsos positivos?",
  },
  {
    weekday: -1, label: "Extra", title: "Execução e Daily Report Card", topic: "geral", asset: "AMBOS",
    focus: [
      "Checklist universal antes de qualquer entrada (guia, secção 9).",
      "Rever as trades do mês contra a checklist.",
      "Identificar o erro mais repetido.",
    ],
    exercise: "Passa as trades do mês pela checklist e conta quantas falham em cada ponto.",
    notePrompt: "Que regra entra no playbook e que regra sai?",
  },
];

/**
 * Fila de temas do bloco P1. A revisão semanal de domingo fica nos blocos de domingo que já existem
 * («Rever Trades», «Retrospetiva»), por isso não entra aqui.
 */
export const STUDY_QUEUE: StudyDay[] = [
  studyDayFor(1), // risco
  studyDayFor(2), // psicologia
  studyDayFor(3), // SMC: liquidez e entradas
  EXTRA_TOPICS[0], // SMC: estrutura e liquidez
  studyDayFor(4), // estrutura e viés HTF
  studyDayFor(5), // backtest
  studyDayFor(6), // Wyckoff
  EXTRA_TOPICS[1], // três escolas
  EXTRA_TOPICS[2], // execução e DRC
];

/** Primeiro dia em que o plano adaptativo conta faltas (antes disto não havia registo). */
export const PLAN_START = "2026-12-07";

export function addDays(date: string, days: number): string {
  return shiftDay(date, days);
}

export function isSessionDay(date: string): boolean {
  return (TRADING_BLOCK.weekdays as readonly number[]).includes(weekdayOf(date));
}

export interface PlannedSession {
  date: string;
  weekdayLabel: string;
  day: StudyDay;
  /** Posição na fila (0-based) — muda só quando um dia é marcado como feito. */
  queueIndex: number;
  /** true se este tema já devia ter sido estudado numa sessão anterior (dia falhado). */
  carriedOver: boolean;
}

export interface StudyPlan {
  today: string;
  todayDone: boolean;
  /** Sessões passadas (desde PLAN_START, últimos 14 dias) sem estudo marcado. */
  missed: { date: string; weekdayLabel: string }[];
  /** Temas já feitos, do mais recente para o mais antigo (últimos 14 dias). */
  studied: { date: string; title: string }[];
  next: PlannedSession[];
}

const WEEKDAY_LABEL = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/**
 * Gera as próximas `count` sessões a partir de hoje (inclui hoje se for dia de sessão e o estudo
 * ainda não estiver feito). Feito = avança na fila; não feito = o tema passa para a sessão seguinte.
 */
export function buildStudyPlan(doneDates: Iterable<string>, today: string, count = 5): StudyPlan {
  const done = [...new Set(doneDates)].filter((d) => d <= today).sort();
  const doneSet = new Set(done);
  const todayDone = doneSet.has(today);
  const n = STUDY_QUEUE.length;

  // Tema estudado em cada dia feito = posição na fila nessa altura.
  const studied = done.map((date, i) => ({ date, title: STUDY_QUEUE[i % n].title })).reverse()
    .filter((s) => s.date >= addDays(today, -13));

  const missed: StudyPlan["missed"] = [];
  for (let d = addDays(today, -14); d < today; d = addDays(d, 1)) {
    if (d >= PLAN_START && isSessionDay(d) && !doneSet.has(d)) missed.push({ date: d, weekdayLabel: WEEKDAY_LABEL[weekdayOf(d)] });
  }

  let idx = done.length; // próximo tema por estudar
  const lastMissed = missed.length ? missed[missed.length - 1].date : null;
  const lastDone = done.length ? done[done.length - 1] : null;
  // O próximo tema está em atraso se houve uma sessão falhada depois do último dia feito.
  let carried = !!lastMissed && (!lastDone || lastMissed > lastDone);

  const next: PlannedSession[] = [];
  let d = todayDone ? addDays(today, 1) : today;
  while (next.length < count) {
    if (isSessionDay(d)) {
      next.push({ date: d, weekdayLabel: WEEKDAY_LABEL[weekdayOf(d)], day: STUDY_QUEUE[idx % n], queueIndex: idx % n, carriedOver: carried });
      idx++;
      carried = false;
    }
    d = addDays(d, 1);
  }
  return { today, todayDone, missed, studied, next };
}

export const CALENDAR_MARK_START = "━━━ 📚 ESTUDO (gerado pela app) ━━━";
export const CALENDAR_MARK_END = "━━━ fim do estudo ━━━";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Texto (HTML simples do Google Calendar) a pôr na descrição do bloco P1 desse dia. */
export function calendarStudySection(s: PlannedSession, plan?: Pick<StudyPlan, "missed">): string {
  const asset = s.day.asset === "AMBOS" ? "XAUUSD + SOL" : s.day.asset;
  const lines = [
    CALENDAR_MARK_START,
    `<b>Tema: ${esc(s.day.title)}</b> (${asset})${s.carriedOver ? " — em atraso, não ficou feito na última sessão" : ""}`,
    "",
    `${BLOCK_SLOTS[0].from}–${BLOCK_SLOTS[0].to} · Regras e trade anterior (estava dentro do plano?)`,
    `${BLOCK_SLOTS[1].from}–${BLOCK_SLOTS[1].to} · ${esc(s.day.title)}:`,
    ...s.day.focus.map((f) => `• ${esc(f)}`),
    `Exercício: ${esc(s.day.exercise)}`,
    `${BLOCK_SLOTS[2].from}–${BLOCK_SLOTS[2].to} · Nota: ${esc(s.day.notePrompt)}`,
    `${BLOCK_SLOTS[3].from}–${BLOCK_SLOTS[3].to} · ${BLOCK_SLOTS[3].title}`,
  ];
  if (plan && plan.missed.length) lines.push("", `Sessões sem estudo marcado: ${plan.missed.map((m) => `${m.weekdayLabel} ${m.date.slice(8)}/${m.date.slice(5, 7)}`).join(", ")}`);
  lines.push("", "No fim, marca «Estudo de hoje feito» na página Estudo da app.", CALENDAR_MARK_END);
  return lines.join("<br>");
}

/** Substitui (ou acrescenta) a secção de estudo na descrição, sem tocar no resto do texto. */
export function mergeCalendarDescription(existing: string, section: string): string {
  const cur = existing ?? "";
  const a = cur.indexOf(CALENDAR_MARK_START);
  const b = cur.indexOf(CALENDAR_MARK_END);
  if (a !== -1 && b !== -1 && b > a) {
    return cur.slice(0, a) + section + cur.slice(b + CALENDAR_MARK_END.length);
  }
  return cur ? `${section}<br><br>${cur}` : section;
}

/**
 * Assunto do e-mail enviado ao marcar/desmarcar o estudo (sendAlertEmail acrescenta «[TradingOS] »).
 * A tarefa noturna procura «[TradingOS] Estudo feito YYYY-MM-DD» / «Estudo desmarcado YYYY-MM-DD» no Gmail;
 * para cada data conta o e-mail mais recente.
 */
export function studyEmailSubject(date: string, done: boolean): string {
  return `Estudo ${done ? "feito" : "desmarcado"} ${date}`;
}
