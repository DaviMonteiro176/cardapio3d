import type { Db } from "./db";
import { naoEncontrado } from "./erros";

export type Mesa = {
  id: number;
  numero: number;
  token: string;
  restaurante_id: number;
  restaurante_nome: string;
  restaurante_slug: string;
  taxa_servico: boolean;
};

export type Prato = {
  id: number;
  categoria_id: number;
  nome: string;
  descricao: string;
  preco_centavos: number;
  foto_url: string | null;
  serve: number;
  diametro_cm: number | null;
  modelo_glb_url: string | null;
  modelo_usdz_url: string | null;
  disponivel: boolean;
  arquivado: boolean;
};

export type Categoria = { id: number; nome: string; pratos: Prato[] };

export async function buscarMesa(db: Db, token: string): Promise<Mesa> {
  const [mesa] = await db.query<Mesa>(
    `SELECT m.id, m.numero, m.token, m.restaurante_id,
            r.nome AS restaurante_nome, r.slug AS restaurante_slug, r.taxa_servico
       FROM mesas m JOIN restaurantes r ON r.id = m.restaurante_id
      WHERE m.token = $1`,
    [token],
  );
  if (!mesa) throw naoEncontrado("Mesa");
  return mesa;
}

/** Cardápio agrupado por categoria. Com `soDisponiveis`, esconde o que o dono pausou. */
export async function buscarCardapio(db: Db, restauranteId: number, soDisponiveis = true): Promise<Categoria[]> {
  const categorias = await db.query<{ id: number; nome: string }>(
    "SELECT id, nome FROM categorias WHERE restaurante_id = $1 ORDER BY ordem, id",
    [restauranteId],
  );
  const pratos = await db.query<Prato>(
    `SELECT id, categoria_id, nome, descricao, preco_centavos, foto_url, serve, diametro_cm,
            modelo_glb_url, modelo_usdz_url, disponivel, arquivado
       FROM pratos
      WHERE restaurante_id = $1 ${soDisponiveis ? "AND disponivel AND NOT arquivado" : ""}
      ORDER BY ordem, id`,
    [restauranteId],
  );
  return categorias
    .map((c) => ({ ...c, pratos: pratos.filter((p) => p.categoria_id === c.id) }))
    .filter((c) => !soDisponiveis || c.pratos.length > 0);
}
