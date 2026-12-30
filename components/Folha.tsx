"use client";

import { useEffect, useRef, type ReactNode } from "react";

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Para onde o Tab leva dentro da folha. `atual` é -1 quando o foco está fora dos
 * elementos focáveis (por exemplo, na própria folha). Dá a volta nas pontas.
 */
export function proximoFoco(total: number, atual: number, voltar: boolean): number {
  if (total <= 0) return -1;
  if (atual < 0) return voltar ? total - 1 : 0;
  return voltar ? (atual - 1 + total) % total : (atual + 1) % total;
}

/**
 * Folha que sobe de baixo (detalhe do prato, carrinho). Para quem usa teclado ou
 * leitor de tela: o foco entra na folha ao abrir, o Tab não sai dela, Esc fecha,
 * e ao fechar o foco volta para o botão que abriu.
 */
export default function Folha({
  rotulo,
  aoFechar,
  children,
}: {
  rotulo: string;
  aoFechar: () => void;
  children: ReactNode;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const el = caixa.current;
    el?.focus();
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        fechar.current();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const itens = [...el.querySelectorAll<HTMLElement>(FOCAVEIS)];
      const destino = proximoFoco(itens.length, itens.indexOf(document.activeElement as HTMLElement), e.shiftKey);
      e.preventDefault();
      (destino >= 0 ? itens[destino] : el).focus();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.body.style.overflow = rolagem;
      if (antes && document.contains(antes)) antes.focus();
    };
  }, []);

  return (
    <div className="folha-fundo" onClick={() => fechar.current()}>
      <div
        ref={caixa}
        className="folha"
        role="dialog"
        aria-modal="true"
        aria-label={rotulo}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
