/** Ajudantes usados só no servidor (rotas de API e páginas da equipe). */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_EQUIPE, lerTokenEquipe } from "./auth";
import { getDb, type Db } from "./db";
import { buscarRestaurantePorSlug, sessaoAindaValida } from "./equipe";
import { podeFazer, podeVer, type Area, type Papel } from "./papeis";
import { ErroDeNegocio } from "./erros";

/** Transforma erros em resposta JSON. Erros inesperados não vazam detalhes. */
export function respostaDeErro(e: unknown) {
  if (e instanceof ErroDeNegocio) {
    return NextResponse.json({ erro: e.message }, { status: e.status });
  }
  console.error(e);
  return NextResponse.json({ erro: "Algo deu errado. Tente de novo." }, { status: 500 });
}

/**
 * Quem está logado no restaurante do slug, ou null. Com `area`, também devolve
 * null se o papel não abre aquela tela (a página manda de volta para o início).
 */
export async function restauranteLogado(slug: string, area?: Area) {
  const r = await sessaoDaEquipe(slug);
  if (!r || (area && !podeVer(r.papel, area))) return null;
  return r;
}

async function sessaoDaEquipe(slug: string): Promise<{ db: Db; restaurante: Restaurante; papel: Papel } | null> {
  const db = await getDb();
  let restaurante: Restaurante;
  try {
    restaurante = await buscarRestaurantePorSlug(db, slug);
  } catch {
    return null;
  }
  const sessao = lerTokenEquipe((await cookies()).get(COOKIE_EQUIPE)?.value);
  if (!sessao || sessao.restauranteId !== restaurante.id) return null;
  if (!(await sessaoAindaValida(db, restaurante.id, sessao.papel, sessao.emitidoEm))) return null;
  return { db, restaurante, papel: sessao.papel };
}

type Restaurante = Awaited<ReturnType<typeof buscarRestaurantePorSlug>>;

/** Para as rotas de API: 401 sem login, 403 se o papel não abre a área. */
export async function exigirEquipe(slug: string, area?: Area) {
  const r = await sessaoDaEquipe(slug);
  if (!r) throw new ErroDeNegocio("Entre com o PIN da equipe.", 401);
  if (area && !podeVer(r.papel, area)) throw new ErroDeNegocio("O seu acesso não abre esta área.", 403);
  return r;
}

/** Para a rota de ações: confere se o papel pode fazer a ação pedida. */
export function exigirAcao(papel: Papel, acao: unknown) {
  if (!podeFazer(papel, acao)) throw new ErroDeNegocio("O seu acesso não permite esta ação. Chame o dono.", 403);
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
