import { beforeEach, describe, expect, it } from "vitest";
import { criarBancoEmMemoria, type Db } from "@/lib/db";
import { semearDemo, SLUG_DEMO } from "@/lib/seed";
import { buscarCardapio, buscarMesa } from "@/lib/cardapio";
import { chamar, criarPedido, situacaoDaMesa, validarPedido } from "@/lib/pedidos";
import {
  buscarRestaurantePorSlug,
  executarAcao,
  diaOperacional,
  hojeNoFuso,
  vendasEmCsv,
  painelCaixa,
  painelCozinha,
  painelGarcom,
  podeAvancar,
  vendasDoDia,
} from "@/lib/equipe";
import { ErroDeNegocio } from "@/lib/erros";
import { deveSemearDemo } from "@/lib/db";
import { mesaParada } from "@/lib/tempo";
import { agruparPorMesa } from "@/components/equipe/agrupar";

let db: Db;
let restauranteId: number;
let pratos: Record<string, number>;

beforeEach(async () => {
  db = await criarBancoEmMemoria();
  await semearDemo(db);
  restauranteId = (await buscarRestaurantePorSlug(db, SLUG_DEMO)).id;
  const cardapio = await buscarCardapio(db, restauranteId);
  pratos = Object.fromEntries(cardapio.flatMap((c) => c.pratos).map((p) => [p.nome, p.id]));
});

/** Dia de trabalho de agora, com a virada padrão às 5h. */
const hoje = () => diaOperacional(new Date(), 5);

async function pedir(token: string, itens: [string, number][], nome = "Ana") {
  return criarPedido(db, token, { nomeCliente: nome, itens: itens.map(([n, q]) => ({ pratoId: pratos[n], quantidade: q })) });
}

describe("semente de demonstração", () => {
  it("é criada uma vez só", async () => {
    await semearDemo(db);
    const r = await db.query("SELECT id FROM restaurantes");
    expect(r).toHaveLength(1);
  });

  it("tem 6 mesas e 3 categorias", async () => {
    expect((await buscarMesa(db, "demo-mesa-6")).numero).toBe(6);
    expect(await buscarCardapio(db, restauranteId)).toHaveLength(3);
  });
});

describe("primeiro pedido de uma mesa vazia", () => {
  it("espera o garçom aprovar antes de ir para a cozinha", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 1]]);
    expect(r.status).toBe("aguardando_aprovacao");
    expect((await painelCozinha(db, restauranteId)).pedidos).toHaveLength(0);

    const garcom = await painelGarcom(db, restauranteId);
    expect(garcom.aprovacoes).toHaveLength(1);
    expect(garcom.aprovacoes[0].mesa).toBe(1);

    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const cozinha = await painelCozinha(db, restauranteId);
    expect(cozinha.pedidos).toHaveLength(1);
    expect(cozinha.pedidos[0].status).toBe("recebido");
    expect(cozinha.pedidos[0].itens[0]).toMatchObject({ nome: "Tropeiro", quantidade: 1 });
  });

  it("os pedidos seguintes da mesa aprovada vão direto para a cozinha", async () => {
    const r = await pedir("demo-mesa-2", [["Batata frita", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const r2 = await pedir("demo-mesa-2", [["Cerveja 600 ml", 2]], "Bia");
    expect(r2.status).toBe("recebido");
    expect(r2.sessaoId).toBe(r.sessaoId);
  });

  it("dois pedidos antes da aprovação ficam na mesma sessão", async () => {
    const a = await pedir("demo-mesa-3", [["Batata frita", 1]]);
    const b = await pedir("demo-mesa-3", [["Suco de laranja", 1]], "Caio");
    expect(b.sessaoId).toBe(a.sessaoId);
    expect(b.status).toBe("aguardando_aprovacao");
  });

  it("recusar a mesa recusa os pedidos e libera a mesa", async () => {
    const r = await pedir("demo-mesa-4", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "recusar_mesa", sessaoId: r.sessaoId });
    const situacao = await situacaoDaMesa(db, "demo-mesa-4");
    expect(situacao.sessao).toBeNull();
    const novo = await pedir("demo-mesa-4", [["Tropeiro", 1]]);
    expect(novo.sessaoId).not.toBe(r.sessaoId);
  });
});

