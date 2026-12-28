import type { Candle } from "@/lib/strategies/types";
import { tfToMs, floorTime } from "./candle-buffer";

/** Agrega velas de TF menor para TF maior (ex.: M1 → M5). Usa OHLC reais. */
export function aggregateCandles(source: Candle[], targetTf: string): Candle[] {
  const tfMs = tfToMs(targetTf);
  if (!source.length || !tfMs) return [];
  const map = new Map<number, Candle>();
  for (const c of source) {
    const t0 = floorTime(c.time, tfMs);
    const prev = map.get(t0);
    if (!prev) {
      map.set(t0, { time: t0, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume });
    } else {
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
      prev.volume += c.volume;
    }
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}

export { tfToMs, floorTime };
