import { NextResponse } from "next/server";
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
    return NextResponse.json(await trocarModeloPrato(db, restaurante.id, form.get("pratoId"), form.get("tipo"), bytes));
  } catch (e) {
    return respostaDeErro(e);
  }
}
