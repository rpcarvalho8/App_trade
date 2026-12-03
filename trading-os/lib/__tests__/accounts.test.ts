import { describe, expect, it } from "vitest";
import { accountForSymbolIn, costInR, equityDelta, costsByAccount, DEFAULT_ACCOUNTS, netPnl, nextPeak, parseSymbols, toEur, tradeFees, usdPerAccountUnit } from "@/lib/accounts";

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

import { accountForTradeIn, isActive, nextChallengeName } from "@/lib/accounts";

describe("desafios", () => {
  it("nome do desafio seguinte", () => {
    expect(nextChallengeName("FundingPips", ["FundingPips"])).toBe("FundingPips #2");
    expect(nextChallengeName("FundingPips #2", ["FundingPips", "FundingPips #2"])).toBe("FundingPips #3");
    expect(nextChallengeName("FundingPips", ["FundingPips", "FundingPips #2"])).toBe("FundingPips #3");
  });

  it("trade fica presa ao desafio onde foi feita", () => {
    const accts = [
      { name: "FundingPips", symbols: [] as string[], status: "failed" as const },
      { name: "FundingPips #2", symbols: ["XAUUSD"], status: "active" as const },
    ];
    expect(accountForTradeIn(accts, { account: "FundingPips", pair: "XAUUSD" })?.name).toBe("FundingPips");
    expect(accountForTradeIn(accts, { pair: "XAUUSD" })?.name).toBe("FundingPips #2");
    expect(accountForTradeIn(accts, { account: "Apagada", pair: "XAUUSD" })?.name).toBe("FundingPips #2");
    expect(accountForTradeIn(accts, { pair: "XAUUSD", outcome: "LOSS" })).toBeNull();
    expect(accountForTradeIn(accts, { pair: "XAUUSD", outcome: "PENDING" })?.name).toBe("FundingPips #2");
    expect(isActive(accts[0])).toBe(false);
    expect(isActive({})).toBe(true);
  });
});
