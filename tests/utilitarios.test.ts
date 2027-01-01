import { describe, expect, it } from "vitest";
import { dividirConta, formatarReais, lerPreco, taxaServico } from "@/lib/dinheiro";
import { conferirPin, criarTokenEquipe, hashPin, lerTokenEquipe } from "@/lib/auth";
import { mesaParada, minutosDesde } from "@/lib/tempo";
import { acertoDeLogin, falhaDeLogin, loginBloqueado, MAX_POR_ENDERECO, MAX_POR_RESTAURANTE } from "@/lib/limite";

describe("dinheiro", () => {
  it("formata em reais", () => {
    expect(formatarReais(3250)).toBe("R$ 32,50");
    expect(formatarReais(5)).toBe("R$ 0,05");
    expect(formatarReais(123456789)).toBe("R$ 1.234.567,89");
  });

  it("calcula 10% de serviço arredondado", () => {
    expect(taxaServico(16300)).toBe(1630);
    expect(taxaServico(1005)).toBe(101);
  });

  it("divide a conta sem perder centavos", () => {
    const partes = dividirConta(10000, 3);
    expect(partes).toEqual([3334, 3333, 3333]);
    expect(partes.reduce((a, b) => a + b, 0)).toBe(10000);
    expect(dividirConta(500, 0)).toEqual([500]);
  });
});

describe("preço digitado pelo dono", () => {
  it("entende vírgula, ponto e milhar", () => {
    expect(lerPreco("32,50")).toBe(3250);
    expect(lerPreco("32.50")).toBe(3250);
    expect(lerPreco("R$ 1.032,50")).toBe(103250);
    expect(lerPreco("7")).toBe(700);
  });

  it("recusa texto e mais de dois decimais", () => {
    expect(lerPreco("abc")).toBeNull();
    expect(lerPreco("1,234")).toBeNull();
    expect(lerPreco("")).toBeNull();
    expect(lerPreco("-5")).toBeNull();
  });
});

describe("login da equipe", () => {
  it("confere o PIN guardado com sal", () => {
    const guardado = hashPin("1234");
    expect(conferirPin("1234", guardado)).toBe(true);
    expect(conferirPin("4321", guardado)).toBe(false);
    expect(hashPin("1234")).not.toBe(guardado);
    expect(conferirPin("1234", "lixo")).toBe(false);
  });

  it("aceita token válido e recusa adulterado ou vencido", () => {
    const agora = Date.now();
    const token = criarTokenEquipe(7, "garcom", agora);
    expect(lerTokenEquipe(token, agora)).toEqual({ restauranteId: 7, papel: "garcom", emitidoEm: agora });
    expect(lerTokenEquipe(token.replace(/^7\./, "8."), agora)).toBeNull();
    // Trocar o papel no cookie quebra a assinatura.
    expect(lerTokenEquipe(token.replace(".garcom.", ".dono."), agora)).toBeNull();
    expect(lerTokenEquipe(token, agora + 1000 * 60 * 60 * 17)).toBeNull();
    expect(lerTokenEquipe(undefined)).toBeNull();
    expect(lerTokenEquipe("a.b")).toBeNull();
  });
});

describe("mesa parada", () => {
  const agora = Date.parse("2026-12-30T00:00:00Z");
  const haMinutos = (m: number) => new Date(agora - m * 60000).toISOString();

  it("avisa depois de 60 minutos sem pedido", () => {
    expect(mesaParada(haMinutos(59), false, agora)).toBe(false);
    expect(mesaParada(haMinutos(60), false, agora)).toBe(true);
    expect(mesaParada(haMinutos(180), false, agora)).toBe(true);
  });

  it("não avisa mesa que já pediu a conta nem mesa sem pedido", () => {
    expect(mesaParada(haMinutos(180), true, agora)).toBe(false);
    expect(mesaParada(null, false, agora)).toBe(false);
  });

  it("minutos nunca negativos", () => {
    expect(minutosDesde(new Date(agora + 60000), agora)).toBe(0);
    expect(minutosDesde(haMinutos(5), agora)).toBe(5);
  });
});

