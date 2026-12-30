import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { conferirModelo, lerArquivo, nomeLocal } from "@/lib/arquivos";
import { buscarCardapio } from "@/lib/cardapio";
import { criarBancoEmMemoria, type Db } from "@/lib/db";
import { buscarRestaurantePorSlug, executarAcao, trocarModeloPrato } from "@/lib/equipe";
import { cilindro, pratoComFoto, pratoDeExemplo, tampaComTextura } from "@/lib/glb";
import { ehFotoPlana, modeloVerNaMesa } from "@/lib/cardapio";
import { semearDemo, SLUG_DEMO } from "@/lib/seed";

type Gltf = {
  asset: { version: string };
  accessors: { bufferView: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  buffers: { byteLength: number }[];
  meshes: { primitives: { attributes: { POSITION: number; NORMAL: number }; indices: number }[] }[];
};

/** Lê um GLB e confere a estrutura que os visualizadores exigem. */
function lerGlb(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  expect(dv.getUint32(0, true)).toBe(0x46546c67);
  expect(dv.getUint32(4, true)).toBe(2);
  expect(dv.getUint32(8, true)).toBe(b.byteLength);
  const tamJson = dv.getUint32(12, true);
  expect(tamJson % 4).toBe(0);
  expect(dv.getUint32(16, true)).toBe(0x4e4f534a);
  const json = JSON.parse(new TextDecoder().decode(b.slice(20, 20 + tamJson))) as Gltf;
  const inicioBin = 20 + tamJson;
  const tamBin = dv.getUint32(inicioBin, true);
  expect(dv.getUint32(inicioBin + 4, true)).toBe(0x004e4942);
  expect(tamBin % 4).toBe(0);
  expect(json.buffers[0].byteLength).toBe(tamBin);
  expect(inicioBin + 8 + tamBin).toBe(b.byteLength);
  const bin = b.slice(inicioBin + 8);
  return { json, bin };
}

describe("GLB gerado", () => {
  it("cilindro tem índices válidos e normais unitárias", () => {
    const m = cilindro(0.1, 0.02, 0, 16);
    const vertices = m.posicoes.length / 3;
    expect(m.normais.length).toBe(m.posicoes.length);
    expect(Math.max(...m.indices)).toBeLessThan(vertices);
    expect(m.indices.length % 3).toBe(0);
    for (let i = 0; i < m.normais.length; i += 3) {
      expect(Math.hypot(m.normais[i], m.normais[i + 1], m.normais[i + 2])).toBeCloseTo(1, 5);
    }
  });

  it("prato de exemplo segue o formato glTF 2.0 e tem o diâmetro real em metros", () => {
    const { json, bin } = lerGlb(pratoDeExemplo(27));
    expect(json.asset.version).toBe("2.0");
    for (const v of json.bufferViews) {
      expect(v.byteOffset % 4).toBe(0);
      expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(bin.byteLength);
    }
    const prims = json.meshes[0].primitives;
    expect(prims).toHaveLength(2);
    for (const p of prims) {
      const pos = json.accessors[p.attributes.POSITION];
      expect(pos.min).toHaveLength(3);
      expect(pos.max).toHaveLength(3);
      const idx = json.accessors[p.indices];
      const view = json.bufferViews[idx.bufferView];
      const indices = new Uint16Array(bin.buffer.slice(bin.byteOffset + view.byteOffset, bin.byteOffset + view.byteOffset + view.byteLength));
      expect(Math.max(...indices)).toBeLessThan(pos.count);
    }
    const prato = json.accessors[prims[0].attributes.POSITION];
    expect(prato.max![0]).toBeCloseTo(0.135, 4); // 27 cm de diâmetro → 13,5 cm de raio
    expect(prato.min![1]).toBe(0); // apoiado na mesa
  });

  it("limita diâmetros absurdos", () => {
    const { json } = lerGlb(pratoDeExemplo(10000));
    expect(json.accessors[0].max![0]).toBeCloseTo(1, 4);
  });
});

describe("foto plana em escala", () => {
  const PNG_FALSO = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  it("tampa com textura tem uma coordenada UV por vértice, entre 0 e 1", () => {
    const t = tampaComTextura(0.1, 0.01, 16);
    expect(t.uvs!.length / 2).toBe(t.posicoes.length / 3);
    expect(Math.min(...t.uvs!)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...t.uvs!)).toBeLessThanOrEqual(1);
  });

  it("embute a foto no GLB e liga a textura ao disco", () => {
    const lido = lerGlb(pratoComFoto(26, { bytes: PNG_FALSO, mime: "image/png" }));
    const bin = lido.bin;
    const json = lido.json as unknown as Omit<Gltf, "meshes"> & {
      images: { bufferView: number; mimeType: string }[];
      textures: { source: number; sampler: number }[];
      materials: { pbrMetallicRoughness: { baseColorTexture?: { index: number } } }[];
      meshes: { primitives: { attributes: Record<string, number> }[] }[];
    };
    expect(json.images).toEqual([{ bufferView: expect.any(Number), mimeType: "image/png" }]);
    const view = json.bufferViews[json.images[0].bufferView];
    expect(view.byteOffset % 4).toBe(0);
    expect(bin.slice(view.byteOffset, view.byteOffset + view.byteLength)).toEqual(PNG_FALSO);
    expect(json.textures).toEqual([{ sampler: 0, source: 0 }]);
    const comTextura = json.meshes[0].primitives.filter((p) => p.attributes.TEXCOORD_0 !== undefined);
    expect(comTextura).toHaveLength(1);
    expect(json.materials.some((m) => m.pbrMetallicRoughness.baseColorTexture?.index === 0)).toBe(true);
    expect(json.accessors[0].max![0]).toBeCloseTo(0.13, 4); // 26 cm de diâmetro
  });

  it("escolhe o modelo do dono, senão a foto plana, senão nada", () => {
    const base = { id: 7, foto_url: "/api/arquivos/0123456789abcdef01234567.jpg", diametro_cm: 27, modelo_glb_url: null };
    expect(modeloVerNaMesa(base)).toBe("/api/modelos/foto/7.glb?v=01234567-27");
    expect(ehFotoPlana(base, modeloVerNaMesa(base))).toBe(true);
    expect(modeloVerNaMesa({ ...base, modelo_glb_url: "/api/arquivos/x.glb" })).toBe("/api/arquivos/x.glb");
    expect(modeloVerNaMesa({ ...base, diametro_cm: null })).toBeNull();
    expect(modeloVerNaMesa({ ...base, foto_url: null })).toBeNull();
    // WebP não entra no glTF sem extensão; foto de fora do sistema também não.
    expect(modeloVerNaMesa({ ...base, foto_url: "/api/arquivos/0123456789abcdef01234567.webp" })).toBeNull();
    expect(modeloVerNaMesa({ ...base, foto_url: "https://exemplo.com/foto.jpg" })).toBeNull();
  });
});

