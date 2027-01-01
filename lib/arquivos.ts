/**
 * Arquivos enviados pelo restaurante (por enquanto, fotos dos pratos).
 *
 * Guarda numa pasta local (UPLOADS_DIR, padrão ./.data/uploads) e serve pela rota
 * /api/arquivos/[nome]. Serve para desenvolvimento e para um servidor com disco.
 * Na Vercel o disco é apagado a cada publicação, então em produção isto deve virar
 * o Supabase Storage (item no ROADMAP).
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ErroDeNegocio } from "./erros";

export const TAMANHO_MAXIMO_FOTO = 3 * 1024 * 1024; // 3 MB
export const TAMANHO_MAXIMO_MINIATURA = 300 * 1024; // 300 KB
export const TAMANHO_MAXIMO_MODELO = 15 * 1024 * 1024; // 15 MB
const PREFIXO_URL = "/api/arquivos/";
const NOME_VALIDO = /^[a-f0-9]{24}\.(jpg|png|webp|glb|usdz)$/;

/** O nome tem o formato que o próprio sistema gera (24 letras hexadecimais e a extensão)? */
export function nomeValido(nome: string): boolean {
  return NOME_VALIDO.test(nome);
}

export type TipoImagem = { ext: "jpg" | "png" | "webp"; mime: string };
export type TipoModelo = "glb" | "usdz";
type Extensao = TipoImagem["ext"] | TipoModelo;

export const TIPOS: Record<Extensao, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  glb: "model/gltf-binary",
  usdz: "model/vnd.usdz+zip",
};

/**
 * Confere se os bytes são do tipo de modelo 3D esperado:
 * GLB começa com "glTF" e versão 2; USDZ é um arquivo ZIP.
 */
export function conferirModelo(b: Uint8Array, tipo: TipoModelo): boolean {
  if (tipo === "glb") {
    if (b.length < 20) return false;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return dv.getUint32(0, true) === 0x46546c67 && dv.getUint32(4, true) === 2;
  }
  return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
}

/** Descobre o tipo pelos primeiros bytes do arquivo, não pelo nome nem pelo que o navegador diz. */
export function detectarImagem(b: Uint8Array): TipoImagem | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: TIPOS.jpg };
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) {
    return { ext: "png", mime: TIPOS.png };
  }
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  ) {
    return { ext: "webp", mime: TIPOS.webp };
  }
  return null;
}

export function pastaUploads(): string {
  return process.env.UPLOADS_DIR ?? "./.data/uploads";
}

/** Valida e guarda a imagem. Devolve a URL pública dela. */
export async function guardarImagem(bytes: Uint8Array): Promise<string> {
  if (bytes.length === 0) throw new ErroDeNegocio("O arquivo está vazio.");
  if (bytes.length > TAMANHO_MAXIMO_FOTO) throw new ErroDeNegocio("A foto passa de 3 MB. Envie uma menor.", 413);
  const tipo = detectarImagem(bytes);
  if (!tipo) throw new ErroDeNegocio("Envie a foto em JPG, PNG ou WebP.", 415);
  const nome = `${randomBytes(12).toString("hex")}.${tipo.ext}`;
  await mkdir(pastaUploads(), { recursive: true });
  await writeFile(join(pastaUploads(), nome), bytes);
  return PREFIXO_URL + nome;
}

/** Valida e guarda um modelo 3D. Devolve a URL pública dele. */
export async function guardarModelo(bytes: Uint8Array, tipo: TipoModelo): Promise<string> {
  if (bytes.length === 0) throw new ErroDeNegocio("O arquivo está vazio.");
  if (bytes.length > TAMANHO_MAXIMO_MODELO) throw new ErroDeNegocio("O modelo passa de 15 MB. Reduza a textura ou os polígonos.", 413);
  if (!conferirModelo(bytes, tipo)) {
    throw new ErroDeNegocio(tipo === "glb" ? "Esse arquivo não é um GLB válido." : "Esse arquivo não é um USDZ válido.", 415);
  }
  const nome = `${randomBytes(12).toString("hex")}.${tipo}`;
  await mkdir(pastaUploads(), { recursive: true });
  await writeFile(join(pastaUploads(), nome), bytes);
  return PREFIXO_URL + nome;
}

/** Nome do arquivo local a partir da URL, ou null se a URL não for de um arquivo nosso. */
export function nomeLocal(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(PREFIXO_URL)) return null;
  const nome = url.slice(PREFIXO_URL.length);
  return NOME_VALIDO.test(nome) ? nome : null;
}

/** Apaga o arquivo local da URL, se for nosso. Falha em silêncio: o arquivo pode já não existir. */
export async function apagarArquivo(url: string | null | undefined): Promise<void> {
  const nome = nomeLocal(url);
  if (!nome) return;
  await unlink(join(pastaUploads(), nome)).catch(() => undefined);
}

/** Lê um arquivo para servir. Só aceita nomes no formato que nós mesmos geramos. */
export async function lerArquivo(nome: string): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!NOME_VALIDO.test(nome)) return null;
  const ext = nome.split(".").pop() as Extensao;
  try {
    const bytes = await readFile(join(pastaUploads(), nome));
    return { bytes, mime: TIPOS[ext] };
  } catch {
    return null;
  }
}
