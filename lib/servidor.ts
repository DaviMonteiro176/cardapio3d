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

export async function lerJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ErroDeNegocio("Corpo da requisição inválido.");
  }
}
