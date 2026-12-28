"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { enviar } from "../cliente-api";

export default function LoginEquipe({ slug }: { slug: string }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await enviar(`/api/equipe/${slug}/login`, { pin });
      router.refresh();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={entrar} className="cartao lista" style={{ maxWidth: 360 }}>
      <label htmlFor="pin">PIN da equipe</label>
      <input
        id="pin"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        value={pin}
        onChange={(e) => setPin(e.target.value)}
        required
      />
      {erro && <p className="erro" style={{ margin: 0 }}>{erro}</p>}
      <button className="primario" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
