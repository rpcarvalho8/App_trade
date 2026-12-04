import { NextRequest, NextResponse } from "next/server";
import { initDB, db } from "@/lib/db";
import { TOPIC_LABELS, type StudyTopic } from "@/lib/study";

const KINDS = new Set(["livro", "video", "canal", "site"]);

export async function GET() {
  await initDB();
  const r = await db.execute("SELECT * FROM study_resources ORDER BY suggested ASC, id ASC");
  return NextResponse.json(r.rows);
}

/** POST { title, author?, kind, topic, url?, note? } → recurso do Rui (suggested=0). */
export async function POST(req: NextRequest) {
  await initDB();
  const b = await req.json().catch(() => null);
  const title = String(b?.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Falta o título." }, { status: 400 });
  const kind = KINDS.has(b?.kind) ? b.kind : "livro";
  const topic: StudyTopic = b?.topic in TOPIC_LABELS ? b.topic : "geral";
  const url = String(b?.url ?? "").trim();
  if (url && !/^https?:\/\//i.test(url)) return NextResponse.json({ error: "O link tem de começar por http:// ou https://" }, { status: 400 });

  const res = await db.execute({
    sql: "INSERT INTO study_resources (title, author, kind, topic, url, note, suggested) VALUES (?,?,?,?,?,?,0)",
    args: [title.slice(0, 200), String(b?.author ?? "").trim().slice(0, 120), kind, topic, url.slice(0, 500), String(b?.note ?? "").trim().slice(0, 500)],
  });
  return NextResponse.json({ id: Number(res.lastInsertRowid) });
}

export async function DELETE(req: NextRequest) {
  await initDB();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  await db.execute({ sql: "DELETE FROM study_resources WHERE id = ?", args: [id] });
  return NextResponse.json({ ok: true });
}
