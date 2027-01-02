// Teste de fumaça: sobe o app já compilado (npm run build antes) com um banco
// novo numa pasta temporária e percorre o fluxo principal por HTTP.
// Uso: npm run build && npm run fumaca
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { movimentarDemo } from "./movimento-demo.mjs";

const PORTA = process.env.PORTA_FUMACA ?? "3199";
const BASE = `http://localhost:${PORTA}`;
const pasta = mkdtempSync(join(tmpdir(), "cardapio-fumaca-"));

// Roda o Next direto pelo node, num grupo de processos próprio, para poder
// encerrar o servidor inteiro no fim (com "npx" o next-server ficava vivo).
const servidor = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", PORTA], {
  env: { ...process.env, PGLITE_DIR: join(pasta, "db"), SESSION_SECRET: "fumaca-segredo-1234567890", SEMEAR_DEMO: "sim", UPLOADS_DIR: join(pasta, "uploads") },
  stdio: ["ignore", "pipe", "pipe"],
  detached: true,
});
let log = "";
servidor.stdout.on("data", (d) => (log += d));
servidor.stderr.on("data", (d) => (log += d));

let falhas = 0;
let cookie = "";

function conferir(nome, ok, detalhe = "") {
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}${ok ? "" : ` ${detalhe}`}`);
  if (!ok) falhas++;
}

async function req(metodo, caminho, corpo) {
  const res = await fetch(BASE + caminho, {
    method: metodo,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    redirect: "manual",
  });
  const sc = res.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const texto = await res.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {}
  return { status: res.status, texto, json };
}

async function esperarServidor() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + "/");
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("O servidor não subiu.\n" + log);
}

try {
  await esperarServidor();

  const cardapio = await req("GET", "/m/demo-mesa-1");
  conferir("cardápio da mesa abre", cardapio.status === 200 && cardapio.texto.includes("Tropeiro"));
  conferir("mesa inexistente dá 404", (await req("GET", "/m/nao-existe")).status === 404);
  const cardapioAgora = await req("GET", "/api/mesa/demo-mesa-1/cardapio");
  conferir("carrinho confere o cardápio de agora", cardapioAgora.status === 200 && cardapioAgora.json?.categorias?.length === 3, cardapioAgora.texto);
  conferir("cardápio de mesa inexistente dá 404", (await req("GET", "/api/mesa/nao-existe/cardapio")).status === 404);

  const pedido = await req("POST", "/api/mesa/demo-mesa-1/pedidos", { nomeCliente: "Ana", itens: [{ pratoId: 4, quantidade: 2 }] });
  conferir("pedido criado aguardando o garçom", pedido.status === 201 && pedido.json?.status === "aguardando_aprovacao", pedido.texto);
  conferir("pedido vazio recusado", (await req("POST", "/api/mesa/demo-mesa-1/pedidos", { itens: [] })).status === 400);

  conferir("painel exige login", (await req("GET", "/api/equipe/bar-demo/painel?visao=garcom")).status === 401);
  conferir("PIN errado recusado", (await req("POST", "/api/equipe/bar-demo/login", { pin: "0000" })).status === 401);
  conferir("PIN certo entra", (await req("POST", "/api/equipe/bar-demo/login", { pin: "1234" })).status === 200);

  const garcom = await req("GET", "/api/equipe/bar-demo/painel?visao=garcom");
  conferir("garçom vê a aprovação", garcom.json?.aprovacoes?.length === 1, garcom.texto);
  const sessaoId = pedido.json?.sessaoId;
  conferir("garçom aprova a mesa", (await req("POST", "/api/equipe/bar-demo/acao", { acao: "aprovar_mesa", sessaoId })).status === 200);

  const cozinha = await req("GET", "/api/equipe/bar-demo/painel?visao=cozinha");
  conferir("cozinha recebe o pedido", cozinha.json?.pedidos?.[0]?.status === "recebido", cozinha.texto);

  conferir("cliente pede a conta", (await req("POST", "/api/mesa/demo-mesa-1/chamar", { tipo: "conta" })).status === 200);
  const caixa = await req("GET", "/api/equipe/bar-demo/painel?visao=caixa");
  conferir("caixa vê a conta com serviço", caixa.json?.sessoes?.[0]?.conta?.total_centavos === 10780, caixa.texto);
  const fechar = await req("POST", "/api/equipe/bar-demo/acao", { acao: "fechar_conta", sessaoId, formaPagamento: "cartao" });
  conferir("caixa fecha a mesa", fechar.status === 200, fechar.texto);

  const categoria = await req("POST", "/api/equipe/bar-demo/acao", { acao: "criar_categoria", nome: "Sobremesas" });
  conferir("dono cria categoria", categoria.status === 200, categoria.texto);
  const edicao = await req("POST", "/api/equipe/bar-demo/acao", {
    acao: "editar_prato", pratoId: 4, categoriaId: categoria.json?.categoriaId, nome: "Pudim", precoCentavos: 1500,
  });
  conferir("dono edita prato", edicao.status === 200, edicao.texto);
  conferir("cardápio mostra o prato editado", (await req("GET", "/m/demo-mesa-2")).texto.includes("Pudim"));

  const form = new FormData();
  form.append("pratoId", "1");
  form.append("foto", new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])], { type: "image/png" }), "batata.png");
  const envio = await fetch(BASE + "/api/equipe/bar-demo/foto", { method: "POST", body: form, headers: { cookie } });
  const foto = await envio.json().catch(() => ({}));
  conferir("dono envia foto do prato", envio.status === 200 && /^\/api\/arquivos\//.test(foto.foto_url ?? ""), JSON.stringify(foto));
  const servida = await fetch(BASE + (foto.foto_url ?? "/api/arquivos/x"));
  conferir("foto é servida como PNG", servida.status === 200 && servida.headers.get("content-type") === "image/png");
  conferir("arquivo fora do padrão dá 404", (await fetch(BASE + "/api/arquivos/..%2Fpackage.json")).status === 404);
  conferir("foto aparece no cardápio", (await req("GET", "/m/demo-mesa-2")).texto.includes(foto.foto_url ?? "sem-foto"));

  const exemplo = await fetch(BASE + "/api/modelos/exemplo/24.glb");
  const bytesExemplo = new Uint8Array(await exemplo.arrayBuffer());
  conferir(
    "prato 3D de exemplo é um GLB",
    exemplo.status === 200 && exemplo.headers.get("content-type") === "model/gltf-binary" && new TextDecoder().decode(bytesExemplo.slice(0, 4)) === "glTF",
  );
  conferir("diâmetro inválido dá 400", (await fetch(BASE + "/api/modelos/exemplo/9999.glb")).status === 400);
  conferir("cardápio oferece Ver na mesa", (await req("GET", "/m/demo-mesa-2")).texto.includes("Ver na mesa"));
  const formModelo = new FormData();
  formModelo.append("pratoId", "5");
  formModelo.append("tipo", "glb");
  formModelo.append("arquivo", new Blob([bytesExemplo], { type: "model/gltf-binary" }), "prato.glb");
  const envioModelo = await fetch(BASE + "/api/equipe/bar-demo/modelo", { method: "POST", body: formModelo, headers: { cookie } });
  const modelo = await envioModelo.json().catch(() => ({}));
  conferir("dono envia modelo 3D", envioModelo.status === 200 && /\.glb$/.test(modelo.url ?? ""), JSON.stringify(modelo));
  const modeloServido = await fetch(BASE + (modelo.url ?? "/api/arquivos/x"));
  conferir("modelo é servido como GLB", modeloServido.headers.get("content-type") === "model/gltf-binary");

  const telaGarcom = await req("GET", "/equipe/bar-demo/mesa/3");
  conferir("garçom abre a tela de lançar pedido", telaGarcom.status === 200 && telaGarcom.texto.includes("direto para a cozinha"));
  const lancado = await req("POST", "/api/equipe/bar-demo/acao", { acao: "lancar_pedido", mesa: 3, itens: [{ pratoId: 6, quantidade: 1 }] });
  conferir("pedido do garçom vai direto para a cozinha", lancado.json?.status === "recebido", lancado.texto);
  conferir("garçom pode repetir a última rodada", (await req("GET", "/equipe/bar-demo/mesa/3")).texto.includes("Repetir a última rodada"));

  const mover = await req("POST", "/api/equipe/bar-demo/acao", { acao: "mover_prato", pratoId: 2, direcao: "subir" });
  conferir("dono reordena prato", mover.status === 200, mover.texto);
  const cabecalhos = await fetch(BASE + "/m/demo-mesa-1");
  conferir("páginas não abrem dentro de quadro de outro site", cabecalhos.headers.get("x-frame-options") === "DENY");

  const formPlana = new FormData();
  formPlana.append("pratoId", "2");
  formPlana.append("foto", new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])], { type: "image/png" }), "pastel.png");
  await fetch(BASE + "/api/equipe/bar-demo/foto", { method: "POST", body: formPlana, headers: { cookie } });
  const plana = await fetch(BASE + "/api/modelos/foto/2.glb");
  const bytesPlana = new Uint8Array(await plana.arrayBuffer());
  conferir("foto plana em escala vira GLB", plana.status === 200 && new TextDecoder().decode(bytesPlana.slice(0, 4)) === "glTF");
  conferir("prato sem foto não tem foto plana", (await fetch(BASE + "/api/modelos/foto/7.glb")).status === 404);

  const arquivar = await req("POST", "/api/equipe/bar-demo/acao", { acao: "arquivar_prato", pratoId: 9 });
  conferir("dono arquiva prato", arquivar.status === 200, arquivar.texto);
  conferir("prato arquivado some do cardápio", !(await req("GET", "/m/demo-mesa-2")).texto.includes("Cerveja 600 ml"));

  const planilha = await fetch(BASE + "/api/equipe/bar-demo/vendas-csv", { headers: { cookie } });
  conferir(
    "planilha do dia baixa em CSV",
    planilha.status === 200 && (planilha.headers.get("content-type") ?? "").includes("text/csv") && (await planilha.text()).includes("Total recebido"),
  );
  const vendas = await req("GET", "/api/equipe/bar-demo/painel?visao=vendas");
  conferir("vendas do dia somam a mesa fechada", vendas.json?.total_centavos === 10780 && vendas.json?.mesas_fechadas === 1, vendas.texto);

  for (const area of ["", "/cozinha", "/garcom", "/caixa", "/cardapio", "/mesas", "/vendas"]) {
    conferir(`página da equipe${area || " (início)"} abre`, (await req("GET", `/equipe/bar-demo${area}`)).status === 200);
  }
  const mesas = await req("GET", "/equipe/bar-demo/mesas");
  conferir("QR codes das 6 mesas", (mesas.texto.match(/<svg/g) ?? []).length === 6);
  conferir("acompanhamento abre", (await req("GET", "/m/demo-mesa-1/pedido")).status === 200);
  conferir("tela do bar abre", (await req("GET", "/equipe/bar-demo/bar")).status === 200);
  conferir("tela de PINs abre para o dono", (await req("GET", "/equipe/bar-demo/pins")).status === 200);

  // Papéis: o dono cria o PIN da cozinha, e a cozinha só abre as filas.
  const pinCozinha = await req("POST", "/api/equipe/bar-demo/acao", { acao: "definir_pin", papel: "cozinha", pin: "246810" });
  conferir("dono cria PIN da cozinha", pinCozinha.status === 200, pinCozinha.texto);
  conferir("PIN da cozinha entra", (await req("POST", "/api/equipe/bar-demo/login", { pin: "246810" })).json?.papel === "cozinha");
  conferir("cozinha vê a fila", (await req("GET", "/api/equipe/bar-demo/painel?visao=cozinha")).status === 200);
  conferir("cozinha não vê as vendas", (await req("GET", "/api/equipe/bar-demo/painel?visao=vendas")).status === 403);
  conferir("cozinha não fecha conta", (await req("POST", "/api/equipe/bar-demo/acao", { acao: "fechar_conta", sessaoId: 1 })).status === 403);
  conferir("cozinha não cria PIN", (await req("POST", "/api/equipe/bar-demo/acao", { acao: "definir_pin", papel: "caixa", pin: "135791" })).status === 403);
  const caixaPelaCozinha = await req("GET", "/equipe/bar-demo/caixa");
  conferir("página do caixa manda a cozinha de volta ao início", caixaPelaCozinha.status !== 200 || !caixaPelaCozinha.texto.includes("Contas"));

  // O roteiro que enche as telas da demonstração precisa rodar até o fim.
  let movimento = "";
  try {
    await movimentarDemo(BASE);
  } catch (e) {
    movimento = e.message;
  }
  conferir("movimento de demonstração roda", movimento === "", movimento);
  await req("POST", "/api/equipe/bar-demo/login", { pin: "1234" });
  const filaCozinha = await req("GET", "/api/equipe/bar-demo/painel?visao=cozinha");
  conferir("movimento deixa prato em preparo", (filaCozinha.json?.pedidos ?? []).some((p) => p.status === "preparando"), filaCozinha.texto);
  const garcomMov = await req("GET", "/api/equipe/bar-demo/painel?visao=garcom");
  conferir("movimento deixa mesa para aprovar", (garcomMov.json?.aprovacoes?.length ?? 0) >= 1, garcomMov.texto);
  const vendasMov = await req("GET", "/api/equipe/bar-demo/painel?visao=vendas");
  conferir("movimento fecha uma conta a mais", vendasMov.json?.mesas_fechadas === 2, vendasMov.texto);
} catch (e) {
  console.error(e);
  falhas++;
} finally {
  try {
    process.kill(-servidor.pid, "SIGTERM");
  } catch {
    servidor.kill("SIGTERM");
  }
  rmSync(pasta, { recursive: true, force: true });
}

if (falhas > 0) {
  console.error(`\n${falhas} verificação(ões) falharam.\n--- log do servidor ---\n${log}`);
  process.exit(1);
}
console.log("\nTudo certo.");
