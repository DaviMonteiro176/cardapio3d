"use client";

import { useState } from "react";
import { enviar } from "../cliente-api";

/** Executa uma ação da equipe e depois atualiza o painel. */
export function usarAcao(slug: string, depois: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function agir(corpo: Record<string, unknown>) {
    setOcupado(true);
    setErro(null);
    try {
      const r = await enviar(`/api/equipe/${slug}/acao`, corpo);
      depois();
      return r;
    } catch (e) {
      setErro((e as Error).message);
      return null;
    } finally {
      setOcupado(false);
    }
  }

  return { agir, ocupado, erro };
}
