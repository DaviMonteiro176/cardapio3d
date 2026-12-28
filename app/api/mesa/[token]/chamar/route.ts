import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { chamar } from "@/lib/pedidos";
import { lerJson, respostaDeErro } from "@/lib/servidor";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const corpo = (await lerJson(req)) as { tipo?: unknown } | null;
    const db = await getDb();
    return NextResponse.json(await chamar(db, token, corpo?.tipo));
  } catch (e) {
    return respostaDeErro(e);
  }
}
