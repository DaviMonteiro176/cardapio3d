"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { enviar } from "../cliente-api";

const OPCOES: [number, string][] = [
  [0, "nunca (aviso desligado)"],
  [30, "30 minutos"],
  [45, "45 minutos"],
  [60, "1 hora"],
  [90, "1 hora e meia"],
  [120, "2 horas"],
  [180, "3 horas"],
];

/** O dono escolhe depois de quanto tempo sem pedido a mesa aparece como parada. */
export default function ConfigMesaParada({ slug, minutos }: { slug: string; minutos: number }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <label className="pequeno" style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      Avisar mesa sem pedido há
      <select
        value={minutos}
        style={{ width: "auto" }}
        onChange={async (e) => {
          setErro(null);
          try {
            await enviar(`/api/equipe/${slug}/acao`, { acao: "definir_mesa_parada", minutos: Number(e.target.value) });
            router.refresh();
          } catch (err) {
            setErro((err as Error).message);
          }
        }}
      >
        {OPCOES.map(([m, rotulo]) => (
          <option key={m} value={m}>
            {rotulo}
          </option>
        ))}
      </select>
      {erro && <span className="erro">{erro}</span>}
    </label>
  );
}
