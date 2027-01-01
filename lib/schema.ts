/**
 * Esquema do banco. Todo comando usa IF NOT EXISTS, então pode rodar a cada
 * inicialização sem apagar nada. Valores em dinheiro ficam em centavos (inteiro).
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS restaurantes (
  id            SERIAL PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  nome          TEXT NOT NULL,
  pin_hash      TEXT NOT NULL,
  taxa_servico  BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mesas (
  id              SERIAL PRIMARY KEY,
  restaurante_id  INTEGER NOT NULL REFERENCES restaurantes(id) ON DELETE CASCADE,
  numero          INTEGER NOT NULL CHECK (numero > 0),
  token           TEXT NOT NULL UNIQUE,
  UNIQUE (restaurante_id, numero)
);

CREATE TABLE IF NOT EXISTS categorias (
  id              SERIAL PRIMARY KEY,
  restaurante_id  INTEGER NOT NULL REFERENCES restaurantes(id) ON DELETE CASCADE,
  nome            TEXT NOT NULL,
  ordem           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pratos (
  id               SERIAL PRIMARY KEY,
  restaurante_id   INTEGER NOT NULL REFERENCES restaurantes(id) ON DELETE CASCADE,
  categoria_id     INTEGER NOT NULL REFERENCES categorias(id) ON DELETE CASCADE,
  nome             TEXT NOT NULL,
  descricao        TEXT NOT NULL DEFAULT '',
  preco_centavos   INTEGER NOT NULL CHECK (preco_centavos >= 0),
  foto_url         TEXT,
  serve            INTEGER NOT NULL DEFAULT 1 CHECK (serve > 0),
  diametro_cm      INTEGER CHECK (diametro_cm IS NULL OR diametro_cm > 0),
  modelo_glb_url   TEXT,
  modelo_usdz_url  TEXT,
  disponivel       BOOLEAN NOT NULL DEFAULT TRUE,
  ordem            INTEGER NOT NULL DEFAULT 0
);

-- Uma "sessão" é a ocupação de uma mesa, do primeiro pedido até a conta fechada.
CREATE TABLE IF NOT EXISTS sessoes_mesa (
  id                   SERIAL PRIMARY KEY,
  mesa_id              INTEGER NOT NULL REFERENCES mesas(id) ON DELETE CASCADE,
  status               TEXT NOT NULL CHECK (status IN ('aguardando_aprovacao','aberta','fechada','recusada')),
  aberta_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
  fechada_em           TIMESTAMPTZ,
  forma_pagamento      TEXT CHECK (forma_pagamento IS NULL OR forma_pagamento IN ('pix','cartao','dinheiro','outro')),
  total_pago_centavos  INTEGER
);

-- No máximo uma sessão ativa por mesa.
CREATE UNIQUE INDEX IF NOT EXISTS sessao_ativa_por_mesa
  ON sessoes_mesa (mesa_id) WHERE status IN ('aguardando_aprovacao','aberta');

CREATE TABLE IF NOT EXISTS pedidos (
  id             SERIAL PRIMARY KEY,
  sessao_id      INTEGER NOT NULL REFERENCES sessoes_mesa(id) ON DELETE CASCADE,
  nome_cliente   TEXT NOT NULL DEFAULT '',
  observacao     TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL CHECK (status IN ('aguardando_aprovacao','recebido','preparando','pronto','entregue','recusado')),
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pedidos_por_sessao ON pedidos (sessao_id);

CREATE TABLE IF NOT EXISTS itens_pedido (
  id              SERIAL PRIMARY KEY,
  pedido_id       INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  prato_id        INTEGER REFERENCES pratos(id) ON DELETE SET NULL,
  nome            TEXT NOT NULL,
  preco_centavos  INTEGER NOT NULL CHECK (preco_centavos >= 0),
  quantidade      INTEGER NOT NULL CHECK (quantidade > 0),
  observacao      TEXT NOT NULL DEFAULT ''
);

-- Hora em que a cozinha marcou o pedido como pronto (para o tempo médio de preparo).
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS pronto_em TIMESTAMPTZ;

-- Prato arquivado sai do cardápio e do painel, mas fica no banco para o histórico e pode voltar.
ALTER TABLE pratos ADD COLUMN IF NOT EXISTS arquivado BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS chamados (
  id         SERIAL PRIMARY KEY,
  sessao_id  INTEGER NOT NULL REFERENCES sessoes_mesa(id) ON DELETE CASCADE,
  tipo       TEXT NOT NULL CHECK (tipo IN ('garcom','conta')),
  status     TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','atendido')),
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Total da mesa pode passar do limite de INTEGER em contas muito grandes.
-- Só altera se ainda for INTEGER, para não travar a tabela a cada inicialização.
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
       WHERE table_name = 'sessoes_mesa' AND column_name = 'total_pago_centavos') = 'integer' THEN
    ALTER TABLE sessoes_mesa ALTER COLUMN total_pago_centavos TYPE BIGINT;
  END IF;
END $$;

-- Adicionais de um prato (ex.: bacon extra). O preço soma ao do prato.
CREATE TABLE IF NOT EXISTS adicionais (
  id              SERIAL PRIMARY KEY,
  prato_id        INTEGER NOT NULL REFERENCES pratos(id) ON DELETE CASCADE,
  nome            TEXT NOT NULL,
  preco_centavos  INTEGER NOT NULL CHECK (preco_centavos >= 0),
  disponivel      BOOLEAN NOT NULL DEFAULT TRUE,
  ordem           INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS adicionais_por_prato ON adicionais (prato_id);

-- Nomes dos adicionais escolhidos, guardados no item como estavam na hora do pedido.
-- O preço do item (preco_centavos) já inclui os adicionais.
ALTER TABLE itens_pedido ADD COLUMN IF NOT EXISTS adicionais TEXT NOT NULL DEFAULT '';

-- Fila do bar: a categoria diz para onde vão os pratos dela, e o pedido guarda a fila.
-- Um pedido do cliente com comida e bebida vira dois pedidos, um em cada fila.
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS destino TEXT NOT NULL DEFAULT 'cozinha';
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS destino TEXT NOT NULL DEFAULT 'cozinha';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categorias_destino_valido') THEN
    ALTER TABLE categorias ADD CONSTRAINT categorias_destino_valido CHECK (destino IN ('cozinha','bar'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_destino_valido') THEN
    ALTER TABLE pedidos ADD CONSTRAINT pedidos_destino_valido CHECK (destino IN ('cozinha','bar'));
  END IF;
END $$;

-- PINs dos papéis da equipe (garçom, cozinha, caixa). O do dono é restaurantes.pin_hash.
-- "alterado_em" derruba as sessões abertas com o PIN antigo.
CREATE TABLE IF NOT EXISTS pins_equipe (
  restaurante_id  INTEGER NOT NULL REFERENCES restaurantes(id) ON DELETE CASCADE,
  papel           TEXT NOT NULL CHECK (papel IN ('garcom','cozinha','caixa')),
  pin_hash        TEXT NOT NULL,
  alterado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurante_id, papel)
);
ALTER TABLE restaurantes ADD COLUMN IF NOT EXISTS pin_alterado_em TIMESTAMPTZ NOT NULL DEFAULT '2000-01-01';

-- Hora em que o "dia" das vendas vira. Bar que fecha às 2h conta a madrugada no dia anterior.
ALTER TABLE restaurantes ADD COLUMN IF NOT EXISTS hora_virada INTEGER NOT NULL DEFAULT 5;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'restaurantes_hora_virada_valida') THEN
    ALTER TABLE restaurantes ADD CONSTRAINT restaurantes_hora_virada_valida CHECK (hora_virada BETWEEN 0 AND 12);
  END IF;
END $$;

-- Maior lado do modelo GLB visto de cima, em milímetros, medido no envio.
ALTER TABLE pratos ADD COLUMN IF NOT EXISTS modelo_diametro_mm INTEGER;

-- Minutos sem pedido para a mesa aberta aparecer como "parada" (0 desliga o aviso).
ALTER TABLE restaurantes ADD COLUMN IF NOT EXISTS minutos_mesa_parada INTEGER NOT NULL DEFAULT 60;

-- Tentativas de login erradas, por restaurante e endereço (vale para todos os servidores).
CREATE TABLE IF NOT EXISTS tentativas_login (
  chave   TEXT PRIMARY KEY,
  falhas  INTEGER NOT NULL,
  ate     TIMESTAMPTZ NOT NULL
);

-- Hora em que o pedido entrou na fila de preparo (aprovado). O tempo de preparo conta daqui,
-- e não da hora do pedido, para não somar a espera pela aprovação do garçom.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS recebido_em TIMESTAMPTZ;

-- Miniatura da foto (uns 480 px) para a lista do cardápio; a foto grande fica para o detalhe.
ALTER TABLE pratos ADD COLUMN IF NOT EXISTS miniatura_url TEXT;

-- O Postgres não cria índice para chave estrangeira sozinho. Estas são as buscas de toda hora.
CREATE INDEX IF NOT EXISTS itens_por_pedido ON itens_pedido (pedido_id);
CREATE INDEX IF NOT EXISTS chamados_por_sessao ON chamados (sessao_id, status);
CREATE INDEX IF NOT EXISTS pratos_por_restaurante ON pratos (restaurante_id, categoria_id);
CREATE INDEX IF NOT EXISTS categorias_por_restaurante ON categorias (restaurante_id);
CREATE INDEX IF NOT EXISTS sessoes_por_mesa ON sessoes_mesa (mesa_id, status);
-- Vendas do dia filtram por data: sem estes índices, o banco lê todas as mesas e pedidos já fechados.
CREATE INDEX IF NOT EXISTS sessoes_fechadas_por_data ON sessoes_mesa (fechada_em) WHERE status = 'fechada';
CREATE INDEX IF NOT EXISTS pedidos_por_data ON pedidos (criado_em);
`;
