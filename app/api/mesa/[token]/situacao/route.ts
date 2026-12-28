import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { situacaoDaMesa } from "@/lib/pedidos";
import { respostaDeErro } from "@/lib/servidor";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const db = await getDb();
    return NextResponse.json(await situacaoDaMesa(db, token));
  } catch (e) {
    return respostaDeErro(e);
  }
}
