/**
 * Lado da equipe: cozinha, garçom, caixa e dono.
 * Toda consulta e ação recebe o id do restaurante logado e filtra por ele,
 * para um restaurante nunca ver nem mexer nos dados de outro.
 */
import { randomBytes } from "node:crypto";
import type { Db } from "./db";
import { buscarCardapio } from "./cardapio";
import { ErroDeNegocio, naoEncontrado } from "./erros";
import { anexarItens, calcularConta, criarPedido, MAX_ADICIONAIS, type Destino, type StatusPedido } from "./pedidos";
import {
  apagarArquivo,
  guardarImagem,
  guardarModelo,
  lerArquivo,
  nomeLocal,
  TAMANHO_MAXIMO_MINIATURA,
  type TipoModelo,
} from "./arquivos";
import { conferirPin, hashPin } from "./auth";
import { diametroDoModelo, foraDeEscala, medirGlb, reescalarGlb } from "./medida";
import { faxinaArquivos } from "./faxina";
import { ehPapel, pinValido, type Papel } from "./papeis";

/** Descobre o papel pelo PIN: primeiro o do dono, depois os da equipe. Nulo se nenhum confere. */
export async function entrarComPin(db: Db, restaurante: { id: number; pin_hash: string }, pin: string): Promise<Papel | null> {
  if (conferirPin(pin, restaurante.pin_hash)) return "dono";
  const pins = await db.query<{ papel: Papel; pin_hash: string }>(
    "SELECT papel, pin_hash FROM pins_equipe WHERE restaurante_id = $1 ORDER BY papel",
    [restaurante.id],
  );
  return pins.find((p) => conferirPin(pin, p.pin_hash))?.papel ?? null;
}

/**
 * A sessão vale enquanto o PIN do papel não mudou depois do login.
 * Trocar ou apagar o PIN do garçom tira do sistema quem entrou com o antigo.
 */
export async function sessaoAindaValida(db: Db, restauranteId: number, papel: Papel, emitidoEm: number): Promise<boolean> {
  const linhas =
    papel === "dono"
      ? await db.query(
          "SELECT 1 FROM restaurantes WHERE id = $1 AND date_trunc('milliseconds', pin_alterado_em) <= to_timestamp($2::float8 / 1000.0)",
          [restauranteId, emitidoEm],
        )
      : await db.query(
          `SELECT 1 FROM pins_equipe
            WHERE restaurante_id = $1 AND papel = $2 AND date_trunc('milliseconds', alterado_em) <= to_timestamp($3::float8 / 1000.0)`,
          [restauranteId, papel, emitidoEm],
        );
  return linhas.length > 0;
}

/** Quais papéis da equipe têm PIN. Nunca devolve o PIN nem o hash. */
export async function painelPins(db: Db, restauranteId: number) {
  const linhas = await db.query<{ papel: Papel; alterado_em: string }>(
    "SELECT papel, alterado_em FROM pins_equipe WHERE restaurante_id = $1",
    [restauranteId],
  );
  return {
    papeis: (["garcom", "cozinha", "caixa"] as Papel[]).map((papel) => ({
      papel,
      tem_pin: linhas.some((l) => l.papel === papel),
      alterado_em: linhas.find((l) => l.papel === papel)?.alterado_em ?? null,
    })),
  };
}

async function definirPin(db: Db, restauranteId: number, papel: unknown, pin: unknown) {
  if (!ehPapel(papel)) throw new ErroDeNegocio("Papel inválido.");
  if (!pinValido(pin)) throw new ErroDeNegocio("O PIN precisa ter de 6 a 8 números.");
  return db.transaction(async (tx) => {
    const [r] = await tx.query<{ pin_hash: string }>("SELECT pin_hash FROM restaurantes WHERE id = $1 FOR UPDATE", [restauranteId]);
    if (!r) throw naoEncontrado("Restaurante");
    // Dois papéis com o mesmo PIN: o login não saberia qual abrir.
    const outros = await tx.query<{ papel: Papel; pin_hash: string }>(
      "SELECT papel, pin_hash FROM pins_equipe WHERE restaurante_id = $1 AND papel <> $2",
      [restauranteId, papel],
    );
    const hashes = [...outros.map((o) => o.pin_hash), ...(papel === "dono" ? [] : [r.pin_hash])];
    if (hashes.some((h) => conferirPin(pin, h))) throw new ErroDeNegocio("Esse PIN já é de outro papel. Escolha outro.", 409);
    if (papel === "dono") {
      await tx.query("UPDATE restaurantes SET pin_hash = $1, pin_alterado_em = now() WHERE id = $2", [hashPin(pin), restauranteId]);
    } else {
      await tx.query(
        `INSERT INTO pins_equipe (restaurante_id, papel, pin_hash) VALUES ($1, $2, $3)
         ON CONFLICT (restaurante_id, papel) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, alterado_em = now()`,
        [restauranteId, papel, hashPin(pin)],
      );
    }
    return { ok: true, papel };
  });
}

const TRANSICOES: Record<string, StatusPedido[]> = {
  recebido: ["preparando", "pronto", "recusado"],
  preparando: ["pronto"],
  pronto: ["entregue"],
};

export function podeAvancar(de: string, para: string): boolean {
  return (TRANSICOES[de] ?? []).includes(para as StatusPedido);
}

export const OPCOES_MESA_PARADA = [0, 30, 45, 60, 90, 120, 180];

