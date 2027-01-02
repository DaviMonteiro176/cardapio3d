import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { detectarImagem, lerArquivo, nomeLocal, TAMANHO_MAXIMO_FOTO } from "@/lib/arquivos";
import { buscarCardapio } from "@/lib/cardapio";
import { criarBancoEmMemoria, type Db } from "@/lib/db";
import { buscarRestaurantePorSlug, executarAcao, trocarFotoPrato } from "@/lib/equipe";
import { semearDemo, SLUG_DEMO } from "@/lib/seed";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);

let pasta: string;
let db: Db;
let restauranteId: number;
let pratoId: number;

beforeAll(() => {
  pasta = mkdtempSync(join(tmpdir(), "cardapio-fotos-"));
  process.env.UPLOADS_DIR = pasta;
});

afterAll(() => {
  rmSync(pasta, { recursive: true, force: true });
  delete process.env.UPLOADS_DIR;
});

beforeEach(async () => {
  db = await criarBancoEmMemoria();
  await semearDemo(db);
  restauranteId = (await buscarRestaurantePorSlug(db, SLUG_DEMO)).id;
  pratoId = (await buscarCardapio(db, restauranteId))[0].pratos[0].id;
});

async function fotoDoPrato() {
  const [p] = await db.query<{ foto_url: string | null }>("SELECT foto_url FROM pratos WHERE id = $1", [pratoId]);
  return p.foto_url;
}

