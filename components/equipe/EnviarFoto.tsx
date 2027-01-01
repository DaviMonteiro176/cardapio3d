"use client";

import { useRef, useState } from "react";
import { LADO_MINIATURA, reduzirFoto } from "./reduzirFoto";

const MAX_BYTES = 3 * 1024 * 1024;

/** Botão para enviar ou trocar a foto de um prato, com miniatura. */
export default function EnviarFoto({
  slug,
  pratoId,
  fotoUrl,
  aoMudar,
  aoRemover,
}: {
  slug: string;
  pratoId: number;
  fotoUrl: string | null;
  aoMudar: () => void;
  aoRemover: () => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(original: File) {
    setErro(null);
    setEnviando(true);
    try {
      // Reduz antes de conferir o tamanho: a foto de 5 MB do celular vira umas centenas de KB.
      const arquivo = await reduzirFoto(original);
      if (arquivo.size > MAX_BYTES) throw new Error("A foto passa de 3 MB mesmo depois de reduzida. Envie uma menor.");
      const form = new FormData();
      form.append("pratoId", String(pratoId));
      form.append("foto", arquivo);
      // Miniatura para a lista do cardápio. Se o navegador não reduzir (volta o mesmo arquivo), vai sem.
      const miniatura = await reduzirFoto(original, LADO_MINIATURA);
      if (miniatura !== original && miniatura.size <= 300 * 1024) form.append("miniatura", miniatura);
      const res = await fetch(`/api/equipe/${slug}/foto`, { method: "POST", body: form });
      const corpo = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(corpo.erro ?? "Não foi possível enviar a foto.");
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
        {fotoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fotoUrl} alt="" width={44} height={44} style={{ objectFit: "cover", borderRadius: 8 }} />
        )}
        <input
          ref={entrada}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => e.target.files?.[0] && enviar(e.target.files[0])}
        />
        <button type="button" disabled={enviando} onClick={() => entrada.current?.click()}>
          {enviando ? "Enviando…" : fotoUrl ? "Trocar foto" : "Pôr foto"}
        </button>
        {fotoUrl && !enviando && (
          <button type="button" className="perigo" onClick={aoRemover} aria-label="Remover a foto">
            Remover
          </button>
        )}
      </span>
      {erro && <span className="erro pequeno">{erro}</span>}
    </span>
  );
}
