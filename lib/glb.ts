/**
 * Gerador de GLB (glTF 2.0 binário) sem dependências.
 *
 * Serve para o prato de demonstração: um prato raso com a comida por cima, no
 * diâmetro real, em metros. Assim dá para testar o "Ver na mesa" sem modelar nada.
 * A mesma base vai servir para a "foto plana em escala" (ROADMAP).
 */

type Malha = { posicoes: number[]; normais: number[]; indices: number[] };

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

type Parte = { malha: Malha; cor: [number, number, number, number]; rugosidade: number };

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
export function montarGlb(partes: Parte[]): Uint8Array {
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

    materials.push({
      pbrMetallicRoughness: { baseColorFactor: p.cor, metallicFactor: 0, roughnessFactor: p.rugosidade },
    });
    primitives.push({ attributes: { POSITION: aPos, NORMAL: aNor }, indices: aIdx, material: materials.length - 1 });
  }

  const json = {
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
