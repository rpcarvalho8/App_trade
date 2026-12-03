import { describe, expect, it } from "vitest";
import { accountForSymbolIn, costInR, equityDelta, costsByAccount, DEFAULT_ACCOUNTS, isAccountStatus, isOpenAccount, netPnl, nextChallenge, nextPeak, parseSymbols, toEur, tradeAccountName, tradeFees, usdPerAccountUnit, type Account } from "@/lib/accounts";

describe("contas", () => {
  it("conta por activo: ouro na prop firm, SOL na Kraken", () => {
    expect(accountForSymbolIn(DEFAULT_ACCOUNTS, "XAUUSD")?.name).toBe("FundingPips");
    expect(accountForSymbolIn(DEFAULT_ACCOUNTS, "XAUUSD")?.kind).toBe("prop");
    expect(accountForSymbolIn(DEFAULT_ACCOUNTS, "solusd")?.name).toBe("Kraken");
    expect(accountForSymbolIn(DEFAULT_ACCOUNTS, "EURUSD")).toBeNull();
  });

  it("lê a lista de activos", () => {
    expect(parseSymbols("xauusd, SOLUSD xauusd")).toEqual(["XAUUSD", "SOLUSD"]);
    expect(parseSymbols(["solusd"])).toEqual(["SOLUSD"]);
    expect(parseSymbols("")).toEqual([]);
  });

  it("USD por unidade da conta", () => {
    expect(usdPerAccountUnit("EUR", 1.08)).toBe(1.08);
    expect(usdPerAccountUnit("EUR", null)).toBe(1);
    expect(usdPerAccountUnit("USD", 1.08)).toBe(1);
  });

  it("pico nunca desce", () => {
    expect(nextPeak(1000, 900)).toBe(1000);
    expect(nextPeak(1000, 1100)).toBe(1100);
    expect(nextPeak(null, 500)).toBe(500);
  });

  it("converte para EUR", () => {
    expect(toEur(108, "USD", 1.08)).toBeCloseTo(100);
    expect(toEur(100, "EUR", 1.08)).toBe(100);
    expect(toEur(100, "USD", null)).toBe(100);
  });
});

describe("custos", () => {
  it("P&L líquido desconta comissão e swap", () => {
    expect(tradeFees({ commission: 2, swap_funding: -0.5 })).toBeCloseTo(1.5);
    expect(netPnl({ pnl: 10, commission: 2, swap_funding: 1 })).toBe(7);
    expect(netPnl({ pnl: -5, commission: "", swap_funding: null })).toBe(-5);
  });

  it("custo em R", () => {
    // spread 0,2 com SL a 2 pontos = 0,1R; taxas 1 com risco 10 (20/2R) = 0,1R
    expect(costInR({ entry: 100, stop_loss: 98, spread_pts: 0.2, commission: 1, pnl: 20, rr_real: 2 })).toBeCloseTo(0.2);
    expect(costInR({ entry: 100, stop_loss: 98 })).toBeNull();
  });

  it("agrega por conta", () => {
    const out = costsByAccount([
      { pair: "XAUUSD", pnl: 10, commission: 1 },
      { pair: "XAUUSD", pnl: -5, commission: 1 },
      { pair: "SOLUSD", pnl: 4, swap_funding: 0.5 },
      { pair: "EURUSD", pnl: 1 },
    ], DEFAULT_ACCOUNTS);
    const fp = out.find((b) => b.account === "FundingPips")!;
    expect(fp.trades).toBe(2);
    expect(fp.fees).toBe(2);
    expect(fp.netPnl).toBe(3);
    expect(fp.grossPnl).toBe(5);
    expect(out.find((b) => b.account === "Kraken")!.netPnl).toBe(3.5);
    expect(out.find((b) => b.account === "Outra")!.trades).toBe(1);
  });

  it("capital a partir do journal: só trades fechadas, sem contar duas vezes", () => {
    expect(equityDelta({ outcome: "WIN", pnl: 50, commission: 2 }, null)).toEqual({ target: 48, delta: 48 });
    // Editada de 50 para 40: só a diferença.
    expect(equityDelta({ outcome: "WIN", pnl: 40, commission: 2 }, 48)).toEqual({ target: 38, delta: -10 });
    // Voltou a "em curso": devolve o que tinha somado.
    expect(equityDelta({ outcome: "RUNNING", pnl: 40 }, 38)).toEqual({ target: 0, delta: -38 });
    expect(equityDelta({ outcome: "PENDING", pnl: null }, null)).toEqual({ target: 0, delta: 0 });
    expect(equityDelta({ outcome: "LOSS", pnl: -25, swap_funding: 0.5 }, null).delta).toBe(-25.5);
  });
});

describe("desafios", () => {
  const old: Account = {
    name: "FundingPips",
    kind: "prop",
    currency: "USD",
    symbols: ["XAUUSD"],
    equity: 4582.76,
    peak_equity: 5038.01,
    status: "active",
    start_balance: 5000,
    daily_dd_pct: 5,
    max_dd_pct: 10,
    max_dd_type: "static",
    profit_target_pct: 8,
    reset_hour_utc: 22,
    phase: "Fase 1",
  };

  it("novo desafio herda regras e activos e repõe o capital no tamanho da conta", () => {
    const n = nextChallenge(old, "2026-12-03");
    expect(n.equity).toBe(5000);
    expect(n.peak_equity).toBe(5000);
    expect(n.day_start_equity).toBe(5000);
    expect(n.symbols).toEqual(["XAUUSD"]);
    expect(n.daily_dd_pct).toBe(5);
    expect(n.max_dd_pct).toBe(10);
    expect(n.profit_target_pct).toBe(8);
    expect(n.status).toBe("active");
    expect(n.started_at).toBe("2026-12-03");
    expect(n.ended_at).toBeNull();
  });

  it("sem tamanho definido usa o pico", () => {
    expect(nextChallenge({ ...old, start_balance: null }, "2026-12-03").equity).toBe(5038.01);
  });

  it("conta encerrada não conta para os travões", () => {
    expect(isOpenAccount({ status: "active" })).toBe(true);
    expect(isOpenAccount({ status: "funded" })).toBe(true);
    expect(isOpenAccount({})).toBe(true);
    expect(isOpenAccount({ status: "failed" })).toBe(false);
    expect(isOpenAccount({ status: "passed" })).toBe(false);
  });

  it("conta da trade: a do P&L aplicado; abertas seguem o activo", () => {
    const accts = [{ name: "FundingPips #2", symbols: ["XAUUSD"] }];
    expect(tradeAccountName({ equity_account: "FundingPips", outcome: "LOSS", pair: "XAUUSD" }, accts)).toBe("FundingPips");
    expect(tradeAccountName({ equity_account: null, outcome: "PENDING", pair: "XAUUSD" }, accts)).toBe("FundingPips #2");
    expect(tradeAccountName({ equity_account: "", outcome: "RUNNING", pair: "GOLD" }, accts)).toBe("FundingPips #2");
    expect(tradeAccountName({ equity_account: null, outcome: "WIN", pair: "XAUUSD" }, accts)).toBeNull();
  });

  it("valida estados", () => {
    expect(isAccountStatus("failed")).toBe(true);
    expect(isAccountStatus("closed")).toBe(false);
  });
});
