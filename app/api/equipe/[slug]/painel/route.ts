import { NextResponse } from "next/server";
import { painelCaixa, painelCozinha, painelDono, painelGarcom } from "@/lib/equipe";
import { ErroDeNegocio } from "@/lib/erros";
import { exigirEquipe, respostaDeErro } from "@/lib/servidor";

export const dynamic = "force-dynamic";

const PAINEIS = { cozinha: painelCozinha, garcom: painelGarcom, caixa: painelCaixa, dono: painelDono };

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const { db, restaurante } = await exigirEquipe(slug);
    const visao = new URL(req.url).searchParams.get("visao") ?? "";
    const painel = PAINEIS[visao as keyof typeof PAINEIS];
    if (!painel) throw new ErroDeNegocio("Painel desconhecido.");
    return NextResponse.json(await painel(db, restaurante.id));
  } catch (e) {
    return respostaDeErro(e);
  }
}
