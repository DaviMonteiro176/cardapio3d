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

export type Adicional = { id: number; prato_id: number; nome: string; preco_centavos: number; disponivel: boolean };

export type Prato = {
  id: number;
  categoria_id: number;
  nome: string;
  descricao: string;
  preco_centavos: number;
  foto_url: string | null;
  miniatura_url: string | null;
  serve: number;
  diametro_cm: number | null;
  modelo_glb_url: string | null;
  modelo_usdz_url: string | null;
  disponivel: boolean;
  arquivado: boolean;
  modelo_diametro_mm: number | null;
  adicionais: Adicional[];
};

export type Categoria = { id: number; nome: string; destino: "cozinha" | "bar"; pratos: Prato[] };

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
  const categorias = await db.query<{ id: number; nome: string; destino: "cozinha" | "bar" }>(
    "SELECT id, nome, destino FROM categorias WHERE restaurante_id = $1 ORDER BY ordem, id",
    [restauranteId],
  );
  const pratos = await db.query<Omit<Prato, "adicionais"> & { adicionais?: Adicional[] }>(
    `SELECT id, categoria_id, nome, descricao, preco_centavos, foto_url, miniatura_url, serve, diametro_cm,
            modelo_glb_url, modelo_usdz_url, disponivel, arquivado, modelo_diametro_mm
       FROM pratos
      WHERE restaurante_id = $1 ${soDisponiveis ? "AND disponivel AND NOT arquivado" : ""}
      ORDER BY ordem, id`,
    [restauranteId],
  );
  const adicionais = await db.query<Adicional>(
    `SELECT a.id, a.prato_id, a.nome, a.preco_centavos, a.disponivel
       FROM adicionais a JOIN pratos p ON p.id = a.prato_id
      WHERE p.restaurante_id = $1 ${soDisponiveis ? "AND a.disponivel" : ""}
      ORDER BY a.ordem, a.id`,
    [restauranteId],
  );
  const completos: Prato[] = pratos.map((p) => ({ ...p, adicionais: adicionais.filter((a) => a.prato_id === p.id) }));
  return categorias
    .map((c) => ({ ...c, pratos: completos.filter((p) => p.categoria_id === c.id) }))
    .filter((c) => !soDisponiveis || c.pratos.length > 0);
}

/**
 * Endereço do 3D que o botão "Ver na mesa" abre:
 * - o modelo enviado pelo dono, se houver;
 * - senão, a "foto plana em escala", se o prato tiver foto JPG ou PNG e diâmetro;
 * - senão, nenhum.
 */
export function modeloVerNaMesa(p: Pick<Prato, "id" | "foto_url" | "diametro_cm" | "modelo_glb_url">): string | null {
  if (p.modelo_glb_url) return p.modelo_glb_url;
  const foto = p.foto_url?.match(/^\/api\/arquivos\/([a-f0-9]{24})\.(jpg|png)$/);
  if (!foto || !p.diametro_cm) return null;
  // A versão muda quando a foto ou o diâmetro mudam, para o celular não usar um 3D antigo guardado.
  return `/api/modelos/foto/${p.id}.glb?v=${foto[1].slice(0, 8)}-${p.diametro_cm}`;
}

/** Só a foto plana (sem modelo próprio): o cliente vê um aviso de que é uma foto em tamanho real. */
export function ehFotoPlana(p: Pick<Prato, "modelo_glb_url">, url: string | null): boolean {
  return url !== null && !p.modelo_glb_url;
}
