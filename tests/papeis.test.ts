import { beforeEach, describe, expect, it } from "vitest";
import { criarBancoEmMemoria, type Db } from "@/lib/db";
import { PIN_DEMO, semearDemo, SLUG_DEMO } from "@/lib/seed";
import { buscarRestaurantePorSlug, entrarComPin, executarAcao, painelPins, sessaoAindaValida } from "@/lib/equipe";
import { podeFazer, podeVer, pinValido } from "@/lib/papeis";

let db: Db;
let restaurante: Awaited<ReturnType<typeof buscarRestaurantePorSlug>>;

beforeEach(async () => {
  db = await criarBancoEmMemoria();
  await semearDemo(db);
  restaurante = await buscarRestaurantePorSlug(db, SLUG_DEMO);
});

const recarregar = async () => (restaurante = await buscarRestaurantePorSlug(db, SLUG_DEMO));

describe("o que cada papel abre e faz", () => {
  it("cozinha só vê as filas e não fecha conta nem mexe no cardápio", () => {
    expect(podeVer("cozinha", "cozinha")).toBe(true);
    expect(podeVer("cozinha", "bar")).toBe(true);
    expect(podeVer("cozinha", "caixa")).toBe(false);
    expect(podeVer("cozinha", "vendas")).toBe(false);
    expect(podeFazer("cozinha", "avancar_pedido")).toBe(true);
    expect(podeFazer("cozinha", "alternar_prato")).toBe(true);
    expect(podeFazer("cozinha", "fechar_conta")).toBe(false);
    expect(podeFazer("cozinha", "editar_prato")).toBe(false);
  });

  it("garçom aprova e lança, caixa fecha, só o dono mexe em PIN e cardápio", () => {
    expect(podeFazer("garcom", "lancar_pedido")).toBe(true);
    expect(podeFazer("garcom", "fechar_conta")).toBe(false);
    expect(podeFazer("caixa", "fechar_conta")).toBe(true);
    expect(podeFazer("caixa", "aprovar_mesa")).toBe(false);
    for (const papel of ["garcom", "cozinha", "caixa"] as const) {
      expect(podeFazer(papel, "definir_pin")).toBe(false);
      expect(podeFazer(papel, "criar_prato")).toBe(false);
      expect(podeVer(papel, "pins")).toBe(false);
      expect(podeFazer(papel, undefined)).toBe(false);
    }
    expect(podeFazer("dono", "definir_pin")).toBe(true);
    expect(podeVer("dono", "pins")).toBe(true);
  });

  it("PIN novo tem de 6 a 8 números", () => {
    expect(pinValido("123456")).toBe(true);
    expect(pinValido("12345678")).toBe(true);
    expect(pinValido("12345")).toBe(false);
    expect(pinValido("123456789")).toBe(false);
    expect(pinValido("12a456")).toBe(false);
    expect(pinValido(123456)).toBe(false);
  });
});

describe("PINs da equipe", () => {
  it("cada PIN entra no seu papel", async () => {
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "garcom", pin: "111111" });
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "cozinha", pin: "222222" });
    expect(await entrarComPin(db, restaurante, PIN_DEMO)).toBe("dono");
    expect(await entrarComPin(db, restaurante, "111111")).toBe("garcom");
    expect(await entrarComPin(db, restaurante, "222222")).toBe("cozinha");
    expect(await entrarComPin(db, restaurante, "333333")).toBeNull();
    const painel = await painelPins(db, restaurante.id);
    expect(painel.papeis.map((p) => [p.papel, p.tem_pin])).toEqual([
      ["garcom", true],
      ["cozinha", true],
      ["caixa", false],
    ]);
    // O painel nunca devolve o PIN nem o hash.
    expect(JSON.stringify(painel)).not.toMatch(/111111|pin_hash/);
  });

  it("não deixa dois papéis com o mesmo PIN, nem PIN curto", async () => {
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "garcom", pin: "111111" });
    await expect(
      executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "caixa", pin: "111111" }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "dono", pin: "111111" }),
    ).rejects.toMatchObject({ status: 409 });
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "dono", pin: "999999" });
    await expect(
      executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "cozinha", pin: "999999" }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "caixa", pin: "1234" })).rejects.toThrow(/6 a 8/);
    await expect(executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "chefe", pin: "555555" })).rejects.toThrow(/Papel/);
    // O próprio garçom pode trocar para outro PIN.
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "garcom", pin: "121212" });
  });

  it("trocar ou apagar o PIN tira do sistema quem entrou com o antigo", async () => {
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "garcom", pin: "111111" });
    await new Promise((r) => setTimeout(r, 5));
    const login = Date.now();
    expect(await sessaoAindaValida(db, restaurante.id, "garcom", login)).toBe(true);
    // Sem PIN, o papel não entra.
    expect(await sessaoAindaValida(db, restaurante.id, "caixa", login)).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "garcom", pin: "121212" });
    expect(await sessaoAindaValida(db, restaurante.id, "garcom", login)).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    const novoLogin = Date.now();
    expect(await sessaoAindaValida(db, restaurante.id, "garcom", novoLogin)).toBe(true);
    await executarAcao(db, restaurante.id, { acao: "remover_pin", papel: "garcom" });
    expect(await sessaoAindaValida(db, restaurante.id, "garcom", novoLogin)).toBe(false);
    expect(await entrarComPin(db, restaurante, "121212")).toBeNull();
  });

  it("trocar o PIN do dono derruba a sessão antiga do dono", async () => {
    const login = Date.now();
    expect(await sessaoAindaValida(db, restaurante.id, "dono", login)).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    await executarAcao(db, restaurante.id, { acao: "definir_pin", papel: "dono", pin: "987654" });
    expect(await sessaoAindaValida(db, restaurante.id, "dono", login)).toBe(false);
    await recarregar();
    expect(await entrarComPin(db, restaurante, PIN_DEMO)).toBeNull();
    expect(await entrarComPin(db, restaurante, "987654")).toBe("dono");
    await expect(executarAcao(db, restaurante.id, { acao: "remover_pin", papel: "dono" })).rejects.toThrow(/dono/);
  });
});
