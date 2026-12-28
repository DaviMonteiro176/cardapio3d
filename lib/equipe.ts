/**
 * Lado da equipe: cozinha, garçom, caixa e dono.
 * Toda consulta e ação recebe o id do restaurante logado e filtra por ele,
 * para um restaurante nunca ver nem mexer nos dados de outro.
 */
import { randomBytes } from "node:crypto";
import type { Db } from "./db";
import { buscarCardapio } from "./cardapio";
import { ErroDeNegocio, naoEncontrado } from "./erros";
import { anexarItens, calcularConta, type StatusPedido } from "./pedidos";

const TRANSICOES: Record<string, StatusPedido[]> = {
  recebido: ["preparando", "pronto", "recusado"],
  preparando: ["pronto"],
  pronto: ["entregue"],
};

export function podeAvancar(de: string, para: string): boolean {
  return (TRANSICOES[de] ?? []).includes(para as StatusPedido);
}

export async function painelCozinha(db: Db, restauranteId: number) {
  const pedidos = await db.query<{
    id: number;
    status: StatusPedido;
    nome_cliente: string;
    observacao: string;
    criado_em: string;
    mesa: number;
  }>(
    `SELECT p.id, p.status, p.nome_cliente, p.observacao, p.criado_em, m.numero AS mesa
       FROM pedidos p
       JOIN sessoes_mesa s ON s.id = p.sessao_id
       JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.status IN ('recebido','preparando','pronto')
      ORDER BY p.criado_em, p.id`,
    [restauranteId],
  );
  return { pedidos: await anexarItens(db, pedidos) };
}

export async function painelGarcom(db: Db, restauranteId: number) {
  const mesas = await db.query<{
    id: number;
    numero: number;
    token: string;
    sessao_id: number | null;
    sessao_status: string | null;
  }>(
    `SELECT m.id, m.numero, m.token, s.id AS sessao_id, s.status AS sessao_status
       FROM mesas m
       LEFT JOIN sessoes_mesa s ON s.mesa_id = m.id AND s.status IN ('aguardando_aprovacao','aberta')
      WHERE m.restaurante_id = $1
      ORDER BY m.numero`,
    [restauranteId],
  );
  const chamados = await db.query<{ id: number; tipo: string; criado_em: string; mesa: number; sessao_id: number }>(
    `SELECT c.id, c.tipo, c.criado_em, m.numero AS mesa, c.sessao_id
       FROM chamados c
       JOIN sessoes_mesa s ON s.id = c.sessao_id
       JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND c.status = 'aberto'
      ORDER BY c.criado_em`,
    [restauranteId],
  );
  const pedidos = await db.query<{ id: number; status: StatusPedido; nome_cliente: string; criado_em: string; mesa: number; sessao_id: number }>(
    `SELECT p.id, p.status, p.nome_cliente, p.criado_em, m.numero AS mesa, p.sessao_id
       FROM pedidos p
       JOIN sessoes_mesa s ON s.id = p.sessao_id
       JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.status IN ('aguardando_aprovacao','pronto')
      ORDER BY p.criado_em`,
    [restauranteId],
  );
  const comItens = await anexarItens(db, pedidos);
  return {
    mesas: mesas.map((m) => ({
      ...m,
      chamados: chamados.filter((c) => c.sessao_id === m.sessao_id).map((c) => c.tipo),
    })),
    chamados,
    aprovacoes: comItens.filter((p) => p.status === "aguardando_aprovacao"),
    prontos: comItens.filter((p) => p.status === "pronto"),
  };
}

export async function painelCaixa(db: Db, restauranteId: number) {
  const sessoes = await db.query<{ id: number; mesa: number; taxa_servico: boolean; aberta_em: string; pediu_conta: boolean }>(
    `SELECT s.id, m.numero AS mesa, r.taxa_servico, s.aberta_em,
            EXISTS (SELECT 1 FROM chamados c WHERE c.sessao_id = s.id AND c.tipo = 'conta' AND c.status = 'aberto') AS pediu_conta
       FROM sessoes_mesa s
       JOIN mesas m ON m.id = s.mesa_id
       JOIN restaurantes r ON r.id = m.restaurante_id
      WHERE m.restaurante_id = $1 AND s.status = 'aberta'
      ORDER BY m.numero`,
    [restauranteId],
  );
  const contas = await Promise.all(
    sessoes.map(async (s) => ({ ...s, conta: await calcularConta(db, s.id, s.taxa_servico) })),
  );
  return { sessoes: contas };
}

