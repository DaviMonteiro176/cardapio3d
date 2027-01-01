/**
 * Reduz a foto no navegador antes de enviar: lado maior de até 1600 px, em JPG.
 * Foto de celular passa de 3 MB e chega a 4000 px; o cardápio no 4G não precisa disso.
 * Também converte WebP e HEIC (quando o navegador abre) para JPG, que a foto plana
 * em escala aceita.
 */
export const LADO_MAXIMO = 1600;
const QUALIDADE = 0.85;

/** Tamanho final mantendo a proporção. Não aumenta foto pequena. */
export function tamanhoReduzido(largura: number, altura: number, maximo = LADO_MAXIMO): { largura: number; altura: number } {
  if (!(largura > 0) || !(altura > 0)) return { largura: 0, altura: 0 };
  const fator = Math.min(1, maximo / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * fator)), altura: Math.max(1, Math.round(altura * fator)) };
}

/** Vale a pena reduzir? Foto pequena em JPG ou PNG vai como está. */
export function precisaReduzir(tipo: string, bytes: number, largura: number, altura: number, maximo = LADO_MAXIMO): boolean {
  if (tipo !== "image/jpeg" && tipo !== "image/png") return true;
  return bytes > 1024 * 1024 || Math.max(largura, altura) > maximo;
}

/** Lado maior da miniatura usada na lista do cardápio (tela de celular com densidade 2x). */
export const LADO_MINIATURA = 480;

/**
 * Devolve o arquivo reduzido, ou o original se o navegador não conseguir abrir a
 * imagem (aí o servidor decide). Respeita a rotação da foto do celular.
 */
export async function reduzirFoto(arquivo: File, maximo = LADO_MAXIMO): Promise<File> {
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  } catch {
    return arquivo;
  }
  try {
    if (!precisaReduzir(arquivo.type, arquivo.size, imagem.width, imagem.height, maximo)) return arquivo;
    const { largura, altura } = tamanhoReduzido(imagem.width, imagem.height, maximo);
    const tela = document.createElement("canvas");
    tela.width = largura;
    tela.height = altura;
    const ctx = tela.getContext("2d");
    if (!ctx) return arquivo;
    // Fundo branco: PNG com transparência viraria preto no JPG.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(imagem, 0, 0, largura, altura);
    const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", QUALIDADE));
    if (!blob) return arquivo;
    const nome = arquivo.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nome, { type: "image/jpeg" });
  } finally {
    imagem.close();
  }
}
