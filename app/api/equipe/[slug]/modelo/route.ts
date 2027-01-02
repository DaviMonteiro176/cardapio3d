import { after, NextResponse } from "next/server";
import { faxinaDeTempoEmTempo } from "@/lib/faxina";
import { TAMANHO_MAXIMO_MODELO } from "@/lib/arquivos";
import { trocarModeloPrato } from "@/lib/equipe";
import { ErroDeNegocio } from "@/lib/erros";
import { exigirEquipe, respostaDeErro } from "@/lib/servidor";

/** Recebe o modelo 3D de um prato (multipart: "pratoId", "tipo" glb|usdz e "arquivo"). */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const { db, restaurante } = await exigirEquipe(slug, "cardapio");
    const tamanho = Number(req.headers.get("content-length") ?? 0);
    if (tamanho > TAMANHO_MAXIMO_MODELO + 64 * 1024) throw new ErroDeNegocio("O modelo passa de 15 MB.", 413);
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ErroDeNegocio("Envio inválido.");
    }
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File)) throw new ErroDeNegocio("Escolha o arquivo do modelo.");
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const resultado = await trocarModeloPrato(db, restaurante.id, form.get("pratoId"), form.get("tipo"), bytes);
    // Depois de responder, aproveita para limpar arquivos sem uso (no máximo uma vez por dia).
    after(() => faxinaDeTempoEmTempo(db));
    return NextResponse.json(resultado);
  } catch (e) {
    return respostaDeErro(e);
  }
}
