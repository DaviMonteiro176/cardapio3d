"use client";

import { useEffect, useState } from "react";
import { bipe, liberarSom, somLiberado } from "../cliente-api";

/**
 * O navegador só toca som depois de um toque na página. Sem isso, a cozinha não
 * ouve o bipe do primeiro pedido. Este botão faz o toque e testa o som.
 */
export default function LigarSom() {
  const [ligado, setLigado] = useState(false);

  useEffect(() => {
    // Um toque em qualquer lugar da tela também libera o som, sem bipar.
    const aoTocar = () => {
      liberarSom();
      window.setTimeout(() => setLigado(somLiberado()), 300);
    };
    document.addEventListener("pointerdown", aoTocar);
    // O navegador pode suspender o som de novo (aba em segundo plano): o botão volta.
    const id = window.setInterval(() => setLigado(somLiberado()), 3000);
    return () => {
      document.removeEventListener("pointerdown", aoTocar);
      window.clearInterval(id);
    };
  }, []);

  if (ligado) return <span className="selo ok pequeno">Som ligado</span>;
  return (
    <button
      type="button"
      className="primario"
      onClick={() => {
        bipe();
        window.setTimeout(() => setLigado(somLiberado()), 300);
      }}
    >
      Ligar o som dos avisos
    </button>
  );
}
