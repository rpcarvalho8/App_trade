import { NextRequest, NextResponse } from "next/server";
import { initDB } from "@/lib/db";
import { deleteAccount, getEurUsd, listAccounts, restartChallenge, upsertAccount, type RulesPatch } from "@/lib/accounts-db";
import { propStatus } from "@/lib/prop-rules";
import { isAccountKind, isAccountStatus, isOpenAccount, parseSymbols } from "@/lib/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Contas (prop firm ou corretora) com capital no servidor + EUR/USD actual. */
export async function GET() {
  await initDB();
  const [accounts, eurusd] = await Promise.all([listAccounts(), getEurUsd()]);
  const now = Date.now();
  const prop = accounts.filter((a) => isOpenAccount(a)).map((a) => propStatus(a, now)).filter(Boolean);
  return NextResponse.json({ accounts, eurusd, prop });
}

/**
 * Cria ou actualiza uma conta:
 * { name, equity?, currency?: "EUR"|"USD", kind?: "prop"|"broker", symbols?: ["XAUUSD"], rename? }.
 * Atribuir um activo a uma conta tira-o da conta onde estava.
 */
export async function PUT(req: NextRequest) {
  await initDB();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 40) return NextResponse.json({ error: "nome da conta em falta" }, { status: 400 });
  const equity = b.equity === undefined || b.equity === "" || b.equity === null ? undefined : Number(b.equity);
  if (equity !== undefined && (!Number.isFinite(equity) || equity < 0)) {
    return NextResponse.json({ error: "capital inválido" }, { status: 422 });
  }
  if (b.status !== undefined && !isAccountStatus(b.status)) {
    return NextResponse.json({ error: "estado tem de ser active, failed, passed ou funded" }, { status: 422 });
  }
  if (b.started_at !== undefined && b.started_at !== null && b.started_at !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.started_at))) {
    return NextResponse.json({ error: "data de início inválida (AAAA-MM-DD)" }, { status: 422 });
  }
  if (b.kind !== undefined && !isAccountKind(b.kind)) return NextResponse.json({ error: "tipo tem de ser prop ou broker" }, { status: 422 });
  if (b.currency !== undefined && b.currency !== "EUR" && b.currency !== "USD") {
    return NextResponse.json({ error: "moeda tem de ser EUR ou USD" }, { status: 422 });
  }
  let rules: RulesPatch | undefined;
  if (b.rules && typeof b.rules === "object") {
    const r = b.rules as Record<string, unknown>;
    const bad = (k: string, min: number, max: number) => {
      if (!(k in r) || r[k] === null || r[k] === "") return false;
      const n = Number(r[k]);
      return !Number.isFinite(n) || n < min || n > max;
    };
    if (bad("start_balance", 0, 1e9) || bad("day_start_equity", 0, 1e9)) return NextResponse.json({ error: "valor de capital inválido" }, { status: 422 });
    if (bad("daily_dd_pct", 0, 100) || bad("max_dd_pct", 0, 100) || bad("profit_target_pct", 0, 1000)) {
      return NextResponse.json({ error: "percentagem inválida" }, { status: 422 });
    }
    if (bad("reset_hour_utc", 0, 23)) return NextResponse.json({ error: "hora de reset entre 0 e 23 (UTC)" }, { status: 422 });
    rules = r as RulesPatch;
  }
  const acct = await upsertAccount(name, {
    rules,
    equity,
    currency: b.currency as "EUR" | "USD" | undefined,
    kind: isAccountKind(b.kind) ? b.kind : undefined,
    symbols: b.symbols === undefined ? undefined : parseSymbols(b.symbols),
    rename: typeof b.rename === "string" ? b.rename.slice(0, 40) : undefined,
    status: isAccountStatus(b.status) ? b.status : undefined,
    started_at: b.started_at === undefined ? undefined : b.started_at ? String(b.started_at) : null,
  });
  if (!acct) return NextResponse.json({ error: "já existe uma conta com esse nome" }, { status: 409 });
  return NextResponse.json({ account: acct, accounts: await listAccounts() });
}

/**
 * Encerra um desafio e abre o seguinte com as mesmas regras e activos:
 * { action: "restart", name: "<conta antiga>", next: "<conta nova>", outcome: "failed" | "passed" }.
 */
export async function POST(req: NextRequest) {
  await initDB();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (b.action !== "restart") return NextResponse.json({ error: "acção desconhecida" }, { status: 400 });
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const next = typeof b.next === "string" ? b.next.trim().slice(0, 40) : "";
  const outcome = b.outcome === "passed" ? "passed" : b.outcome === "failed" ? "failed" : null;
  if (!name || !next || !outcome) return NextResponse.json({ error: "conta antiga, conta nova e resultado são obrigatórios" }, { status: 400 });
  const acct = await restartChallenge(name, next, outcome);
  if (!acct) return NextResponse.json({ error: "conta não encontrada ou nome igual ao antigo" }, { status: 404 });
  return NextResponse.json({ account: acct, accounts: await listAccounts() });
}

/** Apaga uma conta: ?name=… */
export async function DELETE(req: NextRequest) {
  await initDB();
  const name = new URL(req.url).searchParams.get("name") || "";
  if (!name) return NextResponse.json({ error: "nome da conta em falta" }, { status: 400 });
  const ok = await deleteAccount(name);
  return NextResponse.json({ ok, accounts: await listAccounts() }, { status: ok ? 200 : 404 });
}
