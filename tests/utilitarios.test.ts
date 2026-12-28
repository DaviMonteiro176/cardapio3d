import { describe, expect, it } from "vitest";
import { dividirConta, formatarReais, lerPreco, taxaServico } from "@/lib/dinheiro";
import { conferirPin, criarTokenEquipe, hashPin, lerTokenEquipe } from "@/lib/auth";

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
    const token = criarTokenEquipe(7, agora);
    expect(lerTokenEquipe(token, agora)).toBe(7);
    expect(lerTokenEquipe(token.replace(/^7\./, "8."), agora)).toBeNull();
    expect(lerTokenEquipe(token, agora + 1000 * 60 * 60 * 17)).toBeNull();
    expect(lerTokenEquipe(undefined)).toBeNull();
    expect(lerTokenEquipe("a.b")).toBeNull();
  });
});
