/**
 * Gerador de GLB (glTF 2.0 binário) sem dependências.
 *
 * Serve para o prato de demonstração: um prato raso com a comida por cima, no
 * diâmetro real, em metros. Assim dá para testar o "Ver na mesa" sem modelar nada.
 * A mesma base vai servir para a "foto plana em escala" (ROADMAP).
 */

type Malha = { posicoes: number[]; normais: number[]; indices: number[]; uvs?: number[] };

/**
 * Cilindro sem fundo (tampa de cima + lateral), centrado no eixo Y.
 * `y0` é a altura da base, em metros.
 */
export function cilindro(raio: number, altura: number, y0: number, segmentos = 48): Malha {
  const posicoes: number[] = [];
  const normais: number[] = [];
  const indices: number[] = [];
  const topo = y0 + altura;

  // Tampa de cima: centro + anel.
  posicoes.push(0, topo, 0);
  normais.push(0, 1, 0);
  for (let i = 0; i <= segmentos; i++) {
    const a = (i / segmentos) * Math.PI * 2;
    posicoes.push(Math.cos(a) * raio, topo, Math.sin(a) * raio);
    normais.push(0, 1, 0);
  }
  for (let i = 1; i <= segmentos; i++) indices.push(0, i + 1, i);

  // Lateral: pares de vértices (embaixo, em cima) com normal para fora.
  const base = posicoes.length / 3;
  for (let i = 0; i <= segmentos; i++) {
    const a = (i / segmentos) * Math.PI * 2;
    const x = Math.cos(a);
    const z = Math.sin(a);
    posicoes.push(x * raio, y0, z * raio, x * raio, topo, z * raio);
    normais.push(x, 0, z, x, 0, z);
  }
  for (let i = 0; i < segmentos; i++) {
    const v = base + i * 2;
    indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  return { posicoes, normais, indices };
}

type Parte = { malha: Malha; cor: [number, number, number, number]; rugosidade: number; textura?: number };

/** Imagem embutida no GLB (só JPG e PNG fazem parte do glTF sem extensões). */
export type Imagem = { bytes: Uint8Array; mime: "image/jpeg" | "image/png" };

/**
 * Só a tampa de cima de um cilindro, com coordenadas de textura: a imagem é
 * esticada no círculo, com o centro da imagem no centro do prato.
 */
export function tampaComTextura(raio: number, y: number, segmentos = 64): Malha {
  const posicoes = [0, y, 0];
  const normais = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices: number[] = [];
  for (let i = 0; i <= segmentos; i++) {
    const a = (i / segmentos) * Math.PI * 2;
    const x = Math.cos(a);
    const z = Math.sin(a);
    posicoes.push(x * raio, y, z * raio);
    normais.push(0, 1, 0);
    uvs.push(0.5 + 0.5 * x, 0.5 + 0.5 * z);
  }
  for (let i = 1; i <= segmentos; i++) indices.push(0, i + 1, i);
  return { posicoes, normais, indices, uvs };
}

function limites(posicoes: number[]) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posicoes.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], posicoes[i + k]);
      max[k] = Math.max(max[k], posicoes[i + k]);
    }
  }
  return { min, max };
}

