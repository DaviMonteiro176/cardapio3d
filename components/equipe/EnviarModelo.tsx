"use client";

import { useRef, useState } from "react";

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Envio do modelo 3D de um prato: GLB (Android e navegador) e, se houver, USDZ (iPhone).
 * Sem USDZ, o iPhone usa uma versão gerada na hora a partir do GLB.
 */
export default function EnviarModelo({
  slug,
  pratoId,
  glb,
  usdz,
  aoMudar,
  aoRemover,
}: {
  slug: string;
  pratoId: number;
  glb: string | null;
  usdz: string | null;
  aoMudar: () => void;
  aoRemover: () => void;
}) {
  const entradaGlb = useRef<HTMLInputElement>(null);
  const entradaUsdz = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(tipo: "glb" | "usdz", arquivo: File) {
    setErro(null);
    if (arquivo.size > MAX_BYTES) {
      setErro("O modelo passa de 15 MB.");
      return;
    }
    setEnviando(tipo);
    try {
      const form = new FormData();
      form.append("pratoId", String(pratoId));
      form.append("tipo", tipo);
      form.append("arquivo", arquivo);
      const res = await fetch(`/api/equipe/${slug}/modelo`, { method: "POST", body: form });
      const corpo = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(corpo.erro ?? "Não foi possível enviar o modelo.");
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(null);
      if (entradaGlb.current) entradaGlb.current.value = "";
      if (entradaUsdz.current) entradaUsdz.current.value = "";
    }
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
      <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
        <input ref={entradaGlb} type="file" accept=".glb,model/gltf-binary" hidden onChange={(e) => e.target.files?.[0] && enviar("glb", e.target.files[0])} />
        <input ref={entradaUsdz} type="file" accept=".usdz,model/vnd.usdz+zip" hidden onChange={(e) => e.target.files?.[0] && enviar("usdz", e.target.files[0])} />
        <button type="button" disabled={enviando !== null} onClick={() => entradaGlb.current?.click()}>
          {enviando === "glb" ? "Enviando…" : glb ? "Trocar 3D (GLB)" : "Pôr 3D (GLB)"}
        </button>
        {glb && (
          <button type="button" disabled={enviando !== null} onClick={() => entradaUsdz.current?.click()}>
            {enviando === "usdz" ? "Enviando…" : usdz ? "Trocar USDZ" : "Pôr USDZ (iPhone)"}
          </button>
        )}
        {glb && !enviando && (
          <button type="button" className="perigo" onClick={aoRemover} aria-label="Remover o modelo 3D">
            Tirar 3D
          </button>
        )}
      </span>
      {erro && <span className="erro pequeno">{erro}</span>}
    </span>
  );
}