describe("modelo 3D do prato", () => {
  let pasta: string;
  let db: Db;
  let restauranteId: number;
  let pratoId: number;
  const USDZ = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);

  beforeAll(() => {
    pasta = mkdtempSync(join(tmpdir(), "cardapio-modelos-"));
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
    pratoId = (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).find((p) => p.nome === "Tropeiro")!.id;
  });

  it("a demonstração já tem dois pratos com o 3D de exemplo", async () => {
    const com3d = (await buscarCardapio(db, restauranteId)).flatMap((c) => c.pratos).filter((p) => p.modelo_glb_url);
    expect(com3d.map((p) => p.nome).sort()).toEqual(["Batata frita", "Filé à parmegiana"]);
    expect(com3d.find((p) => p.nome === "Batata frita")!.modelo_glb_url).toBe("/api/modelos/exemplo/24.glb");
  });

  it("confere GLB e USDZ pelos bytes", () => {
    expect(conferirModelo(pratoDeExemplo(20), "glb")).toBe(true);
    expect(conferirModelo(USDZ, "usdz")).toBe(true);
    expect(conferirModelo(USDZ, "glb")).toBe(false);
    expect(conferirModelo(pratoDeExemplo(20), "usdz")).toBe(false);
  });

  it("guarda GLB e USDZ, troca e remove os arquivos", async () => {
    const glb = await trocarModeloPrato(db, restauranteId, pratoId, "glb", pratoDeExemplo(27));
    const usdz = await trocarModeloPrato(db, restauranteId, pratoId, "usdz", USDZ);
    expect(glb.url).toMatch(/\.glb$/);
    expect(usdz.url).toMatch(/\.usdz$/);
    expect((await lerArquivo(nomeLocal(glb.url)!))?.mime).toBe("model/gltf-binary");

    const glb2 = await trocarModeloPrato(db, restauranteId, pratoId, "glb", pratoDeExemplo(30));
    expect(await lerArquivo(nomeLocal(glb.url)!)).toBeNull();

    await executarAcao(db, restauranteId, { acao: "remover_modelo", pratoId });
    const [p] = await db.query<{ g: string | null; u: string | null }>(
      "SELECT modelo_glb_url AS g, modelo_usdz_url AS u FROM pratos WHERE id = $1",
      [pratoId],
    );
    expect(p).toEqual({ g: null, u: null });
    expect(await lerArquivo(nomeLocal(glb2.url)!)).toBeNull();
    expect(await lerArquivo(nomeLocal(usdz.url)!)).toBeNull();
  });

  it("recusa arquivo errado, tipo desconhecido e prato de outro restaurante", async () => {
    await expect(trocarModeloPrato(db, restauranteId, pratoId, "glb", USDZ)).rejects.toMatchObject({ status: 415 });
    await expect(trocarModeloPrato(db, restauranteId, pratoId, "obj", USDZ)).rejects.toThrow(/Tipo de modelo/);
    const [outro] = await db.query<{ id: number }>(
      "INSERT INTO restaurantes (slug, nome, pin_hash) VALUES ('outro', 'Outro', 'x:y') RETURNING id",
    );
    await expect(trocarModeloPrato(db, outro.id, pratoId, "glb", pratoDeExemplo(20))).rejects.toMatchObject({ status: 404 });
    await expect(executarAcao(db, outro.id, { acao: "remover_modelo", pratoId })).rejects.toMatchObject({ status: 404 });
  });
});
