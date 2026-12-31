/**
 * Mede um modelo GLB: largura, profundidade e altura em centímetros, na escala em
 * que o celular vai mostrar (o glTF usa metros). Serve para pegar o modelo fora de
 * escala, por exemplo feito em centímetros, que apareceria 100 vezes maior na mesa.
 *
 * Usa o min/max que o glTF exige em todo atributo POSITION e aplica as transformações
 * dos nós (matriz ou translação, rotação e escala). Não lê a geometria em si.
 */
type Mat = number[]; // 4x4, coluna por coluna, como no glTF

type No = {
  children?: number[];
  mesh?: number;
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
};

type Gltf = {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: No[];
  meshes?: { primitives?: { attributes?: { POSITION?: number } }[] }[];
  accessors?: { min?: number[]; max?: number[] }[];
};

export type Medida = { largura_cm: number; profundidade_cm: number; altura_cm: number };

const IDENTIDADE: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiplicar(a: Mat, b: Mat): Mat {
  const r = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) r[c * 4 + l] += a[k * 4 + l] * b[c * 4 + k];
  return r;
}

function matrizDoNo(n: No): Mat {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.map(Number);
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  // Rotação do quatérnio, depois escala, depois translação (T * R * S).
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function aplicar(m: Mat, p: number[]): number[] {
  return [0, 1, 2].map((l) => m[l] * p[0] + m[4 + l] * p[1] + m[8 + l] * p[2] + m[12 + l]);
}

/** Lê o bloco JSON de um GLB. Nulo se o arquivo não for um GLB válido. */
export function lerJsonGlb(b: Uint8Array): Gltf | null {
  if (b.byteLength < 20) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) return null;
  const tamanho = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + tamanho > b.byteLength) return null;
  try {
    return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + tamanho))) as Gltf;
  } catch {
    return null;
  }
}

export function medirGlb(b: Uint8Array): Medida | null {
  const g = lerJsonGlb(b);
  if (!g) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let visitas = 0;

  const somarMalha = (indice: number, m: Mat) => {
    for (const prim of g.meshes?.[indice]?.primitives ?? []) {
      const acc = g.accessors?.[prim.attributes?.POSITION ?? -1];
      if (!acc?.min || !acc?.max || acc.min.length < 3 || acc.max.length < 3) continue;
      for (let canto = 0; canto < 8; canto++) {
        const p = [0, 1, 2].map((k) => ((canto >> k) & 1 ? acc.max![k] : acc.min![k]));
        aplicar(m, p).forEach((v, k) => {
          min[k] = Math.min(min[k], v);
          max[k] = Math.max(max[k], v);
        });
      }
    }
  };

  const visitar = (indice: number, pai: Mat, caminho: Set<number>) => {
    const no = g.nodes?.[indice];
    // Arquivo malformado pode ter ciclo ou árvore enorme: para antes de travar o servidor.
    if (!no || caminho.has(indice) || ++visitas > 10_000) return;
    const m = multiplicar(pai, matrizDoNo(no));
    if (typeof no.mesh === "number") somarMalha(no.mesh, m);
    const proximo = new Set(caminho).add(indice);
    for (const filho of no.children ?? []) visitar(filho, m, proximo);
  };

  const cena = g.scenes?.[g.scene ?? 0];
  if (cena?.nodes?.length) for (const raiz of cena.nodes) visitar(raiz, IDENTIDADE, new Set());
  else (g.meshes ?? []).forEach((_, i) => somarMalha(i, IDENTIDADE));

  if (!Number.isFinite(min[0]) || !Number.isFinite(max[0])) return null;
  const cm = (k: number) => Math.round((max[k] - min[k]) * 1000) / 10;
  // glTF: Y é para cima. Largura em X, profundidade em Z.
  return { largura_cm: cm(0), profundidade_cm: cm(2), altura_cm: cm(1) };
}

/** Diâmetro aparente do prato no modelo: o maior lado visto de cima. */
export function diametroDoModelo(m: Medida): number {
  return Math.max(m.largura_cm, m.profundidade_cm);
}

/** O modelo foge do diâmetro cadastrado em mais de 25%? */
export function foraDeEscala(modeloCm: number, cadastradoCm: number | null): boolean {
  if (!cadastradoCm) return false;
  return Math.abs(modeloCm - cadastradoCm) / cadastradoCm > 0.25;
}

/**
 * Devolve uma cópia do GLB com a cena inteira multiplicada por `fator`: põe um nó
 * novo, com essa escala, por cima das raízes da cena. Só o bloco JSON muda; a
 * geometria e as texturas (bloco binário) ficam iguais.
 */
export function reescalarGlb(b: Uint8Array, fator: number): Uint8Array {
  if (!(fator > 0) || !Number.isFinite(fator)) throw new Error("Fator de escala inválido.");
  const g = lerJsonGlb(b) as (Gltf & { scenes?: { nodes?: number[] }[] }) | null;
  if (!g) throw new Error("GLB inválido.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const fimJson = 20 + dv.getUint32(12, true);
  const resto = b.subarray(fimJson); // bloco binário, se houver

  g.nodes = g.nodes ?? [];
  if (!g.scenes?.length) {
    // Sem cena: cria uma com um nó para cada malha, para o fator valer.
    const raizes = (g.meshes ?? []).map((_, mesh) => g.nodes!.push({ mesh }) - 1);
    g.scenes = [{ nodes: raizes }];
    g.scene = 0;
  }
  const cena = g.scenes[g.scene ?? 0] ?? g.scenes[0];
  const novo = g.nodes.push({ children: cena.nodes ?? [], scale: [fator, fator, fator] }) - 1;
  cena.nodes = [novo];

  let texto = JSON.stringify(g);
  // O bloco JSON precisa ter tamanho múltiplo de 4, completado com espaços.
  while (new TextEncoder().encode(texto).byteLength % 4) texto += " ";
  const json = new TextEncoder().encode(texto);
  const saida = new Uint8Array(20 + json.byteLength + resto.byteLength);
  const out = new DataView(saida.buffer);
  out.setUint32(0, 0x46546c67, true);
  out.setUint32(4, 2, true);
  out.setUint32(8, saida.byteLength, true);
  out.setUint32(12, json.byteLength, true);
  out.setUint32(16, 0x4e4f534a, true);
  saida.set(json, 20);
  saida.set(resto, 20 + json.byteLength);
  return saida;
}
