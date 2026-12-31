"use client";

import { useEffect, useState } from "react";

type Trava = { release: () => Promise<void>; addEventListener: (e: "release", f: () => void) => void };
type ComTrava = Navigator & { wakeLock?: { request: (tipo: "screen") => Promise<Trava> } };

/**
 * Mantém a tela do tablet da cozinha acesa enquanto o painel está aberto, para
 * ninguém precisar tocar nela com a mão suja. O navegador solta a trava quando a
 * aba some; ela volta sozinha quando a aba aparece de novo.
 */
export default function ManterTelaAcesa() {
  const [estado, setEstado] = useState<"acesa" | "sem_suporte" | "solta">("solta");

  useEffect(() => {
    const nav = navigator as ComTrava;
    if (!nav.wakeLock) {
      setEstado("sem_suporte");
      return;
    }
    let trava: Trava | null = null;
    let ativo = true;
    const pedir = async () => {
      if (document.visibilityState !== "visible" || trava) return;
      try {
        trava = await nav.wakeLock!.request("screen");
        if (!ativo) return void trava.release();
        setEstado("acesa");
        trava.addEventListener("release", () => {
          trava = null;
          if (ativo) setEstado("solta");
        });
      } catch {
        // Bateria fraca ou navegador recusou: segue sem a trava.
        setEstado("solta");
      }
    };
    void pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", pedir);
      void trava?.release();
    };
  }, []);

  if (estado === "acesa") return <span className="selo ok pequeno">Tela fica acesa</span>;
  if (estado === "sem_suporte") return <span className="suave pequeno">Este navegador não mantém a tela acesa; ajuste o tempo de bloqueio do tablet.</span>;
  return null;
}
