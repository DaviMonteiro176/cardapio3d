import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { buscarCardapio, buscarMesa } from "@/lib/cardapio";
import { respostaDeErro } from "@/lib/servidor";

export const dynamic = "force-dynamic";

/** Cardápio de agora, só com o que está disponível: o carrinho confere antes de enviar. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const db = await getDb();
    const mesa = await buscarMesa(db, token);
    return NextResponse.json({ categorias: await buscarCardapio(db, mesa.restaurante_id) });
  } catch (e) {
    return respostaDeErro(e);
  }
}
