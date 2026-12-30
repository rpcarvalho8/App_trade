import { NextRequest, NextResponse } from "next/server";
import { getReadiness } from "@/lib/readiness-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cor de prontidão de hoje (Intervals.icu). ?refresh=1 pede de novo ao Intervals.icu. */
export async function GET(req: NextRequest) {
  const force = new URL(req.url).searchParams.get("refresh") === "1";
  try {
    return NextResponse.json(await getReadiness({ force }));
  } catch (e: unknown) {
    return NextResponse.json({ status: "erro", error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