/** Monta um GLB com uma malha por parte, cada uma com sua cor. */
export function montarGlb(partes: Parte[], imagens: Imagem[] = []): Uint8Array {
  const blocos: Uint8Array[] = [];
  let deslocamento = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const materials: object[] = [];
  const primitives: object[] = [];

  const adicionar = (dados: Uint8Array, alvo: number) => {
    const preenchido = Math.ceil(dados.byteLength / 4) * 4;
    const bloco = new Uint8Array(preenchido);
    bloco.set(dados);
    blocos.push(bloco);
    bufferViews.push({ buffer: 0, byteOffset: deslocamento, byteLength: dados.byteLength, target: alvo });
    deslocamento += preenchido;
    return bufferViews.length - 1;
  };

  for (const p of partes) {
    const pos = new Float32Array(p.malha.posicoes);
    const nor = new Float32Array(p.malha.normais);
    const idx = new Uint16Array(p.malha.indices);
    const { min, max } = limites(p.malha.posicoes);

    const vPos = adicionar(new Uint8Array(pos.buffer), 34962);
    accessors.push({ bufferView: vPos, componentType: 5126, count: pos.length / 3, type: "VEC3", min, max });
    const aPos = accessors.length - 1;
    const vNor = adicionar(new Uint8Array(nor.buffer), 34962);
    accessors.push({ bufferView: vNor, componentType: 5126, count: nor.length / 3, type: "VEC3" });
    const aNor = accessors.length - 1;
    const vIdx = adicionar(new Uint8Array(idx.buffer), 34963);
    accessors.push({ bufferView: vIdx, componentType: 5123, count: idx.length, type: "SCALAR" });
    const aIdx = accessors.length - 1;
    const atributos: Record<string, number> = { POSITION: aPos, NORMAL: aNor };
    if (p.malha.uvs) {
      const uv = new Float32Array(p.malha.uvs);
      const vUv = adicionar(new Uint8Array(uv.buffer), 34962);
      accessors.push({ bufferView: vUv, componentType: 5126, count: uv.length / 2, type: "VEC2" });
      atributos.TEXCOORD_0 = accessors.length - 1;
    }

    const pbr: Record<string, unknown> = { baseColorFactor: p.cor, metallicFactor: 0, roughnessFactor: p.rugosidade };
    if (p.textura !== undefined) pbr.baseColorTexture = { index: p.textura };
    materials.push({ pbrMetallicRoughness: pbr });
    primitives.push({ attributes: atributos, indices: aIdx, material: materials.length - 1 });
  }

  // Imagens vão no mesmo buffer binário, cada uma na sua bufferView (sem "target").
  const images = imagens.map((img) => {
    const preenchido = Math.ceil(img.bytes.byteLength / 4) * 4;
    const bloco = new Uint8Array(preenchido);
    bloco.set(img.bytes);
    blocos.push(bloco);
    bufferViews.push({ buffer: 0, byteOffset: deslocamento, byteLength: img.bytes.byteLength });
    deslocamento += preenchido;
    return { bufferView: bufferViews.length - 1, mimeType: img.mime };
  });

  const json: Record<string, unknown> = {
    asset: { version: "2.0", generator: "cardapio3d" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: deslocamento }],
  };
  if (images.length > 0) {
    json.images = images;
    // 9729 = LINEAR, 9987 = LINEAR_MIPMAP_LINEAR, 33071 = CLAMP_TO_EDGE
    json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
    json.textures = images.map((_, i) => ({ sampler: 0, source: i }));
  }

  const textoJson = new TextEncoder().encode(JSON.stringify(json));
  const tamJson = Math.ceil(textoJson.byteLength / 4) * 4;
  const total = 12 + 8 + tamJson + 8 + deslocamento;
  const saida = new Uint8Array(total);
  const dv = new DataView(saida.buffer);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, tamJson, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  saida.fill(0x20, 20, 20 + tamJson); // espaços completam o JSON
  saida.set(textoJson, 20);
  const inicioBin = 20 + tamJson;
  dv.setUint32(inicioBin, deslocamento, true);
  dv.setUint32(inicioBin + 4, 0x004e4942, true); // "BIN\0"
  let p = inicioBin + 8;
  for (const b of blocos) {
    saida.set(b, p);
    p += b.byteLength;
  }
  return saida;
}

/** Prato raso branco com uma porção por cima, no diâmetro real (cm). */
export function pratoDeExemplo(diametroCm: number): Uint8Array {
  const raio = Math.min(Math.max(diametroCm, 5), 200) / 200; // cm → raio em metros
  return montarGlb([
    { malha: cilindro(raio, 0.012, 0), cor: [0.96, 0.95, 0.92, 1], rugosidade: 0.35 },
    { malha: cilindro(raio * 0.72, 0.025, 0.012), cor: [0.85, 0.55, 0.18, 1], rugosidade: 0.8 },
  ]);
}

/**
 * "Foto plana em escala": um disco fino, no diâmetro real, com a foto de cima do
 * prato estampada. Não tem volume, mas mostra o tamanho certo sobre a mesa.
 */
export function pratoComFoto(diametroCm: number, foto: Imagem): Uint8Array {
  const raio = Math.min(Math.max(diametroCm, 5), 200) / 200;
  const altura = 0.006;
  const lateral = cilindro(raio, altura, 0);
  return montarGlb(
    [
      { malha: lateral, cor: [0.96, 0.95, 0.92, 1], rugosidade: 0.4 },
      { malha: tampaComTextura(raio, altura + 0.0005), cor: [1, 1, 1, 1], rugosidade: 0.7, textura: 0 },
    ],
    [foto],
  );
}