describe("tipo da imagem pelos primeiros bytes", () => {
  it("reconhece JPG, PNG e WebP", () => {
    expect(detectarImagem(JPG)?.ext).toBe("jpg");
    expect(detectarImagem(PNG)?.ext).toBe("png");
    expect(detectarImagem(WEBP)?.ext).toBe("webp");
  });

  it("recusa outros arquivos, mesmo com nome de imagem", () => {
    expect(detectarImagem(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(detectarImagem(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // PDF
    expect(detectarImagem(new Uint8Array())).toBeNull();
  });
});

describe("foto do prato", () => {
  it("guarda a foto e o cardápio passa a mostrá-la", async () => {
    const r = await trocarFotoPrato(db, restauranteId, pratoId, PNG);
    expect(r.foto_url).toMatch(/^\/api\/arquivos\/[a-f0-9]{24}\.png$/);
    expect(await fotoDoPrato()).toBe(r.foto_url);
    const arquivo = await lerArquivo(nomeLocal(r.foto_url)!);
    expect(arquivo?.mime).toBe("image/png");
    expect(new Uint8Array(arquivo!.bytes)).toEqual(PNG);
  });

  it("trocar a foto apaga a antiga do disco", async () => {
    const a = await trocarFotoPrato(db, restauranteId, pratoId, PNG);
    const b = await trocarFotoPrato(db, restauranteId, pratoId, JPG);
    expect(await lerArquivo(nomeLocal(a.foto_url)!)).toBeNull();
    expect(await lerArquivo(nomeLocal(b.foto_url)!)).not.toBeNull();
  });

  it("remover a foto limpa o prato e o arquivo", async () => {
    const a = await trocarFotoPrato(db, restauranteId, pratoId, PNG);
    await executarAcao(db, restauranteId, { acao: "remover_foto", pratoId });
    expect(await fotoDoPrato()).toBeNull();
    expect(await lerArquivo(nomeLocal(a.foto_url)!)).toBeNull();
  });

  it("guarda a miniatura para a lista e apaga as duas ao trocar e ao remover", async () => {
    const a = await trocarFotoPrato(db, restauranteId, pratoId, PNG, JPG);
    expect(a.miniatura_url).toMatch(/\.jpg$/);
    const prato = (await buscarCardapio(db, restauranteId))[0].pratos[0];
    expect(prato.miniatura_url).toBe(a.miniatura_url);
    // Troca sem miniatura: a antiga vai embora e a lista usa a foto grande.
    const b = await trocarFotoPrato(db, restauranteId, pratoId, JPG);
    expect(b.miniatura_url).toBeNull();
    expect(await lerArquivo(nomeLocal(a.miniatura_url)!)).toBeNull();
    const c = await trocarFotoPrato(db, restauranteId, pratoId, PNG, PNG);
    await executarAcao(db, restauranteId, { acao: "remover_foto", pratoId });
    expect(await lerArquivo(nomeLocal(c.miniatura_url)!)).toBeNull();
    await expect(trocarFotoPrato(db, restauranteId, pratoId, PNG, new Uint8Array(400 * 1024))).rejects.toMatchObject({ status: 413 });
  });

  it("apagar a categoria apaga do disco as fotos dos pratos arquivados dela", async () => {
    const [cat] = await db.query<{ categoria_id: number }>("SELECT categoria_id FROM pratos WHERE id = $1", [pratoId]);
    const f = await trocarFotoPrato(db, restauranteId, pratoId, PNG, JPG);
    const irmaos = await db.query<{ id: number }>("SELECT id FROM pratos WHERE categoria_id = $1", [cat.categoria_id]);
    for (const p of irmaos) await executarAcao(db, restauranteId, { acao: "arquivar_prato", pratoId: p.id });
    await executarAcao(db, restauranteId, { acao: "apagar_categoria", categoriaId: cat.categoria_id });
    expect(await lerArquivo(nomeLocal(f.foto_url)!)).toBeNull();
    expect(await lerArquivo(nomeLocal(f.miniatura_url)!)).toBeNull();
  });

  it("recusa arquivo que não é imagem, vazio ou grande demais, sem gravar nada", async () => {
    const antes = readdirSync(pasta).length;
    await expect(trocarFotoPrato(db, restauranteId, pratoId, new TextEncoder().encode("oi"))).rejects.toMatchObject({ status: 415 });
    await expect(trocarFotoPrato(db, restauranteId, pratoId, new Uint8Array())).rejects.toThrow(/vazio/);
    const grande = new Uint8Array(TAMANHO_MAXIMO_FOTO + 1);
    grande.set(PNG);
    await expect(trocarFotoPrato(db, restauranteId, pratoId, grande)).rejects.toMatchObject({ status: 413 });
    expect(readdirSync(pasta).length).toBe(antes);
    expect(await fotoDoPrato()).toBeNull();
  });

  it("não deixa outro restaurante trocar a foto, e não grava o arquivo", async () => {
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    const antes = readdirSync(pasta).length;
    await expect(trocarFotoPrato(db, outro.id, pratoId, PNG)).rejects.toMatchObject({ status: 404 });
    await expect(executarAcao(db, outro.id, { acao: "remover_foto", pratoId })).rejects.toMatchObject({ status: 404 });
    expect(readdirSync(pasta).length).toBe(antes);
  });

  it("só serve nomes no formato gerado pelo sistema", async () => {
    expect(await lerArquivo("../../package.json")).toBeNull();
    expect(await lerArquivo("abc.png")).toBeNull();
    expect(nomeLocal("https://exemplo.com/foto.png")).toBeNull();
    expect(nomeLocal("/api/arquivos/../segredo")).toBeNull();
  });
});

describe("redução da foto no navegador", async () => {
  const { tamanhoReduzido, precisaReduzir, LADO_MAXIMO } = await import("@/components/equipe/reduzirFoto");

  it("mantém a proporção e não aumenta foto pequena", () => {
    expect(tamanhoReduzido(4032, 3024)).toEqual({ largura: LADO_MAXIMO, altura: 1200 });
    expect(tamanhoReduzido(3024, 4032)).toEqual({ largura: 1200, altura: LADO_MAXIMO });
    expect(tamanhoReduzido(800, 600)).toEqual({ largura: 800, altura: 600 });
    expect(tamanhoReduzido(0, 600)).toEqual({ largura: 0, altura: 0 });
  });

  it("reduz o que é grande e converte o que não é JPG nem PNG", () => {
    expect(precisaReduzir("image/jpeg", 300_000, 1200, 900)).toBe(false);
    expect(precisaReduzir("image/jpeg", 4_000_000, 4032, 3024)).toBe(true);
    expect(precisaReduzir("image/png", 200_000, 2000, 2000)).toBe(true);
    expect(precisaReduzir("image/webp", 100_000, 800, 600)).toBe(true);
    expect(precisaReduzir("image/heic", 100_000, 800, 600)).toBe(true);
  });
});

describe("faxina de arquivos sem uso", async () => {
  const { faxinaArquivos } = await import("@/lib/faxina");
  const { writeFileSync, existsSync, utimesSync } = await import("node:fs");

  it("apaga só o que nenhum prato usa e tem mais de uma hora", async () => {
    const usada = await trocarFotoPrato(db, restauranteId, pratoId, PNG, JPG);
    const velho = join(pasta, "aaaaaaaaaaaaaaaaaaaaaaaa.jpg");
    const novo = join(pasta, "bbbbbbbbbbbbbbbbbbbbbbbb.png");
    const estranho = join(pasta, "nao-mexer.txt");
    writeFileSync(velho, JPG);
    writeFileSync(novo, PNG);
    writeFileSync(estranho, "x");
    const duasHoras = (Date.now() - 2 * 60 * 60 * 1000) / 1000;
    utimesSync(velho, duasHoras, duasHoras);
    // As fotos em uso também ficam "velhas": mesmo assim não podem sair.
    for (const url of [usada.foto_url, usada.miniatura_url]) utimesSync(join(pasta, nomeLocal(url)!), duasHoras, duasHoras);

    const r = (await executarAcao(db, restauranteId, { acao: "faxina_arquivos" })) as Awaited<ReturnType<typeof faxinaArquivos>>;
    expect(r.apagados).toBe(1);
    expect(r.recentes).toBeGreaterThanOrEqual(1);
    expect(existsSync(velho)).toBe(false);
    expect(existsSync(novo)).toBe(true);
    expect(existsSync(estranho)).toBe(true);
    expect(await lerArquivo(nomeLocal(usada.foto_url)!)).not.toBeNull();
    expect(await lerArquivo(nomeLocal(usada.miniatura_url)!)).not.toBeNull();
  });

  it("a faxina automática roda no máximo uma vez por dia", async () => {
    const { faxinaDeTempoEmTempo, esquecerUltimaFaxina, INTERVALO_FAXINA_MS } = await import("@/lib/faxina");
    esquecerUltimaFaxina();
    const sobra = join(pasta, "cccccccccccccccccccccccc.jpg");
    writeFileSync(sobra, JPG);
    const antiga = (Date.now() - 2 * 60 * 60 * 1000) / 1000;
    utimesSync(sobra, antiga, antiga);
    const agora = Date.now();
    // Outros testes deixam sobras na mesma pasta, então conta pelo menos esta.
    expect((await faxinaDeTempoEmTempo(db, agora))?.apagados).toBeGreaterThanOrEqual(1);
    expect(existsSync(sobra)).toBe(false);
    // Outra sobra logo depois espera o dia seguinte.
    writeFileSync(sobra, JPG);
    utimesSync(sobra, antiga, antiga);
    expect(await faxinaDeTempoEmTempo(db, agora + 60_000)).toBeNull();
    expect(existsSync(sobra)).toBe(true);
    expect((await faxinaDeTempoEmTempo(db, agora + INTERVALO_FAXINA_MS))?.apagados).toBeGreaterThanOrEqual(1);
    expect(existsSync(sobra)).toBe(false);
    esquecerUltimaFaxina();
  });
});
