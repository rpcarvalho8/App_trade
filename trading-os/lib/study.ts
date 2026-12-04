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
