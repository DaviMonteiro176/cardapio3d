"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** POST em JSON que devolve o corpo ou lança Error com a mensagem do servidor. */
export async function enviar<T = unknown>(url: string, corpo: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((dados as { erro?: string }).erro ?? "Não foi possível concluir.");
  return dados as T;
}

/**
 * Busca a URL de tempos em tempos e guarda o último resultado.
 * Avisa quando a conexão cai, para a cozinha não ficar sem saber.
 */
export function useConsultaPeriodica<T>(url: string, intervaloMs = 4000) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [semConexao, setSemConexao] = useState(false);
  const ativo = useRef(true);

  const atualizar = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const corpo = await res.json();
      if (!ativo.current) return;
      setSemConexao(false);
      if (!res.ok) {
        setErro(corpo.erro ?? "Erro ao carregar.");
        return;
      }
      setErro(null);
      setDados(corpo as T);
    } catch {
      if (ativo.current) setSemConexao(true);
    }
  }, [url]);

  useEffect(() => {
    ativo.current = true;
    atualizar();
    const id = setInterval(atualizar, intervaloMs);
    const aoVoltar = () => document.visibilityState === "visible" && atualizar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      ativo.current = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [atualizar, intervaloMs]);

  return { dados, erro, semConexao, atualizar };
}

export function tempoDesde(iso: string, agora = Date.now()): string {
  const min = Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}

let contextoAudio: AudioContext | null = null;

/**
 * Bipe curto com a Web Audio API (sem arquivo de som).
 * Usa um único AudioContext: o navegador limita quantos podem existir, e criar
 * um por bipe fazia o som parar depois de alguns pedidos.
 */
/** Se o navegador já deixa tocar som nesta página (depois de um toque na tela). */
export function somLiberado(): boolean {
  return contextoAudio?.state === "running";
}

/** Cria ou retoma o contexto de som. Dentro de um toque na tela, isso libera o som da página. */
export function liberarSom(): AudioContext | null {
  try {
    if (!contextoAudio) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      contextoAudio = new Ctx();
    }
    if (contextoAudio.state === "suspended") void contextoAudio.resume();
    return contextoAudio;
  } catch {
    return null;
  }
}

export function bipe() {
  try {
    const ctx = liberarSom();
    if (!ctx) throw new Error("sem som");
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.frequency.value = 880;
    ganho.gain.value = 0.15;
    osc.connect(ganho).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => {
      osc.disconnect();
      ganho.disconnect();
    };
  } catch {
    // Sem som disponível; a tela ainda mostra o aviso.
  }
  try {
    navigator.vibrate?.(200);
  } catch {
    // Sem vibração.
  }
}

export const NOMES_STATUS: Record<string, string> = {
  aguardando_aprovacao: "Aguardando o garçom",
  recebido: "Recebido",
  preparando: "Em preparo",
  pronto: "Pronto",
  entregue: "Entregue",
  recusado: "Recusado",
};