async function minutosMesaParada(db: Db, restauranteId: number): Promise<number> {
  const [r] = await db.query<{ m: number }>("SELECT minutos_mesa_parada AS m FROM restaurantes WHERE id = $1", [restauranteId]);
  return r?.m ?? 60;
}

/** Fila de preparo: a da cozinha ou a do bar. */
export async function painelCozinha(db: Db, restauranteId: number, destino: Destino = "cozinha") {
  const pedidos = await db.query<{
    id: number;
    status: StatusPedido;
    nome_cliente: string;
    observacao: string;
    criado_em: string;
    mesa: number;
    outra_fila: StatusPedido | null;
  }>(
    // outra_fila: situação da outra metade do mesmo envio (a bebida, para a cozinha;
    // a comida, para o bar), para o garçom levar tudo junto.
    `SELECT p.id, p.status, p.nome_cliente, p.observacao, p.criado_em, m.numero AS mesa,
            (SELECT o.status FROM pedidos o
              WHERE o.sessao_id = p.sessao_id AND o.criado_em = p.criado_em AND o.destino <> p.destino
              LIMIT 1) AS outra_fila
       FROM pedidos p
       JOIN sessoes_mesa s ON s.id = p.sessao_id
       JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.status IN ('recebido','preparando','pronto')
        AND s.status IN ('aguardando_aprovacao','aberta') AND p.destino = $2
      ORDER BY p.criado_em, p.id`,
    [restauranteId, destino],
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
    ultimo_pedido_em: string | null;
  }>(
    `SELECT m.id, m.numero, m.token, s.id AS sessao_id, s.status AS sessao_status,
            (SELECT MAX(p.criado_em) FROM pedidos p WHERE p.sessao_id = s.id) AS ultimo_pedido_em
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
  const pedidos = await db.query<{
    id: number;
    status: StatusPedido;
    nome_cliente: string;
    criado_em: string;
    mesa: number;
    sessao_id: number;
    destino: Destino;
  }>(
    `SELECT p.id, p.status, p.nome_cliente, p.criado_em, m.numero AS mesa, p.sessao_id, p.destino
       FROM pedidos p
       JOIN sessoes_mesa s ON s.id = p.sessao_id
       JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.status IN ('aguardando_aprovacao','pronto')
        AND s.status IN ('aguardando_aprovacao','aberta')
      ORDER BY p.criado_em`,
    [restauranteId],
  );
  const comItens = await anexarItens(db, pedidos);
  return {
    minutos_mesa_parada: await minutosMesaParada(db, restauranteId),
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
  const sessoes = await db.query<{
    id: number;
    mesa: number;
    taxa_servico: boolean;
    aberta_em: string;
    pediu_conta: boolean;
    ultimo_pedido_em: string | null;
  }>(
    `SELECT s.id, m.numero AS mesa, r.taxa_servico, s.aberta_em,
            (SELECT MAX(p.criado_em) FROM pedidos p WHERE p.sessao_id = s.id) AS ultimo_pedido_em,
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
  return { sessoes: contas, minutos_mesa_parada: await minutosMesaParada(db, restauranteId) };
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

function lerDirecao(v: unknown): -1 | 1 {
  if (v === "subir") return -1;
  if (v === "descer") return 1;
  throw new ErroDeNegocio("Direção inválida. Use subir ou descer.");
}

/**
 * Troca o item de lugar com o vizinho e regrava a ordem de todos (0, 1, 2…),
 * o que também conserta ordens repetidas antigas. No topo ou no fim, não faz nada.
 */
async function reordenar(
  db: Db,
  tabela: "categorias" | "pratos" | "adicionais",
  lista: { id: number }[],
  id: number,
  direcao: -1 | 1,
  restauranteId: number,
) {
  const i = lista.findIndex((x) => x.id === id);
  if (i < 0) throw naoEncontrado({ pratos: "Prato", categorias: "Categoria", adicionais: "Adicional" }[tabela]);
  const j = i + direcao;
  if (j < 0 || j >= lista.length) return;
  const ids = lista.map((x) => x.id);
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await db.transaction(async (tx) => {
    for (let ordem = 0; ordem < ids.length; ordem++) {
      // Adicional não tem restaurante_id: a conferência é pelo prato dele.
      const onde =
        tabela === "adicionais"
          ? "id = $2 AND prato_id IN (SELECT id FROM pratos WHERE restaurante_id = $3)"
          : "id = $2 AND restaurante_id = $3";
      await tx.query(`UPDATE ${tabela} SET ordem = $1 WHERE ${onde}`, [ordem, ids[ordem], restauranteId]);
    }
  });
}

/** Lê e valida nome e preço de um adicional vindos do painel do dono. */
function lerCamposAdicional(a: Record<string, unknown>) {
  const nome = String(a.nome ?? "").trim().slice(0, 60);
  if (!nome) throw new ErroDeNegocio("Dê um nome ao adicional.");
  const preco = Number(a.precoCentavos);
  // Até R$ 1.000 por adicional: mais que isso é quase sempre erro de digitação.
  if (!Number.isInteger(preco) || preco < 0 || preco > 100_000) throw new ErroDeNegocio("Preço do adicional inválido.");
  return { nome, preco };
}

/** Lê e valida os campos de um prato vindos do painel do dono. */
export function lerCamposPrato(a: Record<string, unknown>) {
  const nome = String(a.nome ?? "").trim().slice(0, 80);
  if (!nome) throw new ErroDeNegocio("Dê um nome ao prato.");
  const preco = Number(a.precoCentavos);
  // Até R$ 10.000 por prato: mais que isso é quase sempre erro de digitação.
  if (!Number.isInteger(preco) || preco < 0 || preco > 1_000_000) throw new ErroDeNegocio("Preço inválido.");
  const vazio = (v: unknown) => v === undefined || v === null || v === "";
  const serve = vazio(a.serve) ? 1 : inteiroPositivo(a.serve, "Quantidade de pessoas");
  const diametro = vazio(a.diametroCm) ? null : inteiroPositivo(a.diametroCm, "Diâmetro");
  if (serve > 50) throw new ErroDeNegocio("Quantidade de pessoas inválida.");
  if (diametro !== null && diametro > 200) throw new ErroDeNegocio("Diâmetro inválido. Use centímetros.");
  return { nome, descricao: String(a.descricao ?? "").trim().slice(0, 300), preco, serve, diametro };
}

function nomeCategoria(v: unknown): string {
  const nome = String(v ?? "").trim().slice(0, 40);
  if (!nome) throw new ErroDeNegocio("Dê um nome à categoria.");
  return nome;
}

async function conferirCategoria(db: Db, restauranteId: number, categoriaId: number) {
  const [cat] = await db.query("SELECT id FROM categorias WHERE id = $1 AND restaurante_id = $2", [categoriaId, restauranteId]);
  if (!cat) throw naoEncontrado("Categoria");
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
          "UPDATE pedidos SET status = 'recebido', recebido_em = now(), atualizado_em = now() WHERE sessao_id = $1 AND status = 'aguardando_aprovacao'",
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
      // Só muda se ainda estiver no estado que lemos: dois toques ao mesmo tempo (cozinha
      // e garçom, ou clique duplo) não passam o pedido por cima do outro.
      const mudou = await db.query(
        `UPDATE pedidos SET status = $1, atualizado_em = now(),
                pronto_em = CASE WHEN $1 = 'pronto' THEN now() ELSE pronto_em END
          WHERE id = $2 AND status = $3 RETURNING id`,
        [para, p.id, p.status],
      );
      if (mudou.length === 0) throw new ErroDeNegocio("Esse pedido acabou de mudar. A tela vai atualizar.", 409);
      return { ok: true };
    }
    case "entregar_pedidos": {
      // O garçom leva prato e bebida prontos da mesma mesa de uma vez.
      if (!Array.isArray(a.pedidoIds) || a.pedidoIds.length === 0 || a.pedidoIds.length > 20) {
        throw new ErroDeNegocio("Pedidos inválidos.");
      }
      const ids = [...new Set(a.pedidoIds.map((v) => inteiroPositivo(v, "Pedido")))];
      return db.transaction(async (tx) => {
        const linhas = await tx.query<{ id: number }>(
          `UPDATE pedidos p SET status = 'entregue', atualizado_em = now()
             FROM sessoes_mesa s, mesas m
            WHERE p.id = ANY($1::int[]) AND p.status = 'pronto'
              AND s.id = p.sessao_id AND m.id = s.mesa_id AND m.restaurante_id = $2
            RETURNING p.id`,
          [ids, restauranteId],
        );
        // Tudo ou nada: se algum não é deste restaurante ou não está pronto, nada muda.
        if (linhas.length !== ids.length) throw new ErroDeNegocio("Algum pedido não está pronto ou mudou. A tela vai atualizar.", 409);
        return { ok: true, entregues: linhas.length };
      });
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
      const esperado = a.totalEsperadoCentavos === undefined ? null : Number(a.totalEsperadoCentavos);
      return db.transaction(async (tx) => {
        // Trava a mesa (o mesmo bloqueio do pedido novo) para nenhum pedido entrar entre a soma e o fechamento.
        await tx.query(
          "SELECT m.id FROM mesas m JOIN sessoes_mesa s ON s.mesa_id = m.id WHERE s.id = $1 FOR UPDATE OF m",
          [s.id],
        );
        const [atual] = await tx.query<{ status: string }>("SELECT status FROM sessoes_mesa WHERE id = $1", [s.id]);
        if (atual.status !== "aberta") throw new ErroDeNegocio("Esta mesa não está aberta.", 409);
        const conta = await calcularConta(tx, s.id, s.taxa_servico);
        // O caixa confirma o valor que viu na tela; se a mesa pediu algo nesse meio-tempo, ele confere de novo.
        if (esperado !== null && esperado !== conta.total_centavos) {
          throw new ErroDeNegocio("A conta mudou desde que você abriu a tela. Confira o novo total.", 409);
        }
        await tx.query(
          "UPDATE sessoes_mesa SET status = 'fechada', fechada_em = now(), forma_pagamento = $1, total_pago_centavos = $2 WHERE id = $3",
          [forma, conta.total_centavos, s.id],
        );
        await tx.query("UPDATE chamados SET status = 'atendido' WHERE sessao_id = $1", [s.id]);
        return { ok: true, total_centavos: conta.total_centavos };
      });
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
    case "faxina_arquivos":
      return faxinaArquivos(db);
    case "definir_pin":
      return definirPin(db, restauranteId, a.papel, a.pin);
    case "remover_pin": {
      if (!ehPapel(a.papel) || a.papel === "dono") throw new ErroDeNegocio("O PIN do dono pode ser trocado, não removido.");
      const linhas = await db.query("DELETE FROM pins_equipe WHERE restaurante_id = $1 AND papel = $2 RETURNING papel", [
        restauranteId,
        a.papel,
      ]);
      if (linhas.length === 0) throw naoEncontrado("PIN");
      return { ok: true };
    }
    case "definir_mesa_parada": {
      const minutos = Number(a.minutos);
      if (!OPCOES_MESA_PARADA.includes(minutos)) throw new ErroDeNegocio("Tempo de mesa parada inválido.");
      await db.query("UPDATE restaurantes SET minutos_mesa_parada = $1 WHERE id = $2", [minutos, restauranteId]);
      return { ok: true, minutos_mesa_parada: minutos };
    }
    case "definir_virada": {
      const hora = Number(a.hora);
      if (!Number.isInteger(hora) || hora < 0 || hora > 12) throw new ErroDeNegocio("Escolha uma hora de 0 a 12.");
      await db.query("UPDATE restaurantes SET hora_virada = $1 WHERE id = $2", [hora, restauranteId]);
      return { ok: true, hora_virada: hora };
    }
    case "destino_categoria": {
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      if (a.destino !== "cozinha" && a.destino !== "bar") throw new ErroDeNegocio("Escolha cozinha ou bar.");
      const linhas = await db.query(
        "UPDATE categorias SET destino = $1 WHERE id = $2 AND restaurante_id = $3 RETURNING id",
        [a.destino, categoriaId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Categoria");
      // Vale para os próximos pedidos. Os que já estão numa fila ficam nela.
      return { ok: true };
    }
    case "copiar_adicionais": {
      // Copia os adicionais de um prato para outro (ex.: os mesmos molhos em todos os lanches).
      // Pula os que o prato de destino já tem com o mesmo nome e respeita o limite por prato.
      const de = inteiroPositivo(a.dePratoId, "Prato de origem");
      const para = inteiroPositivo(a.paraPratoId, "Prato de destino");
      if (de === para) throw new ErroDeNegocio("Escolha outro prato para copiar.");
      const donos = await db.query<{ id: number }>("SELECT id FROM pratos WHERE id = ANY($1::int[]) AND restaurante_id = $2", [
        [de, para],
        restauranteId,
      ]);
      if (donos.length !== 2) throw naoEncontrado("Prato");
      return db.transaction(async (tx) => {
        const origem = await tx.query<{ nome: string; preco_centavos: number }>(
          "SELECT nome, preco_centavos FROM adicionais WHERE prato_id = $1 ORDER BY ordem, id",
          [de],
        );
        const destino = await tx.query<{ nome: string }>("SELECT nome FROM adicionais WHERE prato_id = $1", [para]);
        const ja = new Set(destino.map((d) => d.nome.trim().toLowerCase()));
        const novos = origem.filter((o) => !ja.has(o.nome.trim().toLowerCase()));
        if (destino.length + novos.length > MAX_ADICIONAIS) {
          throw new ErroDeNegocio(`O prato ficaria com mais de ${MAX_ADICIONAIS} adicionais.`);
        }
        let ordem = destino.length;
        for (const n of novos) {
          await tx.query("INSERT INTO adicionais (prato_id, nome, preco_centavos, ordem) VALUES ($1, $2, $3, $4)", [
            para,
            n.nome,
            n.preco_centavos,
            ordem++,
          ]);
        }
        return { ok: true, copiados: novos.length };
      });
    }
    case "mover_adicional": {
      const adicionalId = inteiroPositivo(a.adicionalId, "Adicional");
      const [ad] = await db.query<{ prato_id: number }>(
        `SELECT ad.prato_id FROM adicionais ad JOIN pratos p ON p.id = ad.prato_id
          WHERE ad.id = $1 AND p.restaurante_id = $2`,
        [adicionalId, restauranteId],
      );
      if (!ad) throw naoEncontrado("Adicional");
      const irmaos = await db.query<{ id: number }>("SELECT id FROM adicionais WHERE prato_id = $1 ORDER BY ordem, id", [
        ad.prato_id,
      ]);
      await reordenar(db, "adicionais", irmaos, adicionalId, lerDirecao(a.direcao), restauranteId);
      return { ok: true };
    }
    case "editar_adicional": {
      const adicionalId = inteiroPositivo(a.adicionalId, "Adicional");
      const { nome, preco } = lerCamposAdicional(a);
      // Pedidos já feitos guardam o nome e o preço antigos; a mudança vale daqui para a frente.
      const linhas = await db.query(
        `UPDATE adicionais ad SET nome = $1, preco_centavos = $2 FROM pratos p
          WHERE ad.id = $3 AND p.id = ad.prato_id AND p.restaurante_id = $4 RETURNING ad.id`,
        [nome, preco, adicionalId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Adicional");
      return { ok: true };
    }
    case "criar_adicional": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const { nome, preco } = lerCamposAdicional(a);
      const [prato] = await db.query<{ id: number }>(
        "SELECT id FROM pratos WHERE id = $1 AND restaurante_id = $2",
        [pratoId, restauranteId],
      );
      if (!prato) throw naoEncontrado("Prato");
      const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM adicionais WHERE prato_id = $1", [pratoId]);
      if (n >= MAX_ADICIONAIS) throw new ErroDeNegocio(`Um prato pode ter até ${MAX_ADICIONAIS} adicionais.`);
      const [novo] = await db.query<{ id: number }>(
        "INSERT INTO adicionais (prato_id, nome, preco_centavos, ordem) VALUES ($1, $2, $3, $4) RETURNING id",
        [pratoId, nome, preco, n],
      );
      return { ok: true, adicionalId: novo.id };
    }
    case "alternar_adicional":
    case "apagar_adicional": {
      const adicionalId = inteiroPositivo(a.adicionalId, "Adicional");
      // Só mexe em adicional de prato deste restaurante. Apagar não afeta pedidos antigos,
      // que guardam o nome e o preço de quando foram feitos.
      const linhas =
        a.acao === "apagar_adicional"
          ? await db.query<{ id: number }>(
              `DELETE FROM adicionais a USING pratos p
                WHERE a.id = $1 AND p.id = a.prato_id AND p.restaurante_id = $2 RETURNING a.id`,
              [adicionalId, restauranteId],
            )
          : await db.query<{ id: number; disponivel: boolean }>(
              `UPDATE adicionais a SET disponivel = NOT a.disponivel FROM pratos p
                WHERE a.id = $1 AND p.id = a.prato_id AND p.restaurante_id = $2 RETURNING a.id, a.disponivel`,
              [adicionalId, restauranteId],
            );
      if (linhas.length === 0) throw naoEncontrado("Adicional");
      return { ok: true, ...linhas[0] };
    }
    case "criar_prato": {
      const dados = lerCamposPrato(a);
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      await conferirCategoria(db, restauranteId, categoriaId);
      const [p] = await db.query<{ id: number }>(
        `INSERT INTO pratos (restaurante_id, categoria_id, nome, descricao, preco_centavos, serve, diametro_cm, ordem)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1000) RETURNING id`,
        [restauranteId, categoriaId, dados.nome, dados.descricao, dados.preco, dados.serve, dados.diametro],
      );
      return { ok: true, pratoId: p.id };
    }
    case "editar_prato": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const dados = lerCamposPrato(a);
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      await conferirCategoria(db, restauranteId, categoriaId);
      const linhas = await db.query(
        `UPDATE pratos SET categoria_id = $1, nome = $2, descricao = $3, preco_centavos = $4, serve = $5, diametro_cm = $6
          WHERE id = $7 AND restaurante_id = $8 RETURNING id`,
        [categoriaId, dados.nome, dados.descricao, dados.preco, dados.serve, dados.diametro, pratoId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Prato");
      return { ok: true };
    }
    case "criar_categoria": {
      const nome = nomeCategoria(a.nome);
      const [existe] = await db.query(
        "SELECT id FROM categorias WHERE restaurante_id = $1 AND lower(nome) = lower($2)",
        [restauranteId, nome],
      );
      if (existe) throw new ErroDeNegocio(`A categoria ${nome} já existe.`, 409);
      const [c] = await db.query<{ id: number }>(
        `INSERT INTO categorias (restaurante_id, nome, ordem)
         VALUES ($1, $2, COALESCE((SELECT MAX(ordem) + 1 FROM categorias WHERE restaurante_id = $1), 0))
         RETURNING id`,
        [restauranteId, nome],
      );
      return { ok: true, categoriaId: c.id };
    }
    case "renomear_categoria": {
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      const nome = nomeCategoria(a.nome);
      const [outra] = await db.query(
        "SELECT id FROM categorias WHERE restaurante_id = $1 AND lower(nome) = lower($2) AND id <> $3",
        [restauranteId, nome, categoriaId],
      );
      if (outra) throw new ErroDeNegocio(`A categoria ${nome} já existe.`, 409);
      const linhas = await db.query(
        "UPDATE categorias SET nome = $1 WHERE id = $2 AND restaurante_id = $3 RETURNING id",
        [nome, categoriaId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Categoria");
      return { ok: true };
    }
    case "remover_foto": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const [antes] = await db.query<{ foto_url: string | null; miniatura_url: string | null }>(
        "SELECT foto_url, miniatura_url FROM pratos WHERE id = $1 AND restaurante_id = $2",
        [pratoId, restauranteId],
      );
      if (!antes) throw naoEncontrado("Prato");
      await db.query("UPDATE pratos SET foto_url = NULL, miniatura_url = NULL WHERE id = $1 AND restaurante_id = $2", [
        pratoId,
        restauranteId,
      ]);
      await apagarArquivo(antes.foto_url);
      await apagarArquivo(antes.miniatura_url);
      return { ok: true };
    }
    case "corrigir_escala": {
      // Ajusta o GLB para o maior lado ficar com o diâmetro cadastrado do prato.
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const [p] = await db.query<{ url: string | null; diametro_cm: number | null; mm: number | null }>(
        "SELECT modelo_glb_url AS url, diametro_cm, modelo_diametro_mm AS mm FROM pratos WHERE id = $1 AND restaurante_id = $2",
        [pratoId, restauranteId],
      );
      if (!p) throw naoEncontrado("Prato");
      if (!p.diametro_cm) throw new ErroDeNegocio("Cadastre o diâmetro do prato antes de corrigir a escala.");
      const nome = nomeLocal(p.url);
      const arquivo = nome ? await lerArquivo(nome) : null;
      if (!arquivo) throw new ErroDeNegocio("Este prato não tem um modelo GLB enviado.");
      const medida = medirGlb(new Uint8Array(arquivo.bytes));
      if (!medida) throw new ErroDeNegocio("Não deu para medir o modelo. Corrija a escala no programa 3D.");
      const atual = diametroDoModelo(medida);
      if (!foraDeEscala(atual, p.diametro_cm)) return { ok: true, diametro_cm: atual, mudou: false };
      const corrigido = reescalarGlb(new Uint8Array(arquivo.bytes), p.diametro_cm / atual);
      const url = await guardarModelo(corrigido, "glb");
      const nova = medirGlb(corrigido);
      await db.query("UPDATE pratos SET modelo_glb_url = $1, modelo_diametro_mm = $2 WHERE id = $3 AND restaurante_id = $4", [
        url,
        nova ? Math.round(diametroDoModelo(nova) * 10) : null,
        pratoId,
        restauranteId,
      ]);
      await apagarArquivo(p.url);
      return { ok: true, diametro_cm: nova ? diametroDoModelo(nova) : null, mudou: true };
    }
    case "remover_modelo": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const [antes] = await db.query<{ modelo_glb_url: string | null; modelo_usdz_url: string | null }>(
        "SELECT modelo_glb_url, modelo_usdz_url FROM pratos WHERE id = $1 AND restaurante_id = $2",
        [pratoId, restauranteId],
      );
      if (!antes) throw naoEncontrado("Prato");
      await db.query(
        "UPDATE pratos SET modelo_glb_url = NULL, modelo_usdz_url = NULL, modelo_diametro_mm = NULL WHERE id = $1 AND restaurante_id = $2",
        [pratoId, restauranteId],
      );
      await apagarArquivo(antes.modelo_glb_url);
      await apagarArquivo(antes.modelo_usdz_url);
      return { ok: true };
    }
    case "lancar_pedido": {
      // O garçom lança o pedido de quem não quer usar o celular. Vai direto para a cozinha.
      const numero = inteiroPositivo(a.mesa, "Mesa");
      const [mesa] = await db.query<{ token: string }>(
        "SELECT token FROM mesas WHERE restaurante_id = $1 AND numero = $2",
        [restauranteId, numero],
      );
      if (!mesa) throw naoEncontrado("Mesa");
      return criarPedido(db, mesa.token, a, { peloGarcom: true });
    }
    case "mover_categoria": {
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      const irmas = await db.query<{ id: number }>(
        "SELECT id FROM categorias WHERE restaurante_id = $1 ORDER BY ordem, id",
        [restauranteId],
      );
      await reordenar(db, "categorias", irmas, categoriaId, lerDirecao(a.direcao), restauranteId);
      return { ok: true };
    }
    case "mover_prato": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const [prato] = await db.query<{ categoria_id: number }>(
        "SELECT categoria_id FROM pratos WHERE id = $1 AND restaurante_id = $2",
        [pratoId, restauranteId],
      );
      if (!prato) throw naoEncontrado("Prato");
      const irmaos = await db.query<{ id: number }>(
        "SELECT id FROM pratos WHERE restaurante_id = $1 AND categoria_id = $2 AND NOT arquivado ORDER BY ordem, id",
        [restauranteId, prato.categoria_id],
      );
      await reordenar(db, "pratos", irmaos, pratoId, lerDirecao(a.direcao), restauranteId);
      return { ok: true };
    }
    case "arquivar_prato":
    case "restaurar_prato": {
      const pratoId = inteiroPositivo(a.pratoId, "Prato");
      const arquivar = a.acao === "arquivar_prato";
      const linhas = await db.query(
        "UPDATE pratos SET arquivado = $1 WHERE id = $2 AND restaurante_id = $3 RETURNING id",
        [arquivar, pratoId, restauranteId],
      );
      if (linhas.length === 0) throw naoEncontrado("Prato");
      return { ok: true };
    }
    case "apagar_categoria": {
      const categoriaId = inteiroPositivo(a.categoriaId, "Categoria");
      const [cat] = await db.query<{ ativos: number }>(
        `SELECT (SELECT COUNT(*) FROM pratos p WHERE p.categoria_id = c.id AND NOT p.arquivado)::int AS ativos
           FROM categorias c WHERE c.id = $1 AND c.restaurante_id = $2`,
        [categoriaId, restauranteId],
      );
      if (!cat) throw naoEncontrado("Categoria");
      if (cat.ativos > 0) {
        throw new ErroDeNegocio("Só dá para apagar categoria sem pratos. Mova ou arquive os pratos dela antes.", 409);
      }
      // Pratos arquivados da categoria vão junto; os pedidos antigos guardam nome e preço.
      // Os arquivos deles (fotos e 3D) também, para não ficarem perdidos no disco.
      const arquivos = await db.query<{ url: string }>(
        `SELECT unnest(ARRAY[foto_url, miniatura_url, modelo_glb_url, modelo_usdz_url]) AS url
           FROM pratos WHERE categoria_id = $1 AND restaurante_id = $2`,
        [categoriaId, restauranteId],
      );
      await db.query("DELETE FROM categorias WHERE id = $1 AND restaurante_id = $2", [categoriaId, restauranteId]);
      for (const { url } of arquivos) await apagarArquivo(url);
      return { ok: true };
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
  const [r] = await db.query<{ id: number; nome: string; slug: string; pin_hash: string; taxa_servico: boolean }>(
    "SELECT id, nome, slug, pin_hash, taxa_servico FROM restaurantes WHERE slug = $1",
    [slug],
  );
  if (!r) throw naoEncontrado("Restaurante");
  return r;
}

/**
 * Troca a foto de um prato. Confere o dono do prato antes de gravar o arquivo
 * e apaga a foto antiga depois que a nova já está salva.
 */
export async function trocarFotoPrato(
  db: Db,
  restauranteId: number,
  pratoIdBruto: unknown,
  bytes: Uint8Array,
  miniatura?: Uint8Array | null,
) {
  const pratoId = inteiroPositivo(pratoIdBruto, "Prato");
  const [antes] = await db.query<{ foto_url: string | null; miniatura_url: string | null }>(
    "SELECT foto_url, miniatura_url FROM pratos WHERE id = $1 AND restaurante_id = $2",
    [pratoId, restauranteId],
  );
  if (!antes) throw naoEncontrado("Prato");
  if (miniatura && miniatura.length > TAMANHO_MAXIMO_MINIATURA) throw new ErroDeNegocio("Miniatura grande demais.", 413);
  const url = await guardarImagem(bytes);
  // Sem miniatura (navegador antigo), a lista usa a foto grande.
  const urlMiniatura = miniatura?.length ? await guardarImagem(miniatura) : null;
  await db.query("UPDATE pratos SET foto_url = $1, miniatura_url = $2 WHERE id = $3 AND restaurante_id = $4", [
    url,
    urlMiniatura,
    pratoId,
    restauranteId,
  ]);
  await apagarArquivo(antes.foto_url);
  await apagarArquivo(antes.miniatura_url);
  return { ok: true, foto_url: url, miniatura_url: urlMiniatura };
}

/**
 * Troca o modelo 3D (GLB para Android e navegador, USDZ para iPhone) de um prato.
 * O GLB é o principal: sem ele, o botão "Ver na mesa" não aparece.
 */
export async function trocarModeloPrato(db: Db, restauranteId: number, pratoIdBruto: unknown, tipoBruto: unknown, bytes: Uint8Array) {
  const pratoId = inteiroPositivo(pratoIdBruto, "Prato");
  if (tipoBruto !== "glb" && tipoBruto !== "usdz") throw new ErroDeNegocio("Tipo de modelo inválido. Use GLB ou USDZ.");
  const tipo: TipoModelo = tipoBruto;
  const coluna = tipo === "glb" ? "modelo_glb_url" : "modelo_usdz_url";
  const [antes] = await db.query<{ url: string | null }>(
    `SELECT ${coluna} AS url FROM pratos WHERE id = $1 AND restaurante_id = $2`,
    [pratoId, restauranteId],
  );
  if (!antes) throw naoEncontrado("Prato");
  // Mede o GLB antes de guardar: o dono vê se o modelo está no tamanho do prato.
  const medida = tipo === "glb" ? medirGlb(bytes) : null;
  const url = await guardarModelo(bytes, tipo);
  await db.query(`UPDATE pratos SET ${coluna} = $1 WHERE id = $2 AND restaurante_id = $3`, [url, pratoId, restauranteId]);
  if (tipo === "glb") {
    const mm = medida ? Math.round(diametroDoModelo(medida) * 10) : null;
    await db.query("UPDATE pratos SET modelo_diametro_mm = $1 WHERE id = $2 AND restaurante_id = $3", [mm, pratoId, restauranteId]);
  }
  await apagarArquivo(antes.url);
  return { ok: true, url, medida };
}

/** Fuso usado para dizer a que dia uma venda pertence. (ROADMAP: fuso por restaurante.) */
export const FUSO = "America/Sao_Paulo";

export function hojeNoFuso(agora = new Date()): string {
  return diaOperacional(agora, 0);
}

/**
 * Dia de trabalho a que um instante pertence, no fuso do restaurante. Com a virada
 * às 5h, a 1h da madrugada de sábado ainda conta como sexta.
 */
export function diaOperacional(agora: Date, horaVirada: number): string {
  const deslocado = new Date(agora.getTime() - horaVirada * 60 * 60 * 1000);
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(deslocado);
}

/**
 * Vendas de um dia (no fuso do restaurante): mesas fechadas, total, por forma de
 * pagamento, pratos mais pedidos e tempo médio entre o pedido e o prato pronto.
 */
export async function vendasDoDia(db: Db, restauranteId: number, dataBruta: unknown) {
  const [cfg] = await db.query<{ hora_virada: number }>("SELECT hora_virada FROM restaurantes WHERE id = $1", [restauranteId]);
  const virada = cfg?.hora_virada ?? 5;
  const data = typeof dataBruta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataBruta) ? dataBruta : diaOperacional(new Date(), virada);
  if (Number.isNaN(Date.parse(data))) throw new ErroDeNegocio("Data inválida.");
  // O instante cai no dia de trabalho "data" quando, tirando a hora da virada, a data local é essa.
  const noDia = (coluna: string) => `((${coluna} AT TIME ZONE '${FUSO}') - make_interval(hours => $3))::date = $2::date`;

  const porForma = await db.query<{ forma: string; mesas: number; total_centavos: number }>(
    `SELECT s.forma_pagamento AS forma, COUNT(*)::int AS mesas, COALESCE(SUM(s.total_pago_centavos), 0)::float8 AS total_centavos
       FROM sessoes_mesa s JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND s.status = 'fechada'
        AND ${noDia("s.fechada_em")}
      GROUP BY s.forma_pagamento
      ORDER BY total_centavos DESC`,
    [restauranteId, data, virada],
  );
  const pratos = await db.query<{ nome: string; quantidade: number; total_centavos: number }>(
    `SELECT i.nome, SUM(i.quantidade)::int AS quantidade, SUM(i.quantidade * i.preco_centavos)::float8 AS total_centavos
       FROM itens_pedido i
       JOIN pedidos p ON p.id = i.pedido_id
       JOIN sessoes_mesa s ON s.id = p.sessao_id
       JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.status <> 'recusado' AND s.status <> 'recusada'
        AND ${noDia("p.criado_em")}
      GROUP BY i.nome
      ORDER BY quantidade DESC, i.nome
      LIMIT 10`,
    [restauranteId, data, virada],
  );
  const [preparo] = await db.query<{ minutos: number | null; pedidos: number }>(
    `SELECT AVG(EXTRACT(EPOCH FROM (p.pronto_em - COALESCE(p.recebido_em, p.criado_em))) / 60)::float8 AS minutos, COUNT(*)::int AS pedidos
       FROM pedidos p JOIN sessoes_mesa s ON s.id = p.sessao_id JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.pronto_em IS NOT NULL
        AND ${noDia("p.criado_em")}`,
    [restauranteId, data, virada],
  );
  // O mesmo tempo, separado por fila: mostra se o gargalo é a cozinha ou o bar.
  const porFila = await db.query<{ destino: Destino; minutos: number; pedidos: number }>(
    `SELECT p.destino, AVG(EXTRACT(EPOCH FROM (p.pronto_em - COALESCE(p.recebido_em, p.criado_em))) / 60)::float8 AS minutos,
            COUNT(*)::int AS pedidos
       FROM pedidos p JOIN sessoes_mesa s ON s.id = p.sessao_id JOIN mesas m ON m.id = s.mesa_id
      WHERE m.restaurante_id = $1 AND p.pronto_em IS NOT NULL
        AND ${noDia("p.criado_em")}
      GROUP BY p.destino
      ORDER BY p.destino DESC`,
    [restauranteId, data, virada],
  );
  // Por prato: quais pratos demoram mais. Um pedido com vários pratos fica pronto de uma vez,
  // então o tempo do pedido conta para cada prato dele (uma vez por pedido).
  const porPrato = await db.query<{ nome: string; minutos: number; pedidos: number }>(
    `SELECT x.nome, AVG(x.minutos)::float8 AS minutos, COUNT(*)::int AS pedidos
       FROM (SELECT DISTINCT p.id, i.nome,
                    EXTRACT(EPOCH FROM (p.pronto_em - COALESCE(p.recebido_em, p.criado_em))) / 60 AS minutos
               FROM pedidos p
               JOIN itens_pedido i ON i.pedido_id = p.id
               JOIN sessoes_mesa s ON s.id = p.sessao_id JOIN mesas m ON m.id = s.mesa_id
              WHERE m.restaurante_id = $1 AND p.pronto_em IS NOT NULL
                AND ${noDia("p.criado_em")}) x
      GROUP BY x.nome
      ORDER BY minutos DESC, x.nome
      LIMIT 5`,
    [restauranteId, data, virada],
  );
  const total = porForma.reduce((t, f) => t + Number(f.total_centavos), 0);
  const mesas = porForma.reduce((t, f) => t + f.mesas, 0);
  return {
    data,
    hora_virada: virada,
    total_centavos: total,
    mesas_fechadas: mesas,
    ticket_medio_centavos: mesas > 0 ? Math.round(total / mesas) : 0,
    por_forma: porForma.map((f) => ({ ...f, total_centavos: Number(f.total_centavos) })),
    pratos: pratos.map((p) => ({ ...p, total_centavos: Number(p.total_centavos) })),
    preparo_medio_minutos: preparo?.minutos === null || preparo?.minutos === undefined ? null : Math.round(Number(preparo.minutos)),
    pedidos_com_preparo: preparo?.pedidos ?? 0,
    preparo_por_fila: porFila.map((f) => ({ destino: f.destino, minutos: Math.round(Number(f.minutos)), pedidos: f.pedidos })),
    preparo_por_prato: porPrato.map((f) => ({ nome: f.nome, minutos: Math.round(Number(f.minutos)), pedidos: f.pedidos })),
  };
}

const NOMES_FORMA: Record<string, string> = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro", outro: "Outro" };

/**
 * Célula de planilha: entre aspas e protegida contra fórmula. Um prato chamado
 * "=HYPERLINK(...)" viraria fórmula ao abrir no Excel; o apóstrofo impede.
 */
function celula(v: string | number): string {
  let t = String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

function reaisCsv(centavos: number): string {
  return (centavos / 100).toFixed(2).replace(".", ",");
}

/** Vendas do dia em CSV para o Excel em português: ponto e vírgula, vírgula decimal e BOM. */
export function vendasEmCsv(v: Awaited<ReturnType<typeof vendasDoDia>>): string {
  const linhas: (string | number)[][] = [
    ["Vendas do dia", v.data],
    ["Total recebido (R$)", reaisCsv(v.total_centavos)],
    ["Mesas fechadas", v.mesas_fechadas],
    ["Ticket médio (R$)", reaisCsv(v.ticket_medio_centavos)],
    ["Tempo médio de preparo (min)", v.preparo_medio_minutos ?? ""],
    ...v.preparo_por_fila.map((f) => [`Preparo na ${f.destino === "bar" ? "fila do bar" : "cozinha"} (min)`, f.minutos]),
    ...v.preparo_por_prato.map((f) => [`Preparo de ${f.nome} (min)`, f.minutos]),
    [],
    ["Forma de pagamento", "Mesas", "Total (R$)"],
    ...v.por_forma.map((f) => [NOMES_FORMA[f.forma] ?? f.forma, f.mesas, reaisCsv(f.total_centavos)]),
    [],
    ["Prato", "Quantidade", "Total (R$)"],
    ...v.pratos.map((p) => [p.nome, p.quantidade, reaisCsv(p.total_centavos)]),
  ];
  return "\uFEFF" + linhas.map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
}