export async function painelDono(db: Db, restauranteId: number) {
  const [categorias, mesas] = await Promise.all([
    buscarCardapio(db, restauranteId, false),
    db.query<{ id: number; numero: number; token: string }>(
      "SELECT id, numero, token FROM mesas WHERE restaurante_id = $1 ORDER BY numero",
      [restauranteId],
    ),
  ]);
  return { categorias, mesas };
}

async function sessaoDoRestaurante(db: Db, restauranteId: number, sessaoId: unknown) {
  const id = Number(sessaoId);
  const [s] = await db.query<{ id: number; status: string; taxa_servico: boolean }>(
    `SELECT s.id, s.status, r.taxa_servico
       FROM sessoes_mesa s JOIN mesas m ON m.id = s.mesa_id JOIN restaurantes r ON r.id = m.restaurante_id
      WHERE s.id = $1 AND m.restaurante_id = $2`,
    [Number.isInteger(id) ? id : 0, restauranteId],
  );
  if (!s) throw naoEncontrado("Mesa");
  return s;
}

function inteiroPositivo(v: unknown, campo: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ErroDeNegocio(`${campo} inválido.`);
  return n;
}

export type Acao = { acao: string; [k: string]: unknown };

/** Executa uma ação da equipe. Toda ação confere que o alvo é do restaurante logado. */
export async function executarAcao(db: Db, restauranteId: number, corpo: unknown) {
  if (!corpo || typeof corpo !== "object") throw new ErroDeNegocio("Ação inválida.");
  const a = corpo as Acao;

  switch (a.acao) {
    case "aprovar_mesa": {
      const s = await sessaoDoRestaurante(db, restauranteId, a.sessaoId);
      if (s.status !== "aguardando_aprovacao") throw new ErroDeNegocio("Esta mesa já foi tratada.", 409);
      await db.transaction(async (tx) => {
        await tx.query("UPDATE sessoes_mesa SET status = 'aberta' WHERE id = $1", [s.id]);
        await tx.query(
          "UPDATE pedidos SET status = 'recebido', atualizado_em = now() WHERE sessao_id = $1 AND status = 'aguardando_aprovacao'",
          [s.id],
        );
      });
      return { ok: true };
    }
    case "recusar_mesa": {
      const s = await sessaoDoRestaurante(db, restauranteId, a.sessaoId);
      if (s.status !== "aguardando_aprovacao") throw new ErroDeNegocio("Esta mesa já foi tratada.", 409);
      await db.transaction(async (tx) => {
        await tx.query("UPDATE sessoes_mesa SET status = 'recusada', fechada_em = now() WHERE id = $1", [s.id]);
        await tx.query("UPDATE pedidos SET status = 'recusado', atualizado_em = now() WHERE sessao_id = $1", [s.id]);
        await tx.query("UPDATE chamados SET status = 'atendido' WHERE sessao_id = $1", [s.id]);
      });
      return { ok: true };
    }
    case "avancar_pedido": {
      const pedidoId = inteiroPositivo(a.pedidoId, "Pedido");
      const para = String(a.status ?? "");
      const [p] = await db.query<{ id: number; status: string }>(
        `SELECT p.id, p.status FROM pedidos p
           JOIN sessoes_mesa s ON s.id = p.sessao_id JOIN mesas m ON m.id = s.mesa_id
          WHERE p.id = $1 AND m.restaurante_id = $2`,
        [pedidoId, restauranteId],
      );
      if (!p) throw naoEncontrado("Pedido");
      if (!podeAvancar(p.status, para)) throw new ErroDeNegocio("Esse pedido não pode ir para esse estado.", 409);
      await db.query("UPDATE pedidos SET status = $1, atualizado_em = now() WHERE id = $2", [para, p.id]);
      return { ok: true };
    }
    case "atender_chamado": {
      const chamadoId = inteiroPositivo(a.chamadoId, "Chamado");
      const linhas = await db.query(
        `UPDATE chamados c SET status = 'atendido'
           FROM sessoes_mesa s, mesas m
          WHERE c.id = $1 AND s.id = c.sessao_id AND m.id = s.mesa_id AND m.restaurante_id = $2
          RETURNING c.id`,
        [chamadoId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Chamado");
      return { ok: true };
    }
    case "fechar_conta": {
      const forma = String(a.formaPagamento ?? "");
      if (!["pix", "cartao", "dinheiro", "outro"].includes(forma)) throw new ErroDeNegocio("Escolha a forma de pagamento.");
      const s = await sessaoDoRestaurante(db, restauranteId, a.sessaoId);
      if (s.status !== "aberta") throw new ErroDeNegocio("Esta mesa não está aberta.", 409);
      const conta = await calcularConta(db, s.id, s.taxa_servico);
      await db.transaction(async (tx) => {
        await tx.query(
          "UPDATE sessoes_mesa SET status = 'fechada', fechada_em = now(), forma_pagamento = $1, total_pago_centavos = $2 WHERE id = $3",
          [forma, conta.total_centavos, s.id],
        );
        await tx.query("UPDATE chamados SET status = 'atendido' WHERE sessao_id = $1", [s.id]);
      });
      return { ok: true, total_centavos: conta.total_centavos };
    }
    case "alternar_prato": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const linhas = await db.query<{ disponivel: boolean }>(
        "UPDATE pratos SET disponivel = NOT disponivel WHERE id = $1 AND restaurante_id = $2 RETURNING disponivel",
        [pratoId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Prato");
      return { ok: true, disponivel: linhas[0].disponivel };
    }
    case "criar_prato": {
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      const nome = String(a.nome ?? "").trim().slice(0, 80);
      if (!nome) throw new ErroDeNegocio("Dê um nome ao prato.");
      const preco = Number(a.precoCentavos);
      if (!Number.isInteger(preco) || preco < 0) throw new ErroDeNegocio("Preço inválido.");
      const serve = a.serve === undefined || a.serve === "" ? 1 : inteiroPositivo(a.serve, "Quantidade de pessoas");
      const diametro = a.diametroCm === undefined || a.diametroCm === "" ? null : inteiroPositivo(a.diametroCm, "Diâmetro");
      const [cat] = await db.query("SELECT id FROM categorias WHERE id = $1 AND restaurante_id = $2", [categoriaId, restauranteId]);
      if (!cat) throw naoEncontrado("Categoria");
      const [p] = await db.query<{ id: number }>(
        `INSERT INTO pratos (restaurante_id, categoria_id, nome, descricao, preco_centavos, serve, diametro_cm, ordem)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1000) RETURNING id`,
        [restauranteId, categoriaId, nome, String(a.descricao ?? "").trim().slice(0, 300), preco, serve, diametro],
      );
      return { ok: true, pratoId: p.id };
    }
    case "criar_mesa": {
      const numero = inteiroPositivo(a.numero, "Número da mesa");
      const [existe] = await db.query("SELECT id FROM mesas WHERE restaurante_id = $1 AND numero = $2", [restauranteId, numero]);
      if (existe) throw new ErroDeNegocio(`A mesa ${numero} já existe.`, 409);
      const token = randomBytes(9).toString("base64url");
      await db.query("INSERT INTO mesas (restaurante_id, numero, token) VALUES ($1, $2, $3)", [restauranteId, numero, token]);
      return { ok: true, token };
    }
    default:
      throw new ErroDeNegocio("Ação desconhecida.");
  }
}

export async function buscarRestaurantePorSlug(db: Db, slug: string) {
  const [r] = await db.query<{ id: number; nome: string; slug: string; pin_hash: string }>(
    "SELECT id, nome, slug, pin_hash FROM restaurantes WHERE slug = $1",
    [slug],
  );
  if (!r) throw naoEncontrado("Restaurante");
  return r;
}
