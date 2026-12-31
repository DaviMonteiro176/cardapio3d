import { NextResponse } from "next/server";
import { executarAcao } from "@/lib/equipe";
import { exigirAcao, exigirEquipe, lerJson, respostaDeErro } from "@/lib/servidor";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const { db, restaurante, papel } = await exigirEquipe(slug);
    const corpo = await lerJson(req);
    exigirAcao(papel, (corpo as { acao?: unknown } | null)?.acao);
    return NextResponse.json(await executarAcao(db, restaurante.id, corpo));
  } catch (e) {
    return respostaDeErro(e);
  }
}
