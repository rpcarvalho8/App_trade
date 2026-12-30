import { NextRequest, NextResponse } from "next/server";
import { db, initDB } from "@/lib/db";
import { getDayHealth, localToday } from "@/lib/readiness-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

async function notesFor(date: string) {
  const r = await db.execute({ sql: "SELECT id, date, time, text FROM day_notes WHERE date=? ORDER BY time, id", args: [date] });
  return r.rows.map((x) => ({ id: Number(x.id), date: String(x.date), time: String(x.time), text: String(x.text) }));
}

/** Estado de um dia: dados de saúde (Intervals.icu) + notas do dia. ?date=YYYY-MM-DD (por defeito hoje). */
export async function GET(req: NextRequest) {
  await initDB();
  const q = new URL(req.url).searchParams.get("date");
  const date = isDate(q) ? q : localToday();
  const [health, notes] = await Promise.all([
    getDayHealth(date).catch((e: unknown) => ({ status: "erro" as const, date, error: e instanceof Error ? e.message : String(e) })),
    notesFor(date),
  ]);
  return NextResponse.json({ date, health, notes });
}

/** Acrescenta uma nota ao dia ({ text, date? }); a hora é a do momento. */
export async function POST(req: NextRequest) {
  await initDB();
  const b = (await req.json().catch(() => ({}))) as { text?: unknown; date?: unknown; time?: unknown };
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 500) : "";
  if (!text) return NextResponse.json({ error: "Nota vazia." }, { status: 400 });
  const date = isDate(b.date) ? b.date : localToday();
  const time = typeof b.time === "string" && /^\d{2}:\d{2}$/.test(b.time) ? b.time : hhmm();
  await db.execute({ sql: "INSERT INTO day_notes (date, time, text) VALUES (?,?,?)", args: [date, time, text] });
  return NextResponse.json({ date, notes: await notesFor(date) });
}

export async function DELETE(req: NextRequest) {
  await initDB();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "id em falta" }, { status: 400 });
  await db.execute({ sql: "DELETE FROM day_notes WHERE id=?", args: [id] });
  return NextResponse.json({ ok: true });
}
