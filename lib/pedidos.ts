/**
 * Lado do cliente da mesa: enviar pedido, acompanhar, chamar o garçom e ver a conta.
 * O cliente não paga pelo app: ele vê o total e pede a conta, que é fechada no caixa.
 */
import type { Db } from "./db";
import { buscarMesa } from "./cardapio";
import { ErroDeNegocio } from "./erros";
import { taxaServico } from "./dinheiro";

export type StatusPedido = "aguardando_aprovacao" | "recebido" | "preparando" | "pronto" | "entregue" | "recusado";
export type Destino = "cozinha" | "bar";
export type StatusSessao = "aguardando_aprovacao" | "aberta" | "fechada" | "recusada";

export type ItemEntrada = { pratoId: number; quantidade: number; observacao?: string; adicionais?: number[] };
export type PedidoEntrada = { nomeCliente?: string; observacao?: string; itens: ItemEntrada[] };

export const MAX_QUANTIDADE = 20;
/** Pedido igual ao anterior da mesa dentro deste prazo é tratado como clique duplo. */
export const SEGUNDOS_PEDIDO_REPETIDO = 10;
/** Teto de pedidos por mesa em um minuto, contra abuso de quem fotografou o QR. */
export const MAX_PEDIDOS_POR_MINUTO = 8;
export const MAX_ITENS = 30;
export const MAX_ADICIONAIS = 10;
const MAX_TEXTO = 200;

type SessaoAtiva = { id: number; status: StatusSessao };

export async function sessaoAtiva(db: Db, mesaId: number): Promise<SessaoAtiva | null> {
  const [s] = await db.query<SessaoAtiva>(
    "SELECT id, status FROM sessoes_mesa WHERE mesa_id = $1 AND status IN ('aguardando_aprovacao','aberta')",
    [mesaId],
  );
  return s ?? null;
}

function limparTexto(t: unknown): string {
  return typeof t === "string" ? t.trim().slice(0, MAX_TEXTO) : "";
}

/** Valida a entrada vinda do navegador. Lança ErroDeNegocio com mensagem para o cliente. */
export function validarPedido(entrada: unknown): PedidoEntrada {
  if (!entrada || typeof entrada !== "object") throw new ErroDeNegocio("Pedido inválido.");
  const e = entrada as Record<string, unknown>;
  if (!Array.isArray(e.itens) || e.itens.length === 0) throw new ErroDeNegocio("O pedido está vazio.");
  if (e.itens.length > MAX_ITENS) throw new ErroDeNegocio("Itens demais em um só pedido.");
  const itens = e.itens.map((i): ItemEntrada => {
    const item = (i ?? {}) as Record<string, unknown>;
    const pratoId = Number(item.pratoId);
    const quantidade = Number(item.quantidade);
    if (!Number.isInteger(pratoId) || pratoId <= 0) throw new ErroDeNegocio("Prato inválido.");
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAX_QUANTIDADE) {
      throw new ErroDeNegocio(`A quantidade deve ser de 1 a ${MAX_QUANTIDADE}.`);
    }
    const brutos = item.adicionais ?? [];
    if (!Array.isArray(brutos) || brutos.length > MAX_ADICIONAIS) throw new ErroDeNegocio("Adicionais inválidos.");
    const adicionais = [...new Set(brutos.map(Number))];
    if (adicionais.some((a) => !Number.isInteger(a) || a <= 0)) throw new ErroDeNegocio("Adicionais inválidos.");
    return { pratoId, quantidade, observacao: limparTexto(item.observacao), adicionais: adicionais.sort((a, b) => a - b) };
  });
  return { nomeCliente: limparTexto(e.nomeCliente).slice(0, 40), observacao: limparTexto(e.observacao), itens };
}

/**
 * Cria um pedido para a mesa do QR code.
 * - Mesa vazia: abre uma sessão "aguardando aprovação"; o garçom confirma antes
 *   de o pedido ir para a cozinha (evita trote de quem fotografou o QR).
 * - Mesa já aprovada: o pedido vai direto para a cozinha como "recebido".
 */
