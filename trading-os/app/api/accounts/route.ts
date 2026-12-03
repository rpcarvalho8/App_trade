import { NextRequest, NextResponse } from "next/server";
import { initDB } from "@/lib/db";
import { closeAccount, deleteAccount, getEurUsd, listAccounts, newChallenge, upsertAccount, type RulesPatch } from "@/lib/accounts-db";
import { propStatus } from "@/lib/prop-rules";
import { isAccountKind, isActive, parseSymbols } from "@/lib/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Contas (prop firm ou corretora) com capital no servidor + EUR/USD actual. */
export async function GET() {
  await initDB();
  const [accounts, eurusd] = await Promise.all([listAccounts(), getEurUsd()]);
  const now = Date.now();
  const prop = accounts.filter(isActive).map((a) => propStatus(a, now)).filter(Boolean);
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
  });
  if (!acct) return NextResponse.json({ error: "já existe uma conta com esse nome" }, { status: 409 });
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

/**
 * Ciclo de vida dos desafios:
 *  { action: "close", name, status: "failed"|"passed" } → fecha o desafio (fica no histórico).
 *  { action: "new_challenge", from?, from_status?: "failed"|"passed", name, start_balance, phase?, currency? }
 *     → fecha o anterior e abre o novo com as mesmas regras e activos; capital = tamanho.
 */
export async function POST(req: NextRequest) {
  await initDB();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const status = (v: unknown): "failed" | "passed" | null => (v === "failed" || v === "passed" ? v : null);
  if (b.action === "close") {
    const name = typeof b.name === "string" ? b.name : "";
    const st = status(b.status);
    if (!name || !st) return NextResponse.json({ error: "nome e estado (failed|passed) obrigatórios" }, { status: 400 });
    const acct = await closeAccount(name, st);
    if (!acct) return NextResponse.json({ error: "conta não encontrada" }, { status: 404 });
    return NextResponse.json({ account: acct, accounts: await listAccounts() });
  }
  if (b.action === "new_challenge") {
    const size = Number(b.start_balance);
    if (!Number.isFinite(size) || size <= 0 || size > 1e9) return NextResponse.json({ error: "tamanho da conta inválido" }, { status: 422 });
    if (b.currency !== undefined && b.currency !== "EUR" && b.currency !== "USD") {
      return NextResponse.json({ error: "moeda tem de ser EUR ou USD" }, { status: 422 });
    }
    const rules: RulesPatch = {};
    if (typeof b.phase === "string" && b.phase.trim()) rules.phase = b.phase.trim().slice(0, 40);
    for (const k of ["daily_dd_pct", "max_dd_pct", "profit_target_pct"] as const) {
      if (b[k] === undefined || b[k] === null || b[k] === "") continue;
      const n = Number(b[k]);
      if (!Number.isFinite(n) || n < 0 || n > 1000) return NextResponse.json({ error: "percentagem inválida" }, { status: 422 });
      rules[k] = n;
    }
    const r = await newChallenge({
      from: typeof b.from === "string" && b.from ? b.from : undefined,
      fromStatus: status(b.from_status) ?? "failed",
      name: typeof b.name === "string" ? b.name : "",
      start_balance: size,
      currency: b.currency as "EUR" | "USD" | undefined,
      symbols: b.symbols === undefined ? undefined : parseSymbols(b.symbols),
      rules,
    });
    if (!r.account) return NextResponse.json({ error: r.error || "não foi possível criar o desafio" }, { status: 422 });
    return NextResponse.json({ account: r.account, accounts: await listAccounts() });
  }
  return NextResponse.json({ error: "acção desconhecida" }, { status: 400 });
}
