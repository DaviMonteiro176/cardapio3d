import { beforeEach, describe, expect, it } from "vitest";
import { criarBancoEmMemoria, type Db } from "@/lib/db";
import { semearDemo, SLUG_DEMO } from "@/lib/seed";
import { buscarCardapio, type Prato } from "@/lib/cardapio";
import { calcularConta, criarPedido, situacaoDaMesa } from "@/lib/pedidos";
import { buscarRestaurantePorSlug, executarAcao, painelCozinha } from "@/lib/equipe";

let db: Db;
let restauranteId: number;
let pratos: Record<string, Prato>;

beforeEach(async () => {
  db = await criarBancoEmMemoria();
  await semearDemo(db);
  restauranteId = (await buscarRestaurantePorSlug(db, SLUG_DEMO)).id;
  const cardapio = await buscarCardapio(db, restauranteId);
  pratos = Object.fromEntries(cardapio.flatMap((c) => c.pratos).map((p) => [p.nome, p]));
});

function adicional(prato: string, nome: string) {
  return pratos[prato].adicionais.find((a) => a.nome === nome)!.id;
}

describe("adicionais por prato", () => {
  it("a demonstração traz adicionais na batata e no filé", () => {
    expect(pratos["Batata frita"].adicionais.map((a) => a.nome)).toEqual(["Cheddar e bacon", "Maionese da casa"]);
    expect(pratos["Filé à parmegiana"].adicionais).toHaveLength(1);
    expect(pratos["Tropeiro"].adicionais).toEqual([]);
  });

  it("o preço do item soma os adicionais e a conta separa batata com e sem extra", async () => {
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    const maionese = adicional("Batata frita", "Maionese da casa");
    const r = await criarPedido(db, "demo-mesa-1", {
      nomeCliente: "Ana",
      itens: [
        { pratoId: pratos["Batata frita"].id, quantidade: 2, adicionais: [maionese, bacon, bacon] },
        { pratoId: pratos["Batata frita"].id, quantidade: 1 },
      ],
    });
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: r.sessaoId });
    const conta = await calcularConta(db, r.sessaoId, false);
    expect(conta.itens).toEqual([
      { nome: "Batata frita", quantidade: 1, preco_centavos: 3200, total_centavos: 3200 },
      { nome: "Batata frita (+ Cheddar e bacon, Maionese da casa)", quantidade: 2, preco_centavos: 4400, total_centavos: 8800 },
    ]);
    const cozinha = await painelCozinha(db, restauranteId);
    expect(cozinha.pedidos[0].itens[0].adicionais).toBe("Cheddar e bacon, Maionese da casa");
    const situacao = await situacaoDaMesa(db, "demo-mesa-1");
    expect(situacao.pedidos[0].itens.map((i) => i.adicionais)).toEqual(["Cheddar e bacon, Maionese da casa", ""]);
  });

  it("recusa adicional de outro prato, inexistente ou pausado", async () => {
    const ovo = adicional("Filé à parmegiana", "Ovo frito");
    const batata = pratos["Batata frita"].id;
    await expect(
      criarPedido(db, "demo-mesa-2", { itens: [{ pratoId: batata, quantidade: 1, adicionais: [ovo] }] }),
    ).rejects.toThrow(/não existe mais/);
    await expect(
      criarPedido(db, "demo-mesa-2", { itens: [{ pratoId: batata, quantidade: 1, adicionais: [99999] }] }),
    ).rejects.toThrow(/não existe mais/);
    await expect(
      criarPedido(db, "demo-mesa-2", { itens: [{ pratoId: batata, quantidade: 1, adicionais: ["x"] }] }),
    ).rejects.toThrow(/inválidos/);
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    await executarAcao(db, restauranteId, { acao: "alternar_adicional", adicionalId: bacon });
    await expect(
      criarPedido(db, "demo-mesa-2", { itens: [{ pratoId: batata, quantidade: 1, adicionais: [bacon] }] }),
    ).rejects.toThrow(/acabou/);
    // Adicional pausado some do cardápio do cliente, mas continua no painel do dono.
    const cliente = (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).find((p) => p.id === batata)!;
    expect(cliente.adicionais.map((a) => a.nome)).toEqual(["Maionese da casa"]);
    const dono = (await buscarCardapio(db, restauranteId, false)).flatMap((c) => c.pratos).find((p) => p.id === batata)!;
    expect(dono.adicionais).toHaveLength(2);
  });

  it("dono cria e apaga adicional; pedido antigo guarda o nome e o preço", async () => {
    const tropeiro = pratos["Tropeiro"].id;
    const criado = (await executarAcao(db, restauranteId, {
      acao: "criar_adicional",
      pratoId: tropeiro,
      nome: "  Torresmo extra  ",
      precoCentavos: 700,
    })) as { adicionalId: number };
    const r = await criarPedido(db, "demo-mesa-3", {
      itens: [{ pratoId: tropeiro, quantidade: 1, adicionais: [criado.adicionalId] }],
    });
    await executarAcao(db, restauranteId, { acao: "apagar_adicional", adicionalId: criado.adicionalId });
    const conta = await calcularConta(db, r.sessaoId, false);
    expect(conta.itens[0].nome).toBe("Tropeiro (+ Torresmo extra)");
    expect(conta.subtotal_centavos).toBe(pratos["Tropeiro"].preco_centavos + 700);
  });

  it("dono não mexe em adicional de outro restaurante e preço tem limite", async () => {
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    await expect(executarAcao(db, outro.id, { acao: "apagar_adicional", adicionalId: bacon })).rejects.toMatchObject({ status: 404 });
    await expect(executarAcao(db, outro.id, { acao: "alternar_adicional", adicionalId: bacon })).rejects.toMatchObject({ status: 404 });
    await expect(
      executarAcao(db, outro.id, { acao: "criar_adicional", pratoId: pratos["Tropeiro"].id, nome: "X", precoCentavos: 100 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      executarAcao(db, restauranteId, { acao: "criar_adicional", pratoId: pratos["Tropeiro"].id, nome: "X", precoCentavos: 100_001 }),
    ).rejects.toThrow(/inválido/);
    await expect(
      executarAcao(db, restauranteId, { acao: "criar_adicional", pratoId: pratos["Tropeiro"].id, nome: " ", precoCentavos: 100 }),
    ).rejects.toThrow(/nome/);
  });

  it("o mesmo prato com adicionais diferentes não conta como pedido repetido", async () => {
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    const batata = pratos["Batata frita"].id;
    await criarPedido(db, "demo-mesa-4", { itens: [{ pratoId: batata, quantidade: 1 }] });
    await criarPedido(db, "demo-mesa-4", { itens: [{ pratoId: batata, quantidade: 1, adicionais: [bacon] }] });
    await expect(
      criarPedido(db, "demo-mesa-4", { itens: [{ pratoId: batata, quantidade: 1, adicionais: [bacon] }] }),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe("carrinho guardado na aba", async () => {
  const { restaurarCarrinho, precoUnitario } = await import("@/components/carrinho");

  it("volta com os pratos e adicionais que ainda existem", async () => {
    const cardapio = await buscarCardapio(db, restauranteId);
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    const salvo = [
      { pratoId: pratos["Batata frita"].id, quantidade: 2, observacao: "bem passada", adicionais: [bacon, 99999] },
      { pratoId: 99999, quantidade: 1 },
      { pratoId: pratos["Tropeiro"].id, quantidade: 0 },
      { pratoId: pratos["Suco de laranja"].id, quantidade: 50 },
    ];
    const { carrinho, removidos } = restaurarCarrinho(salvo, cardapio);
    expect(removidos).toEqual(["um adicional de Batata frita"]);
    expect([...carrinho.keys()]).toEqual([pratos["Batata frita"].id, pratos["Suco de laranja"].id]);
    const batata = carrinho.get(pratos["Batata frita"].id)!;
    expect(batata).toMatchObject({ quantidade: 2, observacao: "bem passada", adicionais: [bacon] });
    expect(precoUnitario(batata)).toBe(3200 + 900);
    expect(carrinho.get(pratos["Suco de laranja"].id)!.quantidade).toBe(20);
  });

  it("prato que acabou sai do carrinho guardado, e lixo não quebra", async () => {
    await executarAcao(db, restauranteId, { acao: "alternar_prato", pratoId: pratos["Tropeiro"].id });
    const cardapio = await buscarCardapio(db, restauranteId);
    const r = restaurarCarrinho([{ pratoId: pratos["Tropeiro"].id, nome: "Tropeiro", quantidade: 1 }], cardapio);
    expect(r.carrinho.size).toBe(0);
    // O cliente fica sabendo o que saiu.
    expect(r.removidos).toEqual(["Tropeiro"]);
    expect(restaurarCarrinho("lixo", cardapio).carrinho.size).toBe(0);
    expect(restaurarCarrinho([null, 3, { pratoId: "x" }], cardapio)).toEqual({ carrinho: new Map(), removidos: [] });
  });

  it("ao abrir o carrinho, confere com o cardápio de agora: tira o que acabou e usa o preço novo", async () => {
    const { paraSalvar } = await import("@/components/carrinho");
    const antes = await buscarCardapio(db, restauranteId);
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    const { carrinho } = restaurarCarrinho(
      [
        { pratoId: pratos["Batata frita"].id, quantidade: 1, observacao: "", adicionais: [bacon] },
        { pratoId: pratos["Suco de laranja"].id, quantidade: 2, observacao: "sem gelo", adicionais: [] },
      ],
      antes,
    );
    // Enquanto o cliente escolhia: a cozinha pausou o bacon e o dono mudou o preço do suco.
    await executarAcao(db, restauranteId, { acao: "alternar_adicional", adicionalId: bacon });
    await db.query("UPDATE pratos SET preco_centavos = 1000 WHERE id = $1", [pratos["Suco de laranja"].id]);
    const agora = await buscarCardapio(db, restauranteId);
    const r = restaurarCarrinho(paraSalvar(carrinho), agora);
    expect(r.removidos).toEqual(["um adicional de Batata frita"]);
    expect(r.carrinho.get(pratos["Batata frita"].id)!.adicionais).toEqual([]);
    const suco = r.carrinho.get(pratos["Suco de laranja"].id)!;
    expect(suco).toMatchObject({ quantidade: 2, observacao: "sem gelo" });
    expect(precoUnitario(suco)).toBe(1000);
  });
});

describe("garçom repete a última rodada", async () => {
  const { rodadaParaCarrinho, restaurarCarrinho } = await import("@/components/carrinho");
  const { ultimaRodada } = await import("@/lib/pedidos");

  it("traz só o último envio, com adicionais pelo nome e o mesmo prato somado", async () => {
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    const batata = pratos["Batata frita"].id;
    const suco = pratos["Suco de laranja"].id;
    const primeiro = await criarPedido(db, "demo-mesa-3", { itens: [{ pratoId: pratos["Tropeiro"].id, quantidade: 1 }] });
    await executarAcao(db, restauranteId, { acao: "aprovar_mesa", sessaoId: primeiro.sessaoId });
    await db.query("UPDATE pedidos SET criado_em = now() - interval '20 minutes' WHERE sessao_id = $1", [primeiro.sessaoId]);
    // Rodada com prato da cozinha e bebida do bar: vira dois pedidos com a mesma hora.
    await criarPedido(db, "demo-mesa-3", {
      itens: [
        { pratoId: batata, quantidade: 1, adicionais: [bacon], observacao: "bem passada" },
        { pratoId: suco, quantidade: 2 },
      ],
    });
    const linhas = await ultimaRodada(db, primeiro.sessaoId);
    expect(linhas.map((l) => l.nome).sort()).toEqual(["Batata frita", "Suco de laranja"]);
    const cardapio = await buscarCardapio(db, restauranteId);
    const salvo = rodadaParaCarrinho(linhas, cardapio);
    expect(salvo.find((i) => i.pratoId === batata)).toMatchObject({ quantidade: 1, observacao: "bem passada", adicionais: [bacon] });
    // Se o suco acabou desde então, ele fica de fora ao montar o carrinho.
    await executarAcao(db, restauranteId, { acao: "alternar_prato", pratoId: suco });
    const r = restaurarCarrinho(salvo, await buscarCardapio(db, restauranteId));
    expect([...r.carrinho.keys()]).toEqual([batata]);
    expect(r.removidos).toEqual(["Suco de laranja"]);
    await executarAcao(db, restauranteId, { acao: "alternar_prato", pratoId: suco });
    expect(
      rodadaParaCarrinho(
        [
          { prato_id: suco, nome: "Suco de laranja", quantidade: 1, observacao: "", adicionais: "" },
          { prato_id: suco, nome: "Suco de laranja", quantidade: 2, observacao: "", adicionais: "" },
          { prato_id: null, nome: "Prato apagado", quantidade: 1, observacao: "", adicionais: "" },
        ],
        cardapio,
      ),
    ).toEqual([{ pratoId: suco, nome: "Suco de laranja", quantidade: 3, observacao: "", adicionais: [] }]);
  });
});

describe("busca no cardápio do cliente", async () => {
  const { filtrarCardapio } = await import("@/components/carrinho");

  it("acha sem acento, por descrição e por categoria, e some com categoria vazia", async () => {
    const cardapio = await buscarCardapio(db, restauranteId);
    const nomes = (termo: string) => filtrarCardapio(cardapio, termo).flatMap((c) => c.pratos.map((p) => p.nome));
    expect(nomes("file")).toEqual(["Filé à parmegiana"]);
    expect(nomes("FEIJOADA")).toEqual(["Bolinho de feijoada"]);
    expect(nomes("bebidas")).toEqual(expect.arrayContaining(["Cerveja 600 ml", "Suco de laranja"]));
    expect(nomes("batata alecrim")).toEqual(["Batata frita"]);
    expect(nomes("pizza")).toEqual([]);
    expect(filtrarCardapio(cardapio, "   ")).toBe(cardapio);
    expect(filtrarCardapio(cardapio, "cerveja").map((c) => c.nome)).toEqual(["Bebidas"]);
  });

  it("acha pelo adicional e por sinônimos simples", async () => {
    const cardapio = await buscarCardapio(db, restauranteId);
    const nomes = (termo: string) => filtrarCardapio(cardapio, termo).flatMap((c) => c.pratos.map((p) => p.nome));
    expect(nomes("bacon")).toEqual(["Batata frita"]);
    expect(nomes("ovo parmegiana")).toEqual(["Filé à parmegiana"]);
    expect(nomes("refri")).toEqual(["Refrigerante lata"]);
    expect(nomes("cerva")).toEqual(["Cerveja 600 ml"]);
    expect(nomes("bife")).toEqual(["Filé à parmegiana"]);
    // Sinônimo não abre a porta para tudo: as outras palavras continuam valendo.
    expect(nomes("refri laranja")).toEqual([]);
  });
});

describe("editar adicional", () => {
  it("muda nome e preço para os próximos pedidos, sem mexer nos antigos", async () => {
    const bacon = adicional("Batata frita", "Cheddar e bacon");
    const batata = pratos["Batata frita"].id;
    const antes = await criarPedido(db, "demo-mesa-5", { itens: [{ pratoId: batata, quantidade: 1, adicionais: [bacon] }] });
    await executarAcao(db, restauranteId, { acao: "editar_adicional", adicionalId: bacon, nome: "Bacon crocante", precoCentavos: 1200 });
    const cardapio = await buscarCardapio(db, restauranteId);
    const novo = cardapio.flatMap((c) => c.pratos).find((p) => p.id === batata)!.adicionais.find((x) => x.id === bacon)!;
    expect(novo).toMatchObject({ nome: "Bacon crocante", preco_centavos: 1200 });
    const conta = await calcularConta(db, antes.sessaoId, false);
    expect(conta.itens[0].nome).toBe("Batata frita (+ Cheddar e bacon)");
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro3', 'Outro', 'x:y') RETURNING id",
    );
    await expect(
      executarAcao(db, outro.id, { acao: "editar_adicional", adicionalId: bacon, nome: "X", precoCentavos: 1 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      executarAcao(db, restauranteId, { acao: "editar_adicional", adicionalId: bacon, nome: "", precoCentavos: 1 }),
    ).rejects.toThrow(/nome/);
  });
});

describe("ordem dos adicionais", () => {
  it("o dono sobe e desce um adicional, só no próprio restaurante", async () => {
    const batata = pratos["Batata frita"].id;
    const maionese = adicional("Batata frita", "Maionese da casa");
    await executarAcao(db, restauranteId, { acao: "mover_adicional", adicionalId: maionese, direcao: "subir" });
    const nomes = async () =>
      (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).find((p) => p.id === batata)!.adicionais.map((a) => a.nome);
    expect(await nomes()).toEqual(["Maionese da casa", "Cheddar e bacon"]);
    // Já é o primeiro: subir de novo não muda nada.
    await executarAcao(db, restauranteId, { acao: "mover_adicional", adicionalId: maionese, direcao: "subir" });
    expect(await nomes()).toEqual(["Maionese da casa", "Cheddar e bacon"]);
    await executarAcao(db, restauranteId, { acao: "mover_adicional", adicionalId: maionese, direcao: "descer" });
    expect(await nomes()).toEqual(["Cheddar e bacon", "Maionese da casa"]);
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro4', 'Outro', 'x:y') RETURNING id",
    );
    await expect(
      executarAcao(db, outro.id, { acao: "mover_adicional", adicionalId: maionese, direcao: "subir" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      executarAcao(db, restauranteId, { acao: "mover_adicional", adicionalId: maionese, direcao: "lado" }),
    ).rejects.toThrow(/Direção/);
  });
});

describe("copiar adicionais", () => {
  it("copia para outro prato, pula os repetidos e respeita o limite", async () => {
    const batata = pratos["Batata frita"].id;
    const tropeiro = pratos["Tropeiro"].id;
    await executarAcao(db, restauranteId, { acao: "criar_adicional", pratoId: tropeiro, nome: "maionese da casa", precoCentavos: 250 });
    const r = (await executarAcao(db, restauranteId, { acao: "copiar_adicionais", dePratoId: batata, paraPratoId: tropeiro })) as {
      copiados: number;
    };
    expect(r.copiados).toBe(1);
    const copia = (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).find((p) => p.id === tropeiro)!.adicionais;
    expect(copia.map((x) => [x.nome, x.preco_centavos])).toEqual([
      ["maionese da casa", 250],
      ["Cheddar e bacon", 900],
    ]);
    await expect(
      executarAcao(db, restauranteId, { acao: "copiar_adicionais", dePratoId: batata, paraPratoId: batata }),
    ).rejects.toThrow(/outro prato/);
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro5', 'Outro', 'x:y') RETURNING id",
    );
    await expect(
      executarAcao(db, outro.id, { acao: "copiar_adicionais", dePratoId: batata, paraPratoId: tropeiro }),
    ).rejects.toMatchObject({ status: 404 });
    // Destino quase cheio: não copia pela metade.
    for (let i = 0; i < 8; i++) {
      await executarAcao(db, restauranteId, { acao: "criar_adicional", pratoId: pratos["Pastel de angu"].id, nome: `Molho ${i}`, precoCentavos: 100 });
    }
    await executarAcao(db, restauranteId, { acao: "criar_adicional", pratoId: pratos["Pastel de angu"].id, nome: "Molho 8", precoCentavos: 100 });
    await expect(
      executarAcao(db, restauranteId, { acao: "copiar_adicionais", dePratoId: batata, paraPratoId: pratos["Pastel de angu"].id }),
    ).rejects.toThrow(/mais de 10/);
  });
});