export async function criarPedido(db: Db, token: string, entradaBruta: unknown, opcoes: { peloGarcom?: boolean } = {}) {
  const entrada = validarPedido(entradaBruta);
  const mesa = await buscarMesa(db, token);

  return db.transaction(async (tx) => {
    // Trava a mesa para dois celulares não abrirem duas sessões ao mesmo tempo.
    await tx.query("SELECT id FROM mesas WHERE id = $1 FOR UPDATE", [mesa.id]);

    const ids = [...new Set(entrada.itens.map((i) => i.pratoId))];
    const pratos = await tx.query<{ id: number; nome: string; preco_centavos: number; disponivel: boolean; destino: Destino }>(
      `SELECT p.id, p.nome, p.preco_centavos, p.disponivel, c.destino
         FROM pratos p JOIN categorias c ON c.id = p.categoria_id
        WHERE p.restaurante_id = $1 AND NOT p.arquivado AND p.id = ANY($2::int[])`,
      [mesa.restaurante_id, ids],
    );
    const porId = new Map(pratos.map((p) => [p.id, p]));
    for (const item of entrada.itens) {
      const p = porId.get(item.pratoId);
      if (!p) throw new ErroDeNegocio("Um dos pratos não existe mais no cardápio.");
      if (!p.disponivel) throw new ErroDeNegocio(`${p.nome} acabou. Tire do carrinho para continuar.`);
    }

    // Adicionais: precisam ser do mesmo prato e estar disponíveis. O preço do item já os inclui.
    const idsAdicionais = [...new Set(entrada.itens.flatMap((i) => i.adicionais ?? []))];
    const extras = idsAdicionais.length
      ? await tx.query<{ id: number; prato_id: number; nome: string; preco_centavos: number; disponivel: boolean }>(
          "SELECT id, prato_id, nome, preco_centavos, disponivel FROM adicionais WHERE id = ANY($1::int[]) ORDER BY ordem, id",
          [idsAdicionais],
        )
      : [];
    const linhas: LinhaItem[] = entrada.itens.map((item) => {
      const p = porId.get(item.pratoId)!;
      const escolhidos = extras.filter((x) => (item.adicionais ?? []).includes(x.id));
      if (escolhidos.length !== (item.adicionais ?? []).length || escolhidos.some((x) => x.prato_id !== p.id)) {
        throw new ErroDeNegocio(`Um adicional de ${p.nome} não existe mais. Abra o prato de novo.`);
      }
      const acabou = escolhidos.find((x) => !x.disponivel);
      if (acabou) throw new ErroDeNegocio(`${acabou.nome} acabou. Tire o adicional de ${p.nome} para continuar.`);
      return {
        prato_id: p.id,
        destino: p.destino,
        nome: p.nome,
        quantidade: item.quantidade,
        observacao: item.observacao ?? "",
        adicionais: escolhidos.map((x) => x.nome).join(", "),
        preco_centavos: p.preco_centavos + escolhidos.reduce((t, x) => t + x.preco_centavos, 0),
      };
    });

    let sessao = await sessaoAtiva(tx, mesa.id);
    if (!sessao) {
      // O garçom está na mesa: o pedido dele já abre a mesa aprovada.
      const statusInicial = opcoes.peloGarcom ? "aberta" : "aguardando_aprovacao";
      const [nova] = await tx.query<SessaoAtiva>(
        "INSERT INTO sessoes_mesa (mesa_id, status) VALUES ($1, $2) RETURNING id, status",
        [mesa.id, statusInicial],
      );
      sessao = nova;
    } else if (opcoes.peloGarcom && sessao.status === "aguardando_aprovacao") {
      // Pedido do garçom numa mesa que esperava aprovação vale como aprovação.
      await tx.query("UPDATE sessoes_mesa SET status = 'aberta' WHERE id = $1", [sessao.id]);
      await tx.query(
        "UPDATE pedidos SET status = 'recebido', recebido_em = now(), atualizado_em = now() WHERE sessao_id = $1 AND status = 'aguardando_aprovacao'",
        [sessao.id],
      );
      sessao = { ...sessao, status: "aberta" };
    }
    await conferirRepeticao(tx, sessao.id, entrada, linhas);
    const status: StatusPedido = sessao.status === "aberta" ? "recebido" : "aguardando_aprovacao";

    // Um pedido por fila: a cozinha não vê a cerveja, e o bar não vê a batata.
    // Os pedidos do mesmo envio têm a mesma hora (now() da transação).
    const pedidoIds: number[] = [];
    for (const destino of DESTINOS) {
      const daFila = linhas.filter((l) => l.destino === destino);
      if (daFila.length === 0) continue;
      const [pedido] = await tx.query<{ id: number }>(
        `INSERT INTO pedidos (sessao_id, nome_cliente, observacao, status, destino, recebido_em)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $4 = 'recebido' THEN now() END) RETURNING id`,
        [sessao.id, entrada.nomeCliente ?? "", entrada.observacao ?? "", status, destino],
      );
      pedidoIds.push(pedido.id);
      for (const l of daFila) {
        await tx.query(
          `INSERT INTO itens_pedido (pedido_id, prato_id, nome, preco_centavos, quantidade, observacao, adicionais)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [pedido.id, l.prato_id, l.nome, l.preco_centavos, l.quantidade, l.observacao, l.adicionais],
        );
      }
    }
    return { pedidoId: pedidoIds[0], pedidoIds, sessaoId: sessao.id, status };
  });
}

export const DESTINOS: Destino[] = ["cozinha", "bar"];

type LinhaItem = {
  prato_id: number;
  destino: Destino;
  nome: string;
  quantidade: number;
  observacao: string;
  adicionais: string;
  preco_centavos: number;
};

function assinatura(itens: Pick<LinhaItem, "prato_id" | "quantidade" | "observacao" | "adicionais">[]): string {
  return itens
    .map((i) => `${i.prato_id}x${i.quantidade}:${i.observacao}+${i.adicionais}`)
    .sort()
    .join("|");
}

/**
 * Barra o clique duplo (o mesmo pedido de novo em poucos segundos) e uma enxurrada
 * de pedidos na mesma mesa. Roda com a mesa travada, então dois toques ao mesmo
 * tempo também caem aqui. O pedido recusado não conta.
 */
async function conferirRepeticao(tx: Db, sessaoId: number, entrada: PedidoEntrada, linhas: LinhaItem[]) {
  const recentes = await tx.query<{ id: number; nome_cliente: string; observacao: string; repetido: boolean; envio: string }>(
    `SELECT id, nome_cliente, observacao, criado_em > now() - make_interval(secs => $2) AS repetido,
            criado_em::text AS envio
       FROM pedidos
      WHERE sessao_id = $1 AND status <> 'recusado' AND criado_em > now() - interval '1 minute'`,
    [sessaoId, SEGUNDOS_PEDIDO_REPETIDO],
  );
  // Conta envios, não pedidos: comida e bebida do mesmo envio viram dois pedidos.
  if (new Set(recentes.map((p) => p.envio)).size >= MAX_PEDIDOS_POR_MINUTO) {
    throw new ErroDeNegocio("Muitos pedidos seguidos nesta mesa. Espere um minuto ou chame o garçom.", 429);
  }
  const candidatos = recentes.filter(
    (p) => p.repetido && p.nome_cliente === (entrada.nomeCliente ?? "") && p.observacao === (entrada.observacao ?? ""),
  );
  if (candidatos.length === 0) return;
  const itens = await tx.query<{ pedido_id: number; prato_id: number; quantidade: number; observacao: string; adicionais: string }>(
    "SELECT pedido_id, prato_id, quantidade, observacao, adicionais FROM itens_pedido WHERE pedido_id = ANY($1::int[])",
    [candidatos.map((p) => p.id)],
  );
  const novo = assinatura(linhas);
  // Compara envio com envio (juntando a parte da cozinha e a do bar).
  for (const envio of new Set(candidatos.map((p) => p.envio))) {
    const ids = candidatos.filter((p) => p.envio === envio).map((p) => p.id);
    if (assinatura(itens.filter((i) => ids.includes(i.pedido_id))) === novo) {
      throw new ErroDeNegocio("Esse pedido acabou de ser enviado. Confira os pedidos da mesa antes de mandar de novo.", 409);
    }
  }
}

export type ItemConta = { nome: string; quantidade: number; preco_centavos: number; total_centavos: number };

export type Conta = {
  itens: ItemConta[];
  subtotal_centavos: number;
  taxa_servico_centavos: number;
  total_centavos: number;
};

/** Soma os itens da sessão, sem pedidos recusados, agrupando o mesmo prato pelo mesmo preço. */
export async function calcularConta(db: Db, sessaoId: number, comTaxa: boolean): Promise<Conta> {
  const linhas = await db.query<{ nome: string; adicionais: string; preco_centavos: number; quantidade: number }>(
    `SELECT i.nome, i.adicionais, i.preco_centavos, SUM(i.quantidade)::int AS quantidade
       FROM itens_pedido i JOIN pedidos p ON p.id = i.pedido_id
      WHERE p.sessao_id = $1 AND p.status <> 'recusado'
      GROUP BY i.nome, i.adicionais, i.preco_centavos
      ORDER BY i.nome, i.adicionais`,
    [sessaoId],
  );
  const itens = linhas.map(({ adicionais, ...l }) => ({
    ...l,
    nome: adicionais ? `${l.nome} (+ ${adicionais})` : l.nome,
    total_centavos: l.preco_centavos * l.quantidade,
  }));
  const subtotal = itens.reduce((s, i) => s + i.total_centavos, 0);
  const taxa = comTaxa ? taxaServico(subtotal) : 0;
  return { itens, subtotal_centavos: subtotal, taxa_servico_centavos: taxa, total_centavos: subtotal + taxa };
}

export type PedidoVisao = {
  id: number;
  nome_cliente: string;
  status: StatusPedido;
  criado_em: string;
  destino?: Destino;
  itens: { nome: string; quantidade: number; observacao: string; adicionais: string }[];
};

export async function pedidosDaSessao(db: Db, sessaoId: number): Promise<PedidoVisao[]> {
  const pedidos = await db.query<Omit<PedidoVisao, "itens">>(
    "SELECT id, nome_cliente, status, criado_em, destino FROM pedidos WHERE sessao_id = $1 ORDER BY id",
    [sessaoId],
  );
  return anexarItens(db, pedidos);
}

export async function anexarItens<T extends { id: number }>(
  db: Db,
  pedidos: T[],
): Promise<(T & { itens: PedidoVisao["itens"] })[]> {
  if (pedidos.length === 0) return [];
  const itens = await db.query<{ pedido_id: number; nome: string; quantidade: number; observacao: string; adicionais: string }>(
    "SELECT pedido_id, nome, quantidade, observacao, adicionais FROM itens_pedido WHERE pedido_id = ANY($1::int[]) ORDER BY id",
    [pedidos.map((p) => p.id)],
  );
  return pedidos.map((p) => ({
    ...p,
    itens: itens
      .filter((i) => i.pedido_id === p.id)
      .map(({ nome, quantidade, observacao, adicionais }) => ({ nome, quantidade, observacao, adicionais })),
  }));
}

/** O que o cliente vê no celular: situação da mesa, pedidos e conta. */
export type ItemDaRodada = { prato_id: number | null; nome: string; quantidade: number; observacao: string; adicionais: string };

/**
 * Itens do último envio da mesa (as partes da cozinha e do bar têm a mesma hora),
 * sem o que foi recusado. Serve para o garçom repetir a rodada.
 */
export async function ultimaRodada(db: Db, sessaoId: number): Promise<ItemDaRodada[]> {
  return db.query<ItemDaRodada>(
    `SELECT i.prato_id, i.nome, i.quantidade, i.observacao, i.adicionais
       FROM itens_pedido i JOIN pedidos p ON p.id = i.pedido_id
      WHERE p.sessao_id = $1 AND p.status <> 'recusado'
        AND p.criado_em = (SELECT MAX(criado_em) FROM pedidos WHERE sessao_id = $1 AND status <> 'recusado')
      ORDER BY i.id`,
    [sessaoId],
  );
}

export async function situacaoDaMesa(db: Db, token: string) {
  const mesa = await buscarMesa(db, token);
  const sessao = await sessaoAtiva(db, mesa.id);
  if (!sessao) {
    return { mesa: { numero: mesa.numero, restaurante: mesa.restaurante_nome }, sessao: null, pedidos: [], conta: null, chamados: [] };
  }
  const [pedidos, conta, chamados] = await Promise.all([
    pedidosDaSessao(db, sessao.id),
    calcularConta(db, sessao.id, mesa.taxa_servico),
    db.query<{ tipo: string }>("SELECT tipo FROM chamados WHERE sessao_id = $1 AND status = 'aberto'", [sessao.id]),
  ]);
  return {
    mesa: { numero: mesa.numero, restaurante: mesa.restaurante_nome },
    sessao,
    pedidos,
    conta,
    chamados: chamados.map((c) => c.tipo),
  };
}

/** Cliente chama o garçom ou pede a conta. Não duplica um chamado que ainda está aberto. */
export async function chamar(db: Db, token: string, tipo: unknown) {
  if (tipo !== "garcom" && tipo !== "conta") throw new ErroDeNegocio("Tipo de chamado inválido.");
  const mesa = await buscarMesa(db, token);
  const sessao = await sessaoAtiva(db, mesa.id);
  if (!sessao) throw new ErroDeNegocio("Faça um pedido primeiro para abrir a mesa.", 409);
  if (tipo === "conta" && sessao.status !== "aberta") {
    throw new ErroDeNegocio("O garçom ainda vai confirmar a mesa. Aguarde um instante.", 409);
  }
  const [existente] = await db.query<{ id: number }>(
    "SELECT id FROM chamados WHERE sessao_id = $1 AND tipo = $2 AND status = 'aberto'",
    [sessao.id, tipo],
  );
  if (existente) return { chamadoId: existente.id, jaExistia: true };
  const [novo] = await db.query<{ id: number }>(
    "INSERT INTO chamados (sessao_id, tipo) VALUES ($1, $2) RETURNING id",
    [sessao.id, tipo],
  );
  return { chamadoId: novo.id, jaExistia: false };
}