describe("limite de tentativas de login (no banco)", async () => {
  const { criarBancoEmMemoria } = await import("@/lib/db");
  const agora = Date.parse("2026-12-30T03:00:00Z");

  it("bloqueia o endereço depois de 5 erros e libera depois de 5 minutos", async () => {
    const db = await criarBancoEmMemoria();
    for (let i = 0; i < MAX_POR_ENDERECO; i++) await falhaDeLogin(db, "r1", "1.1.1.1", agora);
    expect(await loginBloqueado(db, "r1", "1.1.1.1", agora)).toBe(true);
    expect(await loginBloqueado(db, "r1", "2.2.2.2", agora)).toBe(false);
    expect(await loginBloqueado(db, "r2", "1.1.1.1", agora)).toBe(false);
    expect(await loginBloqueado(db, "r1", "1.1.1.1", agora + 5 * 60 * 1000 + 1)).toBe(false);
    // Depois da janela, um erro novo recomeça a contagem do zero.
    await falhaDeLogin(db, "r1", "1.1.1.1", agora + 6 * 60 * 1000);
    expect(await loginBloqueado(db, "r1", "1.1.1.1", agora + 6 * 60 * 1000)).toBe(false);
  });

  it("bloqueia o restaurante quando os erros vêm de muitos endereços", async () => {
    const db = await criarBancoEmMemoria();
    for (let i = 0; i < MAX_POR_RESTAURANTE; i++) await falhaDeLogin(db, "r3", `10.0.0.${i}`, agora);
    expect(await loginBloqueado(db, "r3", "10.0.1.1", agora)).toBe(true);
  });

  it("acerto limpa o endereço, mas não o total do restaurante", async () => {
    const db = await criarBancoEmMemoria();
    for (let i = 0; i < MAX_POR_ENDERECO; i++) await falhaDeLogin(db, "r4", "3.3.3.3", agora);
    await acertoDeLogin(db, "r4", "3.3.3.3");
    expect(await loginBloqueado(db, "r4", "3.3.3.3", agora)).toBe(false);
    const [total] = await db.query<{ falhas: number }>("SELECT falhas FROM tentativas_login WHERE chave = 'r4|*'");
    expect(total.falhas).toBe(MAX_POR_ENDERECO);
  });

  it("vale para dois servidores que usam o mesmo banco", async () => {
    const db = await criarBancoEmMemoria();
    // Cada erro "cai" num servidor diferente, mas o banco é um só.
    for (let i = 0; i < MAX_POR_ENDERECO; i++) await falhaDeLogin(db, "r5", "4.4.4.4", agora + i);
    expect(await loginBloqueado(db, "r5", "4.4.4.4", agora + 10)).toBe(true);
  });
});

describe("lerJson com teto de tamanho", async () => {
  const { lerJson } = await import("@/lib/servidor");

  function emPartes(texto: string): Request {
    // Sem Content-Length: o corpo chega em pedaços, como num envio em partes.
    const bytes = new TextEncoder().encode(texto);
    const corpo = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 1000) c.enqueue(bytes.slice(i, i + 1000));
        c.close();
      },
    });
    return new Request("http://x/", { method: "POST", body: corpo, duplex: "half" } as RequestInit);
  }

  it("lê um JSON normal", async () => {
    expect(await lerJson(emPartes('{"a":1}'))).toEqual({ a: 1 });
  });

  it("recusa corpo grande mesmo sem Content-Length", async () => {
    await expect(lerJson(emPartes(JSON.stringify({ x: "a".repeat(70_000) })))).rejects.toMatchObject({ status: 413 });
  });

  it("recusa Content-Length acima do teto e JSON quebrado", async () => {
    const grande = new Request("http://x/", { method: "POST", body: "{}", headers: { "content-length": "999999" } });
    await expect(lerJson(grande)).rejects.toMatchObject({ status: 413 });
    await expect(lerJson(emPartes("{quebrado"))).rejects.toMatchObject({ status: 400 });
  });
});

describe("Tab dentro da folha aberta", async () => {
  const { proximoFoco } = await import("@/components/Folha");

  it("anda para a frente e para trás, dando a volta nas pontas", () => {
    expect(proximoFoco(3, 0, false)).toBe(1);
    expect(proximoFoco(3, 2, false)).toBe(0);
    expect(proximoFoco(3, 0, true)).toBe(2);
    expect(proximoFoco(3, 1, true)).toBe(0);
  });

  it("do foco na própria folha vai para o primeiro (ou o último com Shift)", () => {
    expect(proximoFoco(4, -1, false)).toBe(0);
    expect(proximoFoco(4, -1, true)).toBe(3);
    expect(proximoFoco(0, -1, false)).toBe(-1);
  });
});

describe("esquema com trava", async () => {
  const { aplicarEsquema, criarBancoEmMemoria } = await import("@/lib/db");

  it("pode rodar de novo (e duas vezes ao mesmo tempo) sem erro e sem duplicar a demonstração", async () => {
    const db = await criarBancoEmMemoria();
    await Promise.all([aplicarEsquema(db, true), aplicarEsquema(db, true)]);
    await aplicarEsquema(db, true);
    expect(await db.query("SELECT id FROM restaurantes")).toHaveLength(1);
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM adicionais"))[0].n).toBe(3);
  });
});

describe("endereço do cliente para o limite de login", async () => {
  const { enderecoDoCliente } = await import("@/lib/endereco");
  const h = (o: Record<string, string>) => new Headers(o);

  it("na Vercel, confia no cabeçalho que a Vercel escreve", () => {
    const vercel = { VERCEL: "1" };
    expect(enderecoDoCliente(h({ "x-vercel-forwarded-for": "200.1.1.1", "x-forwarded-for": "9.9.9.9" }), vercel)).toBe("200.1.1.1");
    expect(enderecoDoCliente(h({ "x-forwarded-for": "200.1.1.1" }), vercel)).toBe("200.1.1.1");
  });

  it("fora da Vercel, usa o endereço que o proxy acrescentou, não o que o cliente inventou", () => {
    // O cliente manda "1.2.3.4" e o nginx acrescenta o endereço real no fim.
    expect(enderecoDoCliente(h({ "x-forwarded-for": "1.2.3.4, 200.2.2.2" }), {})).toBe("200.2.2.2");
    expect(enderecoDoCliente(h({ "x-real-ip": "200.3.3.3" }), {})).toBe("200.3.3.3");
    expect(enderecoDoCliente(h({}), {})).toBe("local");
    // Cabeçalho enorme não vira chave enorme no banco.
    expect(enderecoDoCliente(h({ "x-forwarded-for": "x".repeat(500) }), {}).length).toBe(64);
  });
});
