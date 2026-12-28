import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { criarPedido } from "@/lib/pedidos";
import { lerJson, respostaDeErro } from "@/lib/servidor";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const db = await getDb();
    const r = await criarPedido(db, token, await lerJson(req));
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return respostaDeErro(e);
  }
}
