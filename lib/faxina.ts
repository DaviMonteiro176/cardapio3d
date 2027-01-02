/**
 * Faxina da pasta de arquivos: apaga fotos e modelos 3D que nenhum prato usa mais.
 * Sobram arquivos assim quando o servidor cai no meio de uma troca, ou de versões
 * antigas do sistema. Só apaga o que tem mais de uma hora, para não pegar um envio
 * que está acontecendo agora (o arquivo é gravado antes de o prato apontar para ele).
 */
import { readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { Db } from "./db";
import { nomeLocal, nomeValido, pastaUploads } from "./arquivos";

export const IDADE_MINIMA_MS = 60 * 60 * 1000;

export async function faxinaArquivos(db: Db, agora = Date.now(), idadeMinima = IDADE_MINIMA_MS) {
  let nomes: string[];
  try {
    nomes = await readdir(pastaUploads());
  } catch {
    return { apagados: 0, em_uso: 0, recentes: 0 };
  }
  // Todos os restaurantes: a pasta é uma só.
  const usados = await db.query<{ url: string }>(
    `SELECT unnest(ARRAY[foto_url, miniatura_url, modelo_glb_url, modelo_usdz_url]) AS url FROM pratos`,
  );
  const emUso = new Set(usados.map((u) => nomeLocal(u.url)).filter((n): n is string => n !== null));
  let apagados = 0;
  let recentes = 0;
  for (const nome of nomes) {
    // Só mexe em arquivos com o nome que o próprio sistema gera.
    if (!nomeValido(nome) || emUso.has(nome)) continue;
    const caminho = join(pastaUploads(), nome);
    const info = await stat(caminho).catch(() => null);
    if (!info) continue;
    if (agora - info.mtimeMs < idadeMinima) {
      recentes++;
      continue;
    }
    await unlink(caminho).catch(() => undefined);
    apagados++;
  }
  return { apagados, em_uso: emUso.size, recentes };
}

/** De quanto em quanto tempo a faxina roda sozinha. */
export const INTERVALO_FAXINA_MS = 24 * 60 * 60 * 1000;
let ultimaFaxina = 0;

/**
 * Faxina automática: roda depois de um envio de foto ou modelo, no máximo uma vez por dia
 * em cada servidor. Guarda a hora na memória do processo; se o servidor reinicia, a próxima
 * roda no primeiro envio, o que é inofensivo (só apaga o que tem mais de uma hora e nenhum
 * prato usa). Nunca lança erro: a faxina não pode atrapalhar o envio que a chamou.
 */
export async function faxinaDeTempoEmTempo(db: Db, agora = Date.now()) {
  if (agora - ultimaFaxina < INTERVALO_FAXINA_MS) return null;
  ultimaFaxina = agora;
  try {
    return await faxinaArquivos(db, agora);
  } catch {
    return null;
  }
}

/** Só para os testes: esquece quando foi a última faxina. */
export function esquecerUltimaFaxina() {
  ultimaFaxina = 0;
}
