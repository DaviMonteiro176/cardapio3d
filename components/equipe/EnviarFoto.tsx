"use client";

import { useRef, useState } from "react";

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

  async function enviar(arquivo: File) {
    setErro(null);
    if (arquivo.size > MAX_BYTES) {
      setErro("A foto passa de 3 MB. Envie uma menor.");
      return;
    }
    setEnviando(true);
    try {
      const form = new FormData();
      form.append("pratoId", String(pratoId));
      form.append("foto", arquivo);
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
          accept="image/jpeg,image/png,image/webp"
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
