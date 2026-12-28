"use client";

import { useEffect, useState } from "react";

type Props = {
  nome: string;
  glb: string;
  usdz?: string | null;
};

/**
 * Prato em 3D com o botão "Ver na mesa".
 * - iPhone: abre o AR Quick Look com o arquivo USDZ.
 * - Android: abre a realidade aumentada do Chrome (WebXR) ou o Scene Viewer.
 * - Sem suporte: o botão some, e o cliente ainda gira o prato na tela.
 * `ar-scale="fixed"` impede o cliente de mudar o tamanho: o prato aparece em escala real.
 * O componente (com o three.js) só é baixado quando o cliente abre um prato com 3D.
 */
export default function VerNaMesa({ nome, glb, usdz }: Props) {
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    let vivo = true;
    import("@google/model-viewer")
      .then(() => vivo && setCarregado(true))
      .catch(() => vivo && setCarregado(false));
    return () => {
      vivo = false;
    };
  }, []);

  if (!carregado) return <div className="cartao suave pequeno">Carregando o prato em 3D…</div>;

  return (
    <model-viewer
      src={glb}
      ios-src={usdz ?? undefined}
      alt={`${nome} em 3D`}
      ar
      ar-modes="webxr scene-viewer quick-look"
      ar-scale="fixed"
      ar-placement="floor"
      camera-controls
      touch-action="pan-y"
      shadow-intensity="1"
    >
      <button slot="ar-button" className="primario" style={{ position: "absolute", bottom: 12, left: 12, right: 12 }}>
        Ver na mesa
      </button>
    </model-viewer>
  );
}
