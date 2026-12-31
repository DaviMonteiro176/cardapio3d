/**
 * Restaurante de demonstração ("Bar Demo"), criado só se ainda não existir.
 * As mesas da demo têm códigos fixos (demo-mesa-1 a demo-mesa-6) para facilitar
 * testar pelo navegador. Restaurantes reais recebem códigos aleatórios.
 */
import type { Db } from "./db";
import { hashPin } from "./auth";

export const SLUG_DEMO = "bar-demo";
export const PIN_DEMO = "1234";

type PratoSemente = {
  nome: string;
  descricao: string;
  preco: number;
  serve?: number;
  diametro?: number;
  /** Usa o prato 3D de exemplo, no diâmetro do prato, para testar o "Ver na mesa". */
  exemplo3d?: boolean;
  adicionais?: [string, number][];
};

const CARDAPIO: { categoria: string; destino?: "bar"; pratos: PratoSemente[] }[] = [
  {
    categoria: "Petiscos",
    pratos: [
      { nome: "Batata frita", descricao: "Porção crocante com sal e alecrim.", preco: 3200, serve: 2, diametro: 24, exemplo3d: true,
        adicionais: [["Cheddar e bacon", 900], ["Maionese da casa", 300]] },
      { nome: "Pastel de angu", descricao: "Seis unidades, recheio de carne.", preco: 2800, serve: 2, diametro: 26 },
      { nome: "Bolinho de feijoada", descricao: "Oito unidades com couve crocante.", preco: 3400, serve: 3, diametro: 26 },
    ],
  },
  {
    categoria: "Pratos",
    pratos: [
      { nome: "Tropeiro", descricao: "Feijão tropeiro, torresmo, ovo e couve.", preco: 4900, serve: 1, diametro: 27 },
      { nome: "Frango com quiabo", descricao: "Com angu e arroz.", preco: 4600, serve: 1, diametro: 27 },
      { nome: "Filé à parmegiana", descricao: "Com arroz e fritas.", preco: 8900, serve: 2, diametro: 32, exemplo3d: true,
        adicionais: [["Ovo frito", 400]] },
    ],
  },
  {
    categoria: "Bebidas",
    destino: "bar",
    pratos: [
      { nome: "Suco de laranja", descricao: "Copo de 400 ml.", preco: 900 },
      { nome: "Refrigerante lata", descricao: "350 ml.", preco: 700 },
      { nome: "Cerveja 600 ml", descricao: "Gelada.", preco: 1600 },
    ],
  },
];

export async function semearDemo(db: Db): Promise<void> {
  const existentes = await db.query<{ id: number }>("SELECT id FROM restaurantes WHERE slug = $1", [SLUG_DEMO]);
  if (existentes.length > 0) return;

  await db.transaction(async (tx) => {
    const [r] = await tx.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ($1, $2, $3) RETURNING id",
      [SLUG_DEMO, "Bar Demo", hashPin(PIN_DEMO)],
    );
    for (let n = 1; n <= 6; n++) {
      await tx.query("INSERT INTO mesas (restaurante_id, numero, token) VALUES ($1, $2, $3)", [r.id, n, `demo-mesa-${n}`]);
    }
    let ordemCat = 0;
    for (const bloco of CARDAPIO) {
      const [c] = await tx.query<{ id: number }>(
        "INSERT INTO categorias (restaurante_id, nome, ordem, destino) VALUES ($1, $2, $3, $4) RETURNING id",
        [r.id, bloco.categoria, ordemCat++, bloco.destino ?? "cozinha"],
      );
      let ordem = 0;
      for (const p of bloco.pratos) {
        const [prato] = await tx.query<{ id: number }>(
          `INSERT INTO pratos (restaurante_id, categoria_id, nome, descricao, preco_centavos, serve, diametro_cm, modelo_glb_url, ordem,
                              modelo_diametro_mm)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
          [
            r.id,
            c.id,
            p.nome,
            p.descricao,
            p.preco,
            p.serve ?? 1,
            p.diametro ?? null,
            p.exemplo3d && p.diametro ? `/api/modelos/exemplo/${p.diametro}.glb` : null,
            ordem++,
            // O prato de exemplo é gerado no diâmetro exato do prato.
            p.exemplo3d && p.diametro ? p.diametro * 10 : null,
          ],
        );
        for (const [i, [nome, preco]] of (p.adicionais ?? []).entries()) {
          await tx.query("INSERT INTO adicionais (prato_id, nome, preco_centavos, ordem) VALUES ($1, $2, $3, $4)", [
            prato.id,
            nome,
            preco,
            i,
          ]);
        }
      }
    }
  });
}
