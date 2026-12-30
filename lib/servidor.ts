/** Ajudantes usados só no servidor (rotas de API e páginas da equipe). */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_EQUIPE, lerTokenEquipe } from "./auth";
import { getDb } from "./db";
import { buscarRestaurantePorSlug } from "./equipe";
import { ErroDeNegocio } from "./erros";

/** Transforma erros em resposta JSON. Erros inesperados não vazam detalhes. */
export function respostaDeErro(e: unknown) {
  if (e instanceof ErroDeNegocio) {
    return NextResponse.json({ erro: e.message }, { status: e.status });
  }
  console.error(e);
  return NextResponse.json({ erro: "Algo deu errado. Tente de novo." }, { status: 500 });
}

/** Restaurante logado para o slug, ou null. */
export async function restauranteLogado(slug: string) {
  const db = await getDb();
  let restaurante;
  try {
    restaurante = await buscarRestaurantePorSlug(db, slug);
  } catch {
    return null;
  }
  const token = (await cookies()).get(COOKIE_EQUIPE)?.value;
  const id = lerTokenEquipe(token);
  if (id !== restaurante.id) return null;
  return { db, restaurante };
}

export async function exigirEquipe(slug: string) {
  const r = await restauranteLogado(slug);
  if (!r) throw new ErroDeNegocio("Entre com o PIN da equipe.", 401);
  return r;
}

/** Teto do corpo JSON. Um pedido grande (30 itens com observação) fica bem abaixo disso. */
export const MAX_CORPO_JSON = 64 * 1024;

/**
 * Lê o corpo JSON com teto de tamanho. As rotas da mesa são públicas, então não dá
 * para confiar no Content-Length (pode faltar, num envio em partes): conta os bytes
 * enquanto lê e para no teto.
 */
export async function lerJson(req: Request, limite = MAX_CORPO_JSON): Promise<unknown> {
  const declarado = Number(req.headers.get("content-length") ?? 0);
  if (declarado > limite) throw new ErroDeNegocio("Requisição grande demais.", 413);
  const partes: Uint8Array[] = [];
  let total = 0;
  if (req.body) {
    const leitor = req.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await leitor.cancel().catch(() => {});
        throw new ErroDeNegocio("Requisição grande demais.", 413);
      }
      partes.push(value);
    }
  }
  const bytes = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    bytes.set(p, pos);
    pos += p.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ErroDeNegocio("Corpo da requisição inválido.");
  }
}