describe("fila do bar", () => {
  it("comida vai para a cozinha e bebida para o bar, com a conta junta", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 1], ["Cerveja 600 ml", 2], ["Suco de laranja", 1]]);
    expect(r.pedidoIds).toHaveLength(2);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const cozinha = await painelCozinha(db, restauranteId);
    const bar = await painelCozinha(db, restauranteId, "bar");
    expect(cozinha.pedidos.flatMap((p) => p.itens.map((i) => i.nome))).toEqual(["Tropeiro"]);
    expect(bar.pedidos.flatMap((p) => p.itens.map((i) => i.nome)).sort()).toEqual(["Cerveja 600 ml", "Suco de laranja"]);
    const situacao = await situacaoDaMesa(db, "demo-mesa-1");
    expect(situacao.conta!.itens).toHaveLength(3);
    // O bar marca pronto e o garçom vê que é bebida.
    const pedidoBar = bar.pedidos[0].id;
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: pedidoBar, status: "pronto" });
    const prontos = (await painelGarcom(db, restauranteId)).prontos;
    expect(prontos.map((p) => p.destino)).toEqual(["bar"]);
  });

  it("cada fila vê como está a outra metade do mesmo envio", async () => {
    const r = await pedir("demo-mesa-6", [["Tropeiro", 1], ["Cerveja 600 ml", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    let cozinha = await painelCozinha(db, restauranteId);
    let bar = await painelCozinha(db, restauranteId, "bar");
    expect(cozinha.pedidos[0].outra_fila).toBe("recebido");
    expect(bar.pedidos[0].outra_fila).toBe("recebido");
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: bar.pedidos[0].id, status: "pronto" });
    cozinha = await painelCozinha(db, restauranteId);
    expect(cozinha.pedidos[0].outra_fila).toBe("pronto");
    // Um pedido só de comida, mandado depois, não tem outra metade.
    await pedir("demo-mesa-6", [["Pastel de angu", 1]], "Bia");
    cozinha = await painelCozinha(db, restauranteId);
    bar = await painelCozinha(db, restauranteId, "bar");
    expect(cozinha.pedidos.find((p) => p.nome_cliente === "Bia")!.outra_fila).toBeNull();
  });

  it("garçom entrega prato e bebida da mesma mesa de uma vez, tudo ou nada", async () => {
    const r = await pedir("demo-mesa-2", [["Tropeiro", 1], ["Cerveja 600 ml", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    for (const id of r.pedidoIds) await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: id, status: "pronto" });
    const prontos = (await painelGarcom(db, restauranteId)).prontos;
    expect(agruparPorMesa(prontos)).toHaveLength(1);
    expect(agruparPorMesa(prontos)[0].pedidos).toHaveLength(2);
    // Um pedido de outro restaurante ou ainda não pronto na lista: nada muda.
    const outro = await pedir("demo-mesa-3", [["Tropeiro", 1]]);
    await expect(
      executarAcao(db, restauranteId, { acao: "entregar_pedidos", pedidoIds: [...r.pedidoIds, outro.pedidoId] }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await painelGarcom(db, restauranteId)).prontos).toHaveLength(2);
    const ok = (await executarAcao(db, restauranteId, { acao: "entregar_pedidos", pedidoIds: r.pedidoIds })) as { entregues: number };
    expect(ok.entregues).toBe(2);
    expect((await painelGarcom(db, restauranteId)).prontos).toHaveLength(0);
    await expect(executarAcao(db, restauranteId, { acao: "entregar_pedidos", pedidoIds: [] })).rejects.toThrow(/inválidos/);
  });

  it("pedido que já mudou de estado não volta atrás (409)", async () => {
    const r = await pedir("demo-mesa-4", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    // A cozinha começou a preparar enquanto outra tela ainda via "recebido".
    await db.query("UPDATE pedidos SET status = 'preparando' WHERE id = $1", [r.pedidoId]);
    await expect(
      executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "recusado" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("só bebida não aparece na cozinha", async () => {
    const r = await pedir("demo-mesa-2", [["Cerveja 600 ml", 1]]);
    expect(r.pedidoIds).toHaveLength(1);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    expect((await painelCozinha(db, restauranteId)).pedidos).toHaveLength(0);
    expect((await painelCozinha(db, restauranteId, "bar")).pedidos).toHaveLength(1);
  });

  it("o dono muda a fila de uma categoria, só para os próximos pedidos", async () => {
    const [petiscos] = await db.query<{ id: number }>("SELECT id FROM categorias WHERE nome = 'Petiscos'");
    const antes = await pedir("demo-mesa-3", [["Batata frita", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: antes.sessaoId });
    await executarAcao(db, restauranteId, { acao: "destino_categoria", categoriaId: petiscos.id, destino: "bar" });
    await pedir("demo-mesa-3", [["Pastel de angu", 1]]);
    expect((await painelCozinha(db, restauranteId)).pedidos.flatMap((p) => p.itens.map((i) => i.nome))).toEqual(["Batata frita"]);
    expect((await painelCozinha(db, restauranteId, "bar")).pedidos.flatMap((p) => p.itens.map((i) => i.nome))).toEqual([
      "Pastel de angu",
    ]);
    await expect(
      executarAcao(db, restauranteId, { acao: "destino_categoria", categoriaId: petiscos.id, destino: "copa" }),
    ).rejects.toThrow(/cozinha ou bar/);
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    await expect(
      executarAcao(db, outro.id, { acao: "destino_categoria", categoriaId: petiscos.id, destino: "cozinha" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("envio com comida e bebida repetido conta como clique duplo, e conta um envio só no limite", async () => {
    await pedir("demo-mesa-4", [["Tropeiro", 1], ["Cerveja 600 ml", 1]]);
    await expect(pedir("demo-mesa-4", [["Cerveja 600 ml", 1], ["Tropeiro", 1]])).rejects.toMatchObject({ status: 409 });
    // Só a cerveja de novo não é repetição do envio misto.
    await pedir("demo-mesa-4", [["Cerveja 600 ml", 1]]);
    for (const n of ["B", "C", "D", "E", "F"]) await pedir("demo-mesa-4", [["Tropeiro", 1], ["Suco de laranja", 1]], n);
    // Até 8 envios passam, mesmo virando 15 pedidos; o 9º envio não.
    await pedir("demo-mesa-4", [["Tropeiro", 1], ["Suco de laranja", 1]], "G");
    await expect(pedir("demo-mesa-4", [["Tropeiro", 1]], "H")).rejects.toMatchObject({ status: 429 });
  });
});

describe("pedido repetido e enxurrada", () => {
  it("o mesmo pedido de novo em poucos segundos é barrado como clique duplo", async () => {
    const r = await pedir("demo-mesa-2", [["Tropeiro", 1], ["Cerveja 600 ml", 2]]);
    await expect(pedir("demo-mesa-2", [["Cerveja 600 ml", 2], ["Tropeiro", 1]])).rejects.toMatchObject({ status: 409 });
    // Outra pessoa ou outros itens passam.
    await pedir("demo-mesa-2", [["Tropeiro", 1], ["Cerveja 600 ml", 2]], "Bia");
    await pedir("demo-mesa-2", [["Tropeiro", 1]]);
    // Passado o prazo, o mesmo pedido vale de novo (pode ser outra rodada de cerveja).
    await db.query("UPDATE pedidos SET criado_em = now() - interval '11 seconds' WHERE sessao_id = $1", [r.sessaoId]);
    await pedir("demo-mesa-2", [["Tropeiro", 1], ["Cerveja 600 ml", 2]]);
  });

  it("pedido recusado não conta como repetido", async () => {
    const r = await pedir("demo-mesa-3", [["Batata frita", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "recusado" });
    expect((await pedir("demo-mesa-3", [["Batata frita", 1]])).status).toBe("recebido");
  });

  it("garçom também não lança o mesmo pedido duas vezes seguidas", async () => {
    const corpo = { acao: "lancar_pedido", mesa: 6, itens: [{ pratoId: pratos["Tropeiro"], quantidade: 1 }] };
    await executarAcao(db, restauranteId, corpo);
    await expect(executarAcao(db, restauranteId, corpo)).rejects.toMatchObject({ status: 409 });
  });

  it("mais de 8 pedidos por minuto na mesma mesa são barrados", async () => {
    const nomes = ["A", "B", "C", "D", "E", "F", "G", "H"];
    for (const n of nomes) await pedir("demo-mesa-1", [["Suco de laranja", 1]], n);
    await expect(pedir("demo-mesa-1", [["Suco de laranja", 1]], "I")).rejects.toMatchObject({ status: 429 });
  });
});

describe("validação do pedido", () => {
  it("recusa pedido vazio, quantidade zero e quantidade alta", () => {
    expect(() => validarPedido({ itens: [] })).toThrow(ErroDeNegocio);
    expect(() => validarPedido({ itens: [{ pratoId: 1, quantidade: 0 }] })).toThrow(ErroDeNegocio);
    expect(() => validarPedido({ itens: [{ pratoId: 1, quantidade: 21 }] })).toThrow(ErroDeNegocio);
    expect(() => validarPedido(null)).toThrow(ErroDeNegocio);
  });

  it("corta textos longos", () => {
    const v = validarPedido({ nomeCliente: "x".repeat(100), itens: [{ pratoId: 1, quantidade: 1, observacao: "y".repeat(500) }] });
    expect(v.nomeCliente).toHaveLength(40);
    expect(v.itens[0].observacao).toHaveLength(200);
  });

  it("recusa prato pausado pelo dono", async () => {
    await executarAcao(db, restauranteId, { acao: "alternar_prato", pratoId: pratos["Tropeiro"] });
    await expect(pedir("demo-mesa-1", [["Tropeiro", 1]])).rejects.toThrow(/acabou/);
    expect((await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).some((p) => p.nome === "Tropeiro")).toBe(false);
  });

  it("recusa prato de outro restaurante", async () => {
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    const [cat] = await db.query<{ id: number }>("INSERT INTO categorias (restaurante_id, nome) VALUES ($1, 'C') RETURNING id", [outro.id]);
    const [p] = await db.query<{ id: number }>(
      "INSERT INTO pratos (restaurante_id, categoria_id, nome, preco_centavos) VALUES ($1, $2, 'Alheio', 100) RETURNING id",
      [outro.id, cat.id],
    );
    await expect(criarPedido(db, "demo-mesa-1", { itens: [{ pratoId: p.id, quantidade: 1 }] })).rejects.toThrow(/não existe/);
  });

  it("recusa QR code de mesa inexistente", async () => {
    await expect(pedir("mesa-que-nao-existe", [["Tropeiro", 1]])).rejects.toMatchObject({ status: 404 });
  });
});

describe("cozinha e garçom", () => {
  it("o pedido anda de recebido até entregue, sem pular para trás", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "preparando" });
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "pronto" });

    expect((await painelGarcom(db, restauranteId)).prontos.map((p) => p.id)).toEqual([r.pedidoId]);
    await expect(
      executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "recebido" }),
    ).rejects.toThrow(ErroDeNegocio);

    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "entregue" });
    expect((await painelCozinha(db, restauranteId)).pedidos).toHaveLength(0);
    expect((await painelGarcom(db, restauranteId)).prontos).toHaveLength(0);
  });

  it("garçom lança pedido numa mesa vazia e vai direto para a cozinha", async () => {
    const r = (await executarAcao(db, restauranteId, {
      acao: "lancar_pedido",
      mesa: 6,
      nomeCliente: "Seu José",
      itens: [{ pratoId: pratos["Tropeiro"], quantidade: 1 }],
    })) as { status: string; sessaoId: number };
    expect(r.status).toBe("recebido");
    expect((await painelGarcom(db, restauranteId)).aprovacoes).toHaveLength(0);
    expect((await painelCozinha(db, restauranteId)).pedidos.map((p) => p.mesa)).toEqual([6]);
    // O cliente pode pedir em seguida pelo celular, sem nova aprovação.
    expect((await pedir("demo-mesa-6", [["Suco de laranja", 1]])).status).toBe("recebido");
  });

  it("pedido do garçom numa mesa que esperava aprovação aprova a mesa", async () => {
    const r = await pedir("demo-mesa-5", [["Batata frita", 1]]);
    expect(r.status).toBe("aguardando_aprovacao");
    await executarAcao(db, restauranteId, {
      acao: "lancar_pedido",
      mesa: 5,
      itens: [{ pratoId: pratos["Cerveja 600 ml"], quantidade: 2 }],
    });
    // A batata vai para a cozinha e a cerveja para o bar, as duas já aprovadas.
    const cozinha = await painelCozinha(db, restauranteId);
    const bar = await painelCozinha(db, restauranteId, "bar");
    expect(cozinha.pedidos.filter((p) => p.mesa === 5).map((p) => p.itens[0].nome)).toEqual(["Batata frita"]);
    expect(bar.pedidos.filter((p) => p.mesa === 5).map((p) => p.itens[0].nome)).toEqual(["Cerveja 600 ml"]);
    expect([...cozinha.pedidos, ...bar.pedidos].every((p) => p.status === "recebido")).toBe(true);
  });

  it("garçom não lança pedido em mesa de outro restaurante nem em mesa inexistente", async () => {
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    const corpo = { acao: "lancar_pedido", mesa: 1, itens: [{ pratoId: pratos["Tropeiro"], quantidade: 1 }] };
    await expect(executarAcao(db, outro.id, corpo)).rejects.toMatchObject({ status: 404 });
    await expect(executarAcao(db, restauranteId, { ...corpo, mesa: 99 })).rejects.toMatchObject({ status: 404 });
  });

  it("painéis trazem a hora do último pedido para avisar mesa parada", async () => {
    const r = await pedir("demo-mesa-4", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    await db.query("UPDATE pedidos SET criado_em = now() - interval '2 hours' WHERE sessao_id = $1", [r.sessaoId]);
    const mesa = (await painelGarcom(db, restauranteId)).mesas.find((m) => m.numero === 4)!;
    expect(mesaParada(mesa.ultimo_pedido_em, false)).toBe(true);
    const sessao = (await painelCaixa(db, restauranteId)).sessoes.find((s) => s.mesa === 4)!;
    expect(mesaParada(sessao.ultimo_pedido_em, sessao.pediu_conta)).toBe(true);
    // Um pedido novo tira o aviso.
    await pedir("demo-mesa-4", [["Suco de laranja", 1]]);
    const depois = (await painelGarcom(db, restauranteId)).mesas.find((m) => m.numero === 4)!;
    expect(mesaParada(depois.ultimo_pedido_em, false)).toBe(false);
  });

  it("o dono escolhe o tempo do aviso de mesa parada, ou desliga", async () => {
    const r = await pedir("demo-mesa-4", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    await db.query("UPDATE pedidos SET criado_em = now() - interval '40 minutes' WHERE sessao_id = $1", [r.sessaoId]);
    let painel = await painelGarcom(db, restauranteId);
    expect(painel.minutos_mesa_parada).toBe(60);
    const mesa = () => painel.mesas.find((m) => m.numero === 4)!;
    expect(mesaParada(mesa().ultimo_pedido_em, false, Date.now(), painel.minutos_mesa_parada)).toBe(false);
    await executarAcao(db, restauranteId, { acao: "definir_mesa_parada", minutos: 30 });
    painel = await painelGarcom(db, restauranteId);
    expect(mesaParada(mesa().ultimo_pedido_em, false, Date.now(), painel.minutos_mesa_parada)).toBe(true);
    expect((await painelCaixa(db, restauranteId)).minutos_mesa_parada).toBe(30);
    await executarAcao(db, restauranteId, { acao: "definir_mesa_parada", minutos: 0 });
    painel = await painelGarcom(db, restauranteId);
    expect(mesaParada(mesa().ultimo_pedido_em, false, Date.now(), painel.minutos_mesa_parada)).toBe(false);
    await expect(executarAcao(db, restauranteId, { acao: "definir_mesa_parada", minutos: 7 })).rejects.toThrow(/inválido/);
  });

  it("transições permitidas", () => {
    expect(podeAvancar("recebido", "preparando")).toBe(true);
    expect(podeAvancar("recebido", "pronto")).toBe(true);
    expect(podeAvancar("pronto", "preparando")).toBe(false);
    expect(podeAvancar("entregue", "pronto")).toBe(false);
    expect(podeAvancar("aguardando_aprovacao", "recebido")).toBe(false);
  });

  it("chamar o garçom não duplica o chamado aberto", async () => {
    await pedir("demo-mesa-5", [["Batata frita", 1]]);
    const a = await chamar(db, "demo-mesa-5", "garcom");
    const b = await chamar(db, "demo-mesa-5", "garcom");
    expect(b.jaExistia).toBe(true);
    expect(b.chamadoId).toBe(a.chamadoId);
    await executarAcao(db, restauranteId, { acao: "atender_chamado", chamadoId: a.chamadoId });
    expect((await painelGarcom(db, restauranteId)).chamados).toHaveLength(0);
  });

  it("não deixa chamar sem mesa aberta nem pedir conta antes da aprovação", async () => {
    await expect(chamar(db, "demo-mesa-6", "garcom")).rejects.toMatchObject({ status: 409 });
    await pedir("demo-mesa-6", [["Batata frita", 1]]);
    await expect(chamar(db, "demo-mesa-6", "conta")).rejects.toMatchObject({ status: 409 });
    await expect(chamar(db, "demo-mesa-6", "outra-coisa")).rejects.toThrow(ErroDeNegocio);
  });
});

describe("conta e fechamento no caixa", () => {
  it("soma os itens com 10% de serviço e fecha a mesa com a forma de pagamento", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 2], ["Cerveja 600 ml", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    await pedir("demo-mesa-1", [["Tropeiro", 1]], "Bia");

    const situacao = await situacaoDaMesa(db, "demo-mesa-1");
    // 3 x 49,00 + 16,00 = 163,00; serviço 16,30; total 179,30
    expect(situacao.conta).toMatchObject({ subtotal_centavos: 16300, taxa_servico_centavos: 1630, total_centavos: 17930 });
    expect(situacao.conta!.itens.find((i) => i.nome === "Tropeiro")!.quantidade).toBe(3);

    await chamar(db, "demo-mesa-1", "conta");
    const caixa = await painelCaixa(db, restauranteId);
    expect(caixa.sessoes[0]).toMatchObject({ mesa: 1, pediu_conta: true });

    await expect(executarAcao(db, restauranteId, { acao: "fechar_conta", sessaoId: r.sessaoId })).rejects.toThrow(/forma/);
    const fechado = await executarAcao(db, restauranteId, { acao: "fechar_conta", sessaoId: r.sessaoId, formaPagamento: "pix" });
    expect(fechado).toMatchObject({ total_centavos: 17930 });
    expect((await situacaoDaMesa(db, "demo-mesa-1")).sessao).toBeNull();
    expect((await painelGarcom(db, restauranteId)).chamados).toHaveLength(0);
  });

  it("não fecha a conta se a mesa pediu algo depois que o caixa viu o total", async () => {
    const r = await pedir("demo-mesa-3", [["Batata frita", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const visto = (await painelCaixa(db, restauranteId)).sessoes[0].conta.total_centavos;
    await pedir("demo-mesa-3", [["Cerveja 600 ml", 1]]);
    await expect(
      executarAcao(db, restauranteId, { acao: "fechar_conta", sessaoId: r.sessaoId, formaPagamento: "pix", totalEsperadoCentavos: visto }),
    ).rejects.toMatchObject({ status: 409 });
    const novo = (await painelCaixa(db, restauranteId)).sessoes[0].conta.total_centavos;
    const ok = await executarAcao(db, restauranteId, { acao: "fechar_conta", sessaoId: r.sessaoId, formaPagamento: "pix", totalEsperadoCentavos: novo });
    expect(ok).toMatchObject({ total_centavos: novo });
  });

  it("pedidos recusados não entram na conta", async () => {
    const r = await pedir("demo-mesa-2", [["Batata frita", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const r2 = await pedir("demo-mesa-2", [["Filé à parmegiana", 1]]);
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r2.pedidoId, status: "recusado" });
    const situacao = await situacaoDaMesa(db, "demo-mesa-2");
    expect(situacao.conta!.subtotal_centavos).toBe(3200);
  });
});

describe("isolamento entre restaurantes", () => {
  it("um restaurante não aprova, avança nem fecha mesa de outro", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 1]]);
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    await expect(executarAcao(db, outro.id, { acao: "aprovar_mesa", sessaoId: r.sessaoId })).rejects.toMatchObject({ status: 404 });
    await expect(
      executarAcao(db, outro.id, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "pronto" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(executarAcao(db, outro.id, { acao: "alternar_prato", pratoId: pratos["Tropeiro"] })).rejects.toMatchObject({ status: 404 });
    expect((await painelGarcom(db, outro.id)).aprovacoes).toHaveLength(0);
  });
});

describe("dono", () => {
  it("cria prato e mesa nova com código aleatório", async () => {
    const [cat] = await db.query<{ id: number }>("SELECT id FROM categorias WHERE restaurante_id = $1 LIMIT 1", [restauranteId]);
    const p = await executarAcao(db, restauranteId, { acao: "criar_prato", categoriaId: cat.id, nome: "Torresmo", precoCentavos: 2500, serve: 2, diametroCm: 20 });
    expect(p).toMatchObject({ ok: true });
    const m = await executarAcao(db, restauranteId, { acao: "criar_mesa", numero: 7 });
    expect((m as { token: string }).token).toMatch(/^[A-Za-z0-9_-]{12}$/);
    await expect(executarAcao(db, restauranteId, { acao: "criar_mesa", numero: 7 })).rejects.toMatchObject({ status: 409 });
  });

  it("edita prato: nome, preço, categoria, serve e diâmetro", async () => {
    const [bebidas] = await db.query<{ id: number }>("SELECT id FROM categorias WHERE nome = 'Bebidas'");
    await executarAcao(db, restauranteId, {
      acao: "editar_prato",
      pratoId: pratos["Tropeiro"],
      categoriaId: bebidas.id,
      nome: "Tropeiro da casa",
      descricao: "Novo",
      precoCentavos: 5200,
      serve: 2,
      diametroCm: 30,
    });
    const todos = (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos);
    const p = todos.find((t) => t.id === pratos["Tropeiro"])!;
    expect(p).toMatchObject({ nome: "Tropeiro da casa", preco_centavos: 5200, serve: 2, diametro_cm: 30, categoria_id: bebidas.id });
  });

  it("pedido antigo guarda o nome e o preço da hora do pedido", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const [cat] = await db.query<{ id: number }>("SELECT categoria_id AS id FROM pratos WHERE id = $1", [pratos["Tropeiro"]]);
    await executarAcao(db, restauranteId, {
      acao: "editar_prato", pratoId: pratos["Tropeiro"], categoriaId: cat.id, nome: "Tropeiro novo", precoCentavos: 9900,
    });
    const situacao = await situacaoDaMesa(db, "demo-mesa-1");
    expect(situacao.conta!.itens).toEqual([expect.objectContaining({ nome: "Tropeiro", preco_centavos: 4900 })]);
  });

  it("valida a edição e não edita prato de outro restaurante", async () => {
    const [cat] = await db.query<{ id: number }>("SELECT id FROM categorias WHERE restaurante_id = $1 LIMIT 1", [restauranteId]);
    const base = { acao: "editar_prato", pratoId: pratos["Tropeiro"], categoriaId: cat.id, nome: "X", precoCentavos: 100 };
    await expect(executarAcao(db, restauranteId, { ...base, nome: "  " })).rejects.toThrow(/nome/);
    await expect(executarAcao(db, restauranteId, { ...base, precoCentavos: -1 })).rejects.toThrow(/Preço/);
    await expect(executarAcao(db, restauranteId, { ...base, diametroCm: 500 })).rejects.toThrow(/Diâmetro/);
    await expect(executarAcao(db, restauranteId, { ...base, precoCentavos: 1_000_001 })).rejects.toThrow(/Preço/);
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    await expect(executarAcao(db, outro.id, base)).rejects.toMatchObject({ status: 404 });
  });

  it("cria e renomeia categoria sem repetir nome", async () => {
    const r = (await executarAcao(db, restauranteId, { acao: "criar_categoria", nome: "Sobremesas" })) as { categoriaId: number };
    await expect(executarAcao(db, restauranteId, { acao: "criar_categoria", nome: "sobremesas" })).rejects.toMatchObject({ status: 409 });
    await executarAcao(db, restauranteId, { acao: "renomear_categoria", categoriaId: r.categoriaId, nome: "Doces" });
    await expect(
      executarAcao(db, restauranteId, { acao: "renomear_categoria", categoriaId: r.categoriaId, nome: "Bebidas" }),
    ).rejects.toMatchObject({ status: 409 });
    const todas = await buscarCardapio(db, restauranteId, false);
    expect(todas.at(-1)!.nome).toBe("Doces");
    // Categoria vazia não aparece para o cliente.
    expect((await buscarCardapio(db, restauranteId)).some((c) => c.nome === "Doces")).toBe(false);
  });

  it("reordena categorias e pratos, sem sair do lugar nas pontas", async () => {
    const nomes = async () => (await buscarCardapio(db, restauranteId, false)).map((c) => c.nome);
    const id = async (nome: string) => (await buscarCardapio(db, restauranteId, false)).find((c) => c.nome === nome)!.id;
    expect(await nomes()).toEqual(["Petiscos", "Pratos", "Bebidas"]);
    await executarAcao(db, restauranteId, { acao: "mover_categoria", categoriaId: await id("Bebidas"), direcao: "subir" });
    expect(await nomes()).toEqual(["Petiscos", "Bebidas", "Pratos"]);
    await executarAcao(db, restauranteId, { acao: "mover_categoria", categoriaId: await id("Petiscos"), direcao: "subir" });
    expect(await nomes()).toEqual(["Petiscos", "Bebidas", "Pratos"]);

    const pratosDe = async (cat: string) =>
      (await buscarCardapio(db, restauranteId, false)).find((c) => c.nome === cat)!.pratos.map((p) => p.nome);
    await executarAcao(db, restauranteId, { acao: "mover_prato", pratoId: pratos["Batata frita"], direcao: "descer" });
    expect(await pratosDe("Petiscos")).toEqual(["Pastel de angu", "Batata frita", "Bolinho de feijoada"]);
    await executarAcao(db, restauranteId, { acao: "mover_prato", pratoId: pratos["Bolinho de feijoada"], direcao: "descer" });
    expect(await pratosDe("Petiscos")).toEqual(["Pastel de angu", "Batata frita", "Bolinho de feijoada"]);
  });

  it("não reordena coisa de outro restaurante e recusa direção inválida", async () => {
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    await expect(
      executarAcao(db, outro.id, { acao: "mover_prato", pratoId: pratos["Tropeiro"], direcao: "subir" }),
    ).rejects.toMatchObject({ status: 404 });
    const [cat] = await db.query<{ id: number }>("SELECT id FROM categorias WHERE restaurante_id = $1 LIMIT 1", [restauranteId]);
    await expect(
      executarAcao(db, outro.id, { acao: "mover_categoria", categoriaId: cat.id, direcao: "subir" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      executarAcao(db, restauranteId, { acao: "mover_prato", pratoId: pratos["Tropeiro"], direcao: "lado" }),
    ).rejects.toThrow(/Direção/);
  });

  it("arquivar prato tira do cardápio e dos pedidos, e restaurar traz de volta", async () => {
    const r = await pedir("demo-mesa-1", [["Tropeiro", 1]]);
    await executarAcao(db, restauranteId, { acao: "arquivar_prato", pratoId: pratos["Tropeiro"] });
    const visiveis = (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).map((p) => p.nome);
    expect(visiveis).not.toContain("Tropeiro");
    await expect(pedir("demo-mesa-2", [["Tropeiro", 1]])).rejects.toThrow(/não existe/);
    // O pedido antigo continua na conta com o nome da época.
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    expect((await situacaoDaMesa(db, "demo-mesa-1")).conta!.itens[0].nome).toBe("Tropeiro");
    // O dono ainda vê o prato arquivado.
    const doDono = (await buscarCardapio(db, restauranteId, false)).flatMap((c) => c.pratos).find((p) => p.nome === "Tropeiro")!;
    expect(doDono.arquivado).toBe(true);
    await executarAcao(db, restauranteId, { acao: "restaurar_prato", pratoId: pratos["Tropeiro"] });
    expect((await pedir("demo-mesa-3", [["Tropeiro", 1]])).status).toBe("aguardando_aprovacao");
  });

  it("apaga só categoria sem pratos ativos e leva junto os arquivados", async () => {
    const cats = await buscarCardapio(db, restauranteId, false);
    const bebidas = cats.find((c) => c.nome === "Bebidas")!;
    await expect(executarAcao(db, restauranteId, { acao: "apagar_categoria", categoriaId: bebidas.id })).rejects.toMatchObject({ status: 409 });
    for (const p of bebidas.pratos) await executarAcao(db, restauranteId, { acao: "arquivar_prato", pratoId: p.id });
    await executarAcao(db, restauranteId, { acao: "apagar_categoria", categoriaId: bebidas.id });
    const depois = await buscarCardapio(db, restauranteId, false);
    expect(depois.map((c) => c.nome)).toEqual(["Petiscos", "Pratos"]);
    const [restantes] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pratos WHERE categoria_id = $1", [bebidas.id]);
    expect(restantes.n).toBe(0);
  });

  it("não arquiva nem apaga coisa de outro restaurante", async () => {
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    await expect(executarAcao(db, outro.id, { acao: "arquivar_prato", pratoId: pratos["Tropeiro"] })).rejects.toMatchObject({ status: 404 });
    const [cat] = await db.query<{ id: number }>("SELECT id FROM categorias WHERE restaurante_id = $1 LIMIT 1", [restauranteId]);
    await expect(executarAcao(db, outro.id, { acao: "apagar_categoria", categoriaId: cat.id })).rejects.toMatchObject({ status: 404 });
  });

  it("aplicar o esquema de novo não apaga nada (banco que já existia)", async () => {
    const { SCHEMA_SQL } = await import("@/lib/schema");
    await db.exec(SCHEMA_SQL);
    await db.exec(SCHEMA_SQL);
    expect(await buscarCardapio(db, restauranteId)).toHaveLength(3);
    const [tipo] = await db.query<{ data_type: string }>(
      "SELECT data_type FROM information_schema.columns WHERE table_name = 'sessoes_mesa' AND column_name = 'total_pago_centavos'",
    );
    expect(tipo.data_type).toBe("bigint");
  });

  it("recusa ação desconhecida", async () => {
    await expect(executarAcao(db, restauranteId, { acao: "apagar_tudo" })).rejects.toThrow(/desconhecida/);
  });
});

describe("demonstração em produção", () => {
  it("só semeia fora de produção, salvo pedido explícito", () => {
    expect(deveSemearDemo({ NODE_ENV: "development" })).toBe(true);
    expect(deveSemearDemo({ NODE_ENV: "production" })).toBe(false);
    expect(deveSemearDemo({ NODE_ENV: "production", SEMEAR_DEMO: "sim" })).toBe(true);
    expect(deveSemearDemo({ NODE_ENV: "development", SEMEAR_DEMO: "nao" })).toBe(false);
  });
});

describe("vendas do dia", () => {
  async function abrirEFechar(token: string, itens: [string, number][], forma: string) {
    const r = await pedir(token, itens);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "pronto" });
    await executarAcao(db, restauranteId, { acao: "fechar_conta", sessaoId: r.sessaoId, formaPagamento: forma });
    return r;
  }

  it("soma o dia por forma de pagamento, com ticket médio e pratos mais pedidos", async () => {
    await abrirEFechar("demo-mesa-1", [["Tropeiro", 2]], "pix"); // 98,00 + 9,80 = 107,80
    await abrirEFechar("demo-mesa-2", [["Tropeiro", 1], ["Cerveja 600 ml", 3]], "cartao"); // 97,00 + 9,70 = 106,70
    const r = await pedir("demo-mesa-3", [["Batata frita", 1]]);
    await executarAcao(db, restauranteId, { acao: "recusar_mesa", sessaoId: r.sessaoId });

    const v = await vendasDoDia(db, restauranteId, hoje());
    expect(v.total_centavos).toBe(21450);
    expect(v.mesas_fechadas).toBe(2);
    expect(v.ticket_medio_centavos).toBe(10725);
    expect(v.por_forma).toEqual([
      { forma: "pix", mesas: 1, total_centavos: 10780 },
      { forma: "cartao", mesas: 1, total_centavos: 10670 },
    ]);
    // Empate de quantidade sai em ordem alfabética.
    expect(v.pratos.map((p) => [p.nome, p.quantidade])).toEqual([["Cerveja 600 ml", 3], ["Tropeiro", 3]]);
    expect(v.pratos.map((p) => p.nome)).not.toContain("Batata frita"); // mesa recusada não conta
    expect(v.preparo_medio_minutos).toBe(0);
    expect(v.pedidos_com_preparo).toBe(2);
  });

  it("outro dia vem vazio, e outro restaurante não vê as vendas", async () => {
    await abrirEFechar("demo-mesa-1", [["Tropeiro", 1]], "dinheiro");
    const ontem = await vendasDoDia(db, restauranteId, "2020-01-01");
    expect(ontem).toMatchObject({ total_centavos: 0, mesas_fechadas: 0, ticket_medio_centavos: 0, preparo_medio_minutos: null });
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    expect((await vendasDoDia(db, outro.id, hoje())).total_centavos).toBe(0);
  });

  it("data inválida usa o dia de hoje", async () => {
    expect((await vendasDoDia(db, restauranteId, "ontem")).data).toBe(hoje());
    expect(hojeNoFuso(new Date("2026-12-31T02:00:00Z"))).toBe("2026-12-30"); // 23h em São Paulo
  });

  it("tempo de preparo conta da aprovação da mesa, não da hora do pedido", async () => {
    const r = await pedir("demo-mesa-5", [["Tropeiro", 1]]);
    // O cliente pediu há 30 minutos, mas o garçom só aprovou agora.
    await db.query("UPDATE pedidos SET criado_em = now() - interval '30 minutes' WHERE sessao_id = $1", [r.sessaoId]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const [p] = await db.query<{ recebido_em: string | null }>("SELECT recebido_em FROM pedidos WHERE id = $1", [r.pedidoId]);
    expect(p.recebido_em).not.toBeNull();
    await db.query("UPDATE pedidos SET recebido_em = now() - interval '12 minutes' WHERE id = $1", [r.pedidoId]);
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: r.pedidoId, status: "pronto" });
    await db.query("UPDATE pedidos SET criado_em = now() WHERE id = $1", [r.pedidoId]); // mantém no dia de hoje
    const v = await vendasDoDia(db, restauranteId, hoje());
    expect(v.preparo_medio_minutos).toBe(12);
    expect(v.preparo_por_fila).toEqual([{ destino: "cozinha", minutos: 12, pedidos: 1 }]);
    // Pedido de mesa já aprovada entra na fila na hora.
    const depois = await pedir("demo-mesa-5", [["Suco de laranja", 1]]);
    const [q] = await db.query<{ ok: boolean }>("SELECT recebido_em IS NOT NULL AS ok FROM pedidos WHERE id = $1", [depois.pedidoId]);
    expect(q.ok).toBe(true);
  });

  it("tempo de preparo separado por fila mostra se o gargalo é a cozinha ou o bar", async () => {
    const r = await pedir("demo-mesa-6", [["Tropeiro", 1], ["Cerveja 600 ml", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const [cozinha, bar] = r.pedidoIds;
    await db.query("UPDATE pedidos SET recebido_em = now() - interval '25 minutes' WHERE id = $1", [cozinha]);
    await db.query("UPDATE pedidos SET recebido_em = now() - interval '4 minutes' WHERE id = $1", [bar]);
    for (const id of r.pedidoIds) await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: id, status: "pronto" });
    const v = await vendasDoDia(db, restauranteId, hoje());
    expect(v.preparo_por_fila).toEqual([
      { destino: "cozinha", minutos: 25, pedidos: 1 },
      { destino: "bar", minutos: 4, pedidos: 1 },
    ]);
    expect(vendasEmCsv(v)).toContain('"Preparo na cozinha (min)";"25"');
  });

  it("tempo de preparo por prato mostra o prato mais lento primeiro, contando cada pedido uma vez", async () => {
    const lento = await pedir("demo-mesa-6", [["Tropeiro", 1], ["Frango com quiabo", 1]]);
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: lento.sessaoId });
    await db.query("UPDATE pedidos SET recebido_em = now() - interval '30 minutes' WHERE id = $1", [lento.pedidoId]);
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: lento.pedidoId, status: "pronto" });
    const rapido = await pedir("demo-mesa-6", [["Tropeiro", 2]]);
    await db.query("UPDATE pedidos SET recebido_em = now() - interval '10 minutes' WHERE id = $1", [rapido.pedidoId]);
    await executarAcao(db, restauranteId, { acao: "avancar_pedido", pedidoId: rapido.pedidoId, status: "pronto" });
    const v = await vendasDoDia(db, restauranteId, hoje());
    expect(v.preparo_por_prato).toEqual([
      { nome: "Frango com quiabo", minutos: 30, pedidos: 1 },
      { nome: "Tropeiro", minutos: 20, pedidos: 2 },
    ]);
    expect(vendasEmCsv(v)).toContain('"Preparo de Frango com quiabo (min)";"30"');
  });

  it("o dia de trabalho vira às 5h: a madrugada conta no dia anterior", async () => {
    // 1h de sábado em São Paulo (4h UTC) ainda é sexta; 6h de sábado já é sábado.
    expect(diaOperacional(new Date("2027-01-02T04:00:00Z"), 5)).toBe("2027-01-01");
    expect(diaOperacional(new Date("2027-01-02T09:00:00Z"), 5)).toBe("2027-01-02");
    expect(diaOperacional(new Date("2027-01-02T04:00:00Z"), 0)).toBe("2027-01-02");

    const r = await abrirEFechar("demo-mesa-1", [["Tropeiro", 1]], "pix");
    // Leva a mesa para 1h da madrugada de 02/01 (horário de São Paulo).
    await db.query("UPDATE sessoes_mesa SET fechada_em = '2027-01-02 04:00:00+00' WHERE id = $1", [r.sessaoId]);
    await db.query("UPDATE pedidos SET criado_em = '2027-01-02 03:30:00+00', pronto_em = NULL WHERE sessao_id = $1", [r.sessaoId]);
    expect((await vendasDoDia(db, restauranteId, "2027-01-01")).mesas_fechadas).toBe(1);
    expect((await vendasDoDia(db, restauranteId, "2027-01-02")).mesas_fechadas).toBe(0);
    // Com a virada à meia-noite, a mesma mesa vai para o dia 02.
    await executarAcao(db, restauranteId, { acao: "definir_virada", hora: 0 });
    const dia2 = await vendasDoDia(db, restauranteId, "2027-01-02");
    expect(dia2.mesas_fechadas).toBe(1);
    expect(dia2.hora_virada).toBe(0);
    expect(dia2.pratos.map((p) => p.nome)).toEqual(["Tropeiro"]);
    await expect(executarAcao(db, restauranteId, { acao: "definir_virada", hora: 13 })).rejects.toThrow(/0 a 12/);
  });

  it("planilha do dia sai em CSV para o Excel em português, sem fórmula escondida", async () => {
    await abrirEFechar("demo-mesa-1", [["Tropeiro", 2]], "pix");
    await db.query("UPDATE itens_pedido SET nome = '=HYPERLINK(\"x\")'");
    const csv = vendasEmCsv(await vendasDoDia(db, restauranteId, hoje()));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Total recebido (R$)";"107,80"');
    expect(csv).toContain('"Pix";"1";"107,80"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")";"2";"98,00"`);
  });

  it("pedido pronto de mesa já fechada sai das telas da cozinha e do garçom", async () => {
    await abrirEFechar("demo-mesa-4", [["Tropeiro", 1]], "pix");
    expect((await painelGarcom(db, restauranteId)).prontos).toHaveLength(0);
    expect((await painelCozinha(db, restauranteId)).pedidos).toHaveLength(0);
  });
});
