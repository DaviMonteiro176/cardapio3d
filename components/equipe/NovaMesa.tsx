"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { enviar } from "../cliente-api";

export default function NovaMesa({ slug }: { slug: string }) {
  const router = useRouter();
  const [numero, setNumero] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      await enviar(`/api/equipe/${slug}/acao`, { acao: "criar_mesa", numero: Number(numero) });
      setNumero("");
      router.refresh();
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  return (
    <form onSubmit={criar} style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <input
        type="number"
        min={1}
        required
        placeholder="Nº da mesa"
        value={numero}
        onChange={(e) => setNumero(e.target.value)}
        style={{ width: 140 }}
      />
      <button type="submit">Adicionar mesa</button>
      {erro && <span className="erro pequeno">{erro}</span>}
    </form>
  );
}
