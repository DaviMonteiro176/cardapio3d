// Movimento de demonstração: enche as telas do restaurante de demonstração com pedidos
// em todos os estados, para ver cozinha, bar, garçom, caixa e vendas com alguma coisa.
// Uso, com o app rodando (npm run dev): npm run demo:movimento
// Outro endereço: URL_DEMO=http://localhost:3001 npm run demo:movimento
// Só funciona no restaurante de demonstração (bar-demo, PIN 1234).

const SLUG = "bar-demo";
const PIN = "1234";

/** Pratos da demonstração, pela ordem em lib/seed.ts. */
const P = { batata: 1, bolinho: 3, tropeiro: 4, frango: 5, file: 6, suco: 7, refri: 8 };

export async function movimentarDemo(base) {
  let cookie = "";

  async function req(metodo, caminho, corpo, comCookie) {
    const res = await fetch(base + caminho, {
      method: metodo,
      headers: { "content-type": "application/json", ...(comCookie && cookie ? { cookie } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    if (comCookie) {
      const sc = res.headers.get("set-cookie");
      if (sc) cookie = sc.split(";")[0];
    }
    const texto = await res.text();
    let json = null;
    try {
      json = JSON.parse(texto);
    } catch {}
    if (!res.ok) throw new Error(`${metodo} ${caminho} deu ${res.status}: ${texto.slice(0, 200)}`);
    return json;
  }

  const cliente = (mesa, nomeCliente, itens) =>
    req("POST", `/api/mesa/demo-mesa-${mesa}/pedidos`, { nomeCliente, itens: itens.map(([pratoId, quantidade]) => ({ pratoId, quantidade })) }, false);
  const chamar = (mesa, tipo) => req("POST", `/api/mesa/demo-mesa-${mesa}/chamar`, { tipo }, false);
  const acao = (corpo) => req("POST", `/api/equipe/${SLUG}/acao`, corpo, true);

  async function aprovar(pedido) {
    if (pedido.status === "aguardando_aprovacao") await acao({ acao: "aprovar_mesa", sessaoId: pedido.sessaoId });
  }
  async function avancar(pedido, ...estados) {
    for (const id of pedido.pedidoIds ?? [pedido.pedidoId]) {
      for (const status of estados) await acao({ acao: "avancar_pedido", pedidoId: id, status });
    }
  }

  await req("POST", `/api/equipe/${SLUG}/login`, { pin: PIN }, true);

  // Mesa 2: mesa nova esperando o garçom liberar.
  await cliente(2, "Ana", [[P.batata, 1], [P.suco, 2]]);

  // Mesa 3: pedido na fila da cozinha e do bar, ainda não começado.
  const m3 = await cliente(3, "Bruno", [[P.tropeiro, 1], [P.refri, 1]]);
  await aprovar(m3);

  // Mesa 4: prato em preparo, bebida pronta para o garçom levar, e a mesa chamando.
  const m4 = await cliente(4, "Carla", [[P.file, 1]]);
  await aprovar(m4);
  await avancar(m4, "preparando");
  const m4b = await cliente(4, "Carla", [[P.refri, 2]]);
  await avancar(m4b, "pronto");
  await chamar(4, "garcom");

  // Mesa 5: comeu e pediu a conta.
  const m5 = await cliente(5, "Diego", [[P.bolinho, 1], [P.suco, 1]]);
  await aprovar(m5);
  await avancar(m5, "pronto");
  await acao({ acao: "entregar_pedidos", pedidoIds: m5.pedidoIds });
  await chamar(5, "conta");

  // Mesa 6: conta já fechada, para as vendas do dia terem números.
  const m6 = await cliente(6, "Elisa", [[P.frango, 2], [P.suco, 2]]);
  await aprovar(m6);
  await avancar(m6, "pronto");
  await acao({ acao: "entregar_pedidos", pedidoIds: m6.pedidoIds });
  await acao({ acao: "fechar_conta", sessaoId: m6.sessaoId, formaPagamento: "pix" });
}

// Rodando direto pelo terminal (não quando importado pelo teste de fumaça).
if (import.meta.url === `file://${process.argv[1]}`) {
  const base = process.env.URL_DEMO ?? "http://localhost:3000";
  try {
    await movimentarDemo(base);
    console.log(`Pronto. Abra ${base}/equipe/${SLUG} (PIN ${PIN}) para ver cozinha, bar, garçom, caixa e vendas com pedidos.`);
  } catch (e) {
    const semServidor = e instanceof TypeError; // fetch falha assim quando ninguém responde no endereço
    const dica = semServidor
      ? `O app está rodando em ${base}? Rode npm run dev antes.`
      : e.message.includes("409")
        ? "Se você acabou de rodar o movimento, espere uns 10 segundos: o app recusa o mesmo pedido repetido."
        : "";
    console.error(`Não deu certo: ${e.message}${dica ? `\n${dica}` : ""}`);
    process.exit(1);
  }
}
