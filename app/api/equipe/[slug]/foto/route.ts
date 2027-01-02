import { after, NextResponse } from "next/server";
import { faxinaDeTempoEmTempo } from "@/lib/faxina";
import { TAMANHO_MAXIMO_FOTO, TAMANHO_MAXIMO_MINIATURA } from "@/lib/arquivos";
import { trocarFotoPrato } from "@/lib/equipe";
import { ErroDeNegocio } from "@/lib/erros";
import { exigirEquipe, respostaDeErro } from "@/lib/servidor";

/** Recebe a foto de um prato (multipart: campos "pratoId" e "foto"). */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const { db, restaurante } = await exigirEquipe(slug, "cardapio");
    const tamanho = Number(req.headers.get("content-length") ?? 0);
    if (tamanho > TAMANHO_MAXIMO_FOTO + TAMANHO_MAXIMO_MINIATURA + 64 * 1024) throw new ErroDeNegocio("A foto passa de 3 MB. Envie uma menor.", 413);
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ErroDeNegocio("Envio inválido.");
    }
    const arquivo = form.get("foto");
    if (!(arquivo instanceof File)) throw new ErroDeNegocio("Escolha uma foto.");
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const mini = form.get("miniatura");
    const miniatura = mini instanceof File ? new Uint8Array(await mini.arrayBuffer()) : null;
    const resultado = await trocarFotoPrato(db, restaurante.id, form.get("pratoId"), bytes, miniatura);
    // Depois de responder, aproveita para limpar arquivos sem uso (no máximo uma vez por dia).
    after(() => faxinaDeTempoEmTempo(db));
    return NextResponse.json(resultado);
  } catch (e) {
    return respostaDeErro(e);
  }
}
