import { vendasDoDia, vendasEmCsv } from "@/lib/equipe";
import { exigirEquipe, respostaDeErro } from "@/lib/servidor";

export const dynamic = "force-dynamic";

/** Baixa as vendas de um dia em planilha (CSV). Só o dono. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const { db, restaurante } = await exigirEquipe(slug, "vendas");
    const vendas = await vendasDoDia(db, restaurante.id, new URL(req.url).searchParams.get("data"));
    return new Response(vendasEmCsv(vendas), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="vendas-${vendas.data}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return respostaDeErro(e);
  }
}
