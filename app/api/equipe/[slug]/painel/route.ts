import { NextResponse } from "next/server";
import { painelCaixa, painelCozinha, painelDono, painelGarcom, painelPins, vendasDoDia } from "@/lib/equipe";
import type { Area } from "@/lib/papeis";
import { ErroDeNegocio } from "@/lib/erros";
import { exigirEquipe, respostaDeErro } from "@/lib/servidor";

export const dynamic = "force-dynamic";

const PAINEIS = {
  cozinha: painelCozinha,
  bar: (db: Parameters<typeof painelCozinha>[0], id: number) => painelCozinha(db, id, "bar"),
  garcom: painelGarcom,
  caixa: painelCaixa,
  dono: painelDono,
  pins: painelPins,
};

/** Área que cada visão do painel exige. */
const AREA_DA_VISAO: Record<string, Area> = {
  cozinha: "cozinha",
  bar: "bar",
  garcom: "garcom",
  caixa: "caixa",
  dono: "cardapio",
  pins: "pins",
  vendas: "vendas",
};

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const busca = new URL(req.url).searchParams;
    const visao = busca.get("visao") ?? "";
    const area = AREA_DA_VISAO[visao];
    if (!area) throw new ErroDeNegocio("Painel desconhecido.");
    const { db, restaurante } = await exigirEquipe(slug, area);
    if (visao === "vendas") return NextResponse.json(await vendasDoDia(db, restaurante.id, busca.get("data")));
    const painel = PAINEIS[visao as keyof typeof PAINEIS];
    if (!painel) throw new ErroDeNegocio("Painel desconhecido.");
    return NextResponse.json(await painel(db, restaurante.id));
  } catch (e) {
    return respostaDeErro(e);
  }
}
