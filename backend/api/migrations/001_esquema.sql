-- Autoria: Lucas Barros Mota (2026)
-- Esquema do CustodyChain (documento v3.0, seção 8, exceto OPERACAO_AMOSTRA).
--
-- Convenções:
--   * utf8mb4; instantes em DATETIME(6) UTC; hashes em CHAR(64) hexadecimal minúsculo (ascii_bin).
--   * Envelope, comando e conteúdo de laudo ficam em LONGTEXT, nunca JSON: o tipo JSON do MySQL
--     normaliza o texto e destruiria a reprodutibilidade byte a byte exigida pela assinatura.
--   * Nenhuma FK usa CASCADE: toda FK é RESTRICT (RN03, nada é apagado em cascata).
--   * As proteções de RN03 (triggers e privilégios) estão em 002_protecao_rn03.sql.

CREATE TABLE perfil (
  id         TINYINT UNSIGNED NOT NULL,
  codigo     VARCHAR(20) NOT NULL,
  nome       VARCHAR(60) NOT NULL,
  metodo_did VARCHAR(40) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_perfil_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE interveniente (
  id                    BIGINT NOT NULL AUTO_INCREMENT,
  perfil_id             TINYINT UNSIGNED NOT NULL,
  login                 VARCHAR(60) NOT NULL,
  nome                  VARCHAR(120) NOT NULL,
  matricula             VARCHAR(30) NULL,
  orgao                 VARCHAR(80) NULL,
  lotacao               VARCHAR(80) NULL,
  did                   VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  did_emissor           VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NULL,
  -- scrypt serializado (parâmetros + salt + hash). Nunca senha em claro.
  senha_hash            VARCHAR(255) NOT NULL,
  deve_trocar_senha     TINYINT(1) NOT NULL DEFAULT 1,
  key_id                VARCHAR(250) CHARACTER SET ascii COLLATE ascii_bin NULL,
  public_key_multibase  VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  identidade_estado     VARCHAR(24) NOT NULL DEFAULT 'DESCONHECIDA',
  situacao              VARCHAR(20) NOT NULL DEFAULT 'GERADO',
  criado_em             DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  ativado_em            DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_interveniente_login (login),
  UNIQUE KEY uq_interveniente_did (did),
  KEY ix_interveniente_perfil (perfil_id),
  CONSTRAINT fk_interveniente_perfil FOREIGN KEY (perfil_id) REFERENCES perfil (id) ON DELETE RESTRICT,
  CONSTRAINT ck_interveniente_situacao CHECK (situacao IN ('GERADO','ATIVO','REVOGADO')),
  CONSTRAINT ck_interveniente_identidade CHECK (identidade_estado IN
    ('DESCONHECIDA','ATIVA','PENDENTE_ATIVACAO','AUSENTE_NO_LEDGER','INATIVA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE processo (
  id            BIGINT NOT NULL AUTO_INCREMENT,
  numero        VARCHAR(40) NOT NULL,
  nome_operacao VARCHAR(120) NULL,
  orgao_origem  VARCHAR(80) NULL,
  data_abertura DATE NULL,
  situacao      VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
  criado_em     DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  PRIMARY KEY (id),
  UNIQUE KEY uq_processo_numero (numero),
  CONSTRAINT ck_processo_situacao CHECK (situacao IN ('ATIVO','SUSPENSO','ENCERRADO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE tipo_vestigio (
  id            SMALLINT NOT NULL AUTO_INCREMENT,
  categoria     VARCHAR(30) NOT NULL,
  descricao     VARCHAR(80) NOT NULL,
  area_pericial VARCHAR(60) NULL,
  exige_hash    TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tipo_vestigio_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE vestigio (
  id                      BIGINT NOT NULL AUTO_INCREMENT,
  processo_id             BIGINT NOT NULL,
  tipo_vestigio_id        SMALLINT NOT NULL,
  rotulo_evidencia        VARCHAR(40) NOT NULL,
  rotulo_conjunto         VARCHAR(40) NOT NULL,
  numero_evidencia        VARCHAR(40) NULL,
  asset_ref               VARCHAR(45) NULL,
  descricao               TEXT NOT NULL,
  hash_sha256             CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  estado                  VARCHAR(30) NOT NULL DEFAULT 'Reconhecido',
  etapa_atual             TINYINT UNSIGNED NOT NULL DEFAULT 1,
  fase_atual              VARCHAR(10) NOT NULL DEFAULT 'EXTERNA',
  -- Situação da ancoragem do cadastro no ledger (reflexo do outbox em registro_ledger).
  ancoragem               VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
  local_coleta            VARCHAR(200) NULL,
  metodo_coleta           TEXT NULL,
  data_hora_coleta        DATETIME(6) NULL,
  houve_intercorrencia    TINYINT(1) NULL,
  descricao_intercorrencia TEXT NULL,
  custodiante_atual_id    BIGINT NULL,
  criador_id              BIGINT NULL,
  criado_em               DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  atualizado_em           DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vestigio_rotulo_evidencia (rotulo_evidencia),
  UNIQUE KEY uq_vestigio_asset_ref (asset_ref),
  KEY ix_vestigio_rotulo_conjunto (rotulo_conjunto),
  KEY ix_vestigio_hash (hash_sha256),
  KEY ix_vestigio_processo (processo_id),
  KEY ix_vestigio_tipo (tipo_vestigio_id),
  KEY ix_vestigio_custodiante (custodiante_atual_id),
  KEY ix_vestigio_criador (criador_id),
  CONSTRAINT fk_vestigio_processo FOREIGN KEY (processo_id) REFERENCES processo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vestigio_tipo FOREIGN KEY (tipo_vestigio_id) REFERENCES tipo_vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vestigio_custodiante FOREIGN KEY (custodiante_atual_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vestigio_criador FOREIGN KEY (criador_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  -- Os 9 estados de frontend/src/lib/domain/estados.js.
  CONSTRAINT ck_vestigio_estado CHECK (estado IN ('Reconhecido','Coletado','EmTransporte','Recebido',
    'EmPericia','Periciado','Armazenado','CustodiaComprometida','Descartado')),
  CONSTRAINT ck_vestigio_fase CHECK (fase_atual IN ('EXTERNA','INTERNA')),
  CONSTRAINT ck_vestigio_ancoragem CHECK (ancoragem IN ('PENDENTE','ANCORADO','FALHA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE anexo (
  id               BIGINT NOT NULL AUTO_INCREMENT,
  vestigio_id      BIGINT NOT NULL,
  tipo             VARCHAR(20) NOT NULL,
  nome_arquivo     VARCHAR(255) NOT NULL,
  caminho_relativo VARCHAR(500) NULL,
  hash_sha256      CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  algoritmo        VARCHAR(12) NOT NULL DEFAULT 'SHA-256',
  tamanho_bytes    BIGINT NULL,
  enviado_por_id   BIGINT NULL,
  enviado_em       DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  PRIMARY KEY (id),
  KEY ix_anexo_vestigio (vestigio_id),
  KEY ix_anexo_hash (hash_sha256),
  KEY ix_anexo_enviado_por (enviado_por_id),
  CONSTRAINT fk_anexo_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_anexo_enviado_por FOREIGN KEY (enviado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT ck_anexo_tipo CHECK (tipo IN ('FOTOGRAFIA','DOCUMENTO','IMAGEM_FORENSE','LAUDO','AUTORIZACAO','OUTRO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE lacre (
  id                      BIGINT NOT NULL AUTO_INCREMENT,
  vestigio_id             BIGINT NOT NULL,
  numero                  VARCHAR(40) NOT NULL,
  situacao                VARCHAR(20) NOT NULL DEFAULT 'INTACTO',
  lacre_anterior_id       BIGINT NULL,
  aplicado_por_id         BIGINT NULL,
  aplicado_em             DATETIME(6) NULL,
  foto_anexo_id           BIGINT NULL,
  rompido_por_id          BIGINT NULL,
  rompido_em              DATETIME(6) NULL,
  justificativa_rompimento TEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_lacre_numero (numero),
  KEY ix_lacre_vestigio (vestigio_id),
  KEY ix_lacre_anterior (lacre_anterior_id),
  KEY ix_lacre_aplicado_por (aplicado_por_id),
  KEY ix_lacre_foto (foto_anexo_id),
  KEY ix_lacre_rompido_por (rompido_por_id),
  CONSTRAINT fk_lacre_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_lacre_anterior FOREIGN KEY (lacre_anterior_id) REFERENCES lacre (id) ON DELETE RESTRICT,
  CONSTRAINT fk_lacre_aplicado_por FOREIGN KEY (aplicado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_lacre_foto FOREIGN KEY (foto_anexo_id) REFERENCES anexo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_lacre_rompido_por FOREIGN KEY (rompido_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT ck_lacre_situacao CHECK (situacao IN ('INTACTO','ROMPIDO','SUBSTITUIDO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE movimentacao (
  id                      BIGINT NOT NULL AUTO_INCREMENT,
  vestigio_id             BIGINT NOT NULL,
  tipo                    VARCHAR(20) NOT NULL,
  etapa                   TINYINT UNSIGNED NOT NULL,
  situacao                VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
  origem_id               BIGINT NULL,
  destino_id              BIGINT NULL,
  criado_por_id           BIGINT NOT NULL,
  aprovado_por_id         BIGINT NULL,
  motivo_recusa           TEXT NULL,
  codigo_rastreamento     VARCHAR(40) NULL,
  data_hora_saida         DATETIME(6) NULL,
  data_hora_chegada       DATETIME(6) NULL,
  condicoes_adequadas     TINYINT(1) NULL,
  houve_intercorrencia    TINYINT(1) NULL,
  descricao_intercorrencia TEXT NULL,
  criado_em               DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  PRIMARY KEY (id),
  KEY ix_movimentacao_vestigio (vestigio_id),
  KEY ix_movimentacao_origem (origem_id),
  KEY ix_movimentacao_destino (destino_id),
  KEY ix_movimentacao_criado_por (criado_por_id),
  KEY ix_movimentacao_aprovado_por (aprovado_por_id),
  CONSTRAINT fk_movimentacao_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_movimentacao_origem FOREIGN KEY (origem_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_movimentacao_destino FOREIGN KEY (destino_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_movimentacao_criado_por FOREIGN KEY (criado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_movimentacao_aprovado_por FOREIGN KEY (aprovado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT ck_movimentacao_tipo CHECK (tipo IN ('REMESSA','TRANSPORTE','RECEBIMENTO','RECUSA','DEVOLUCAO')),
  CONSTRAINT ck_movimentacao_situacao CHECK (situacao IN ('PENDENTE','ACEITA','RECUSADA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE credencial (
  id            BIGINT NOT NULL AUTO_INCREMENT,
  identificador VARCHAR(120) NOT NULL,
  tipo          VARCHAR(15) NOT NULL,
  situacao      VARCHAR(15) NOT NULL DEFAULT 'PENDENTE',
  titular_id    BIGINT NOT NULL,
  emissor_id    BIGINT NOT NULL,
  processo_id   BIGINT NULL,
  vestigio_id   BIGINT NULL,
  emitida_em    DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  valida_ate    DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_credencial_identificador (identificador),
  KEY ix_credencial_titular (titular_id),
  KEY ix_credencial_emissor (emissor_id),
  KEY ix_credencial_processo (processo_id),
  KEY ix_credencial_vestigio (vestigio_id),
  CONSTRAINT fk_credencial_titular FOREIGN KEY (titular_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_credencial_emissor FOREIGN KEY (emissor_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_credencial_processo FOREIGN KEY (processo_id) REFERENCES processo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_credencial_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT ck_credencial_tipo CHECK (tipo IN ('PERMISSAO','COC')),
  CONSTRAINT ck_credencial_situacao CHECK (situacao IN ('PENDENTE','VIGENTE','REVOGADA','EXPIRADA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE pericia (
  id            BIGINT NOT NULL AUTO_INCREMENT,
  vestigio_id   BIGINT NOT NULL,
  processo_id   BIGINT NOT NULL,
  perito_id     BIGINT NULL,
  credencial_id BIGINT NULL,
  area_pericial VARCHAR(60) NULL,
  prioridade    VARCHAR(10) NOT NULL DEFAULT 'NORMAL',
  situacao      VARCHAR(20) NOT NULL DEFAULT 'SOLICITADA',
  motivo_recusa TEXT NULL,
  solicitada_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  recebida_em   DATETIME(6) NULL,
  concluida_em  DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY ix_pericia_vestigio (vestigio_id),
  KEY ix_pericia_processo (processo_id),
  KEY ix_pericia_perito (perito_id),
  KEY ix_pericia_credencial (credencial_id),
  CONSTRAINT fk_pericia_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_pericia_processo FOREIGN KEY (processo_id) REFERENCES processo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_pericia_perito FOREIGN KEY (perito_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_pericia_credencial FOREIGN KEY (credencial_id) REFERENCES credencial (id) ON DELETE RESTRICT,
  CONSTRAINT ck_pericia_prioridade CHECK (prioridade IN ('NORMAL','URGENTE')),
  CONSTRAINT ck_pericia_situacao CHECK (situacao IN
    ('SOLICITADA','DESIGNADA','RECEBIDA','EM_EXECUCAO','CONCLUIDA','RECUSADA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Laudo versionado: uma correção cria nova versão apontando para a anterior; nunca edita.
CREATE TABLE laudo (
  id                 BIGINT NOT NULL AUTO_INCREMENT,
  pericia_id         BIGINT NOT NULL,
  numero             VARCHAR(40) NOT NULL,
  versao             SMALLINT NOT NULL DEFAULT 1,
  laudo_anterior_id  BIGINT NULL,
  conteudo           LONGTEXT NULL,
  hash_laudo         CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  hash_vestigios     CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  anexo_pdf_id       BIGINT NULL,
  assinado_por_id    BIGINT NULL,
  assinado_em        DATETIME(6) NULL,
  assinatura_ed25519 VARCHAR(128) NULL,
  criado_em          DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  PRIMARY KEY (id),
  UNIQUE KEY uq_laudo_numero_versao (numero, versao),
  KEY ix_laudo_pericia (pericia_id),
  KEY ix_laudo_anterior (laudo_anterior_id),
  KEY ix_laudo_anexo_pdf (anexo_pdf_id),
  KEY ix_laudo_assinado_por (assinado_por_id),
  CONSTRAINT fk_laudo_pericia FOREIGN KEY (pericia_id) REFERENCES pericia (id) ON DELETE RESTRICT,
  CONSTRAINT fk_laudo_anterior FOREIGN KEY (laudo_anterior_id) REFERENCES laudo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_laudo_anexo_pdf FOREIGN KEY (anexo_pdf_id) REFERENCES anexo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_laudo_assinado_por FOREIGN KEY (assinado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE armazenamento (
  id             BIGINT NOT NULL AUTO_INCREMENT,
  vestigio_id    BIGINT NOT NULL,
  central        VARCHAR(80) NULL,
  posicao        VARCHAR(40) NULL,
  situacao       VARCHAR(20) NOT NULL DEFAULT 'GUARDADO',
  recebido_por_id BIGINT NULL,
  prazo_guarda_ate DATE NULL,
  entrada_em     DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  saida_em       DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY ix_armazenamento_vestigio (vestigio_id),
  KEY ix_armazenamento_recebido_por (recebido_por_id),
  CONSTRAINT fk_armazenamento_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_armazenamento_recebido_por FOREIGN KEY (recebido_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT ck_armazenamento_situacao CHECK (situacao IN ('GUARDADO','RETIRADO','VENCIDO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE descarte (
  id                   BIGINT NOT NULL AUTO_INCREMENT,
  vestigio_id          BIGINT NOT NULL,
  tipo                 VARCHAR(20) NOT NULL,
  did_magistrado       VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  autorizacao_anexo_id BIGINT NOT NULL,
  solicitado_por_id    BIGINT NULL,
  aprovado_por_id      BIGINT NULL,
  observacao           TEXT NULL,
  executado_em         DATETIME(6) NULL,
  criado_em            DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  PRIMARY KEY (id),
  KEY ix_descarte_vestigio (vestigio_id),
  KEY ix_descarte_autorizacao (autorizacao_anexo_id),
  KEY ix_descarte_solicitado_por (solicitado_por_id),
  KEY ix_descarte_aprovado_por (aprovado_por_id),
  CONSTRAINT fk_descarte_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT fk_descarte_autorizacao FOREIGN KEY (autorizacao_anexo_id) REFERENCES anexo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_descarte_solicitado_por FOREIGN KEY (solicitado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_descarte_aprovado_por FOREIGN KEY (aprovado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT ck_descarte_tipo CHECK (tipo IN ('DESCARTE','RESTITUICAO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Outbox: cada linha é uma operação assinada a publicar no ledger. Estados:
-- PENDENTE -> PROCESSANDO (lease_ate) -> PUBLICADO | FALHA (proxima_tentativa_em = backoff).
CREATE TABLE registro_ledger (
  id                   BIGINT NOT NULL AUTO_INCREMENT,
  operation_id         VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tipo_envelope        VARCHAR(40) NOT NULL,
  envelope_json        LONGTEXT NOT NULL,
  hash_canonico        CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  comando_json         LONGTEXT NULL,
  agregado_id          VARCHAR(200) NULL,
  entidade_origem      VARCHAR(30) NOT NULL,
  registro_origem_id   BIGINT NOT NULL,
  evento               VARCHAR(40) NOT NULL,
  vestigio_id          BIGINT NULL,
  estado               VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
  tentativas           SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  lease_ate            DATETIME(6) NULL,
  proxima_tentativa_em DATETIME(6) NULL,
  expires_at           DATETIME(6) NULL,
  tx_hash              VARCHAR(128) NULL,
  bloco                BIGINT NULL,
  erro                 TEXT NULL,
  criado_em            DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  ancorado_em          DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_registro_ledger_operation (operation_id),
  UNIQUE KEY uq_registro_ledger_origem (entidade_origem, registro_origem_id, evento),
  KEY ix_registro_ledger_estado_criado (estado, criado_em),
  KEY ix_registro_ledger_estado_proxima (estado, proxima_tentativa_em),
  KEY ix_registro_ledger_vestigio (vestigio_id),
  CONSTRAINT fk_registro_ledger_vestigio FOREIGN KEY (vestigio_id) REFERENCES vestigio (id) ON DELETE RESTRICT,
  CONSTRAINT ck_registro_ledger_estado CHECK (estado IN ('PENDENTE','PROCESSANDO','PUBLICADO','FALHA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Trilha encadeada por hash (RN14): hash_registro = SHA-256(hash_anterior + campos do registro).
CREATE TABLE log_auditoria (
  id              BIGINT NOT NULL AUTO_INCREMENT,
  interveniente_id BIGINT NULL,
  acao            VARCHAR(40) NOT NULL,
  entidade        VARCHAR(30) NOT NULL,
  registro_id     BIGINT NULL,
  data_hora       DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  ip              VARCHAR(45) NULL,
  user_agent      VARCHAR(255) NULL,
  hash_anterior   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  hash_registro   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_log_auditoria_hash_registro (hash_registro),
  KEY ix_log_auditoria_interveniente (interveniente_id),
  CONSTRAINT fk_log_auditoria_interveniente FOREIGN KEY (interveniente_id) REFERENCES interveniente (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Linha única que serializa a escrita da trilha: a API faz SELECT ... FOR UPDATE nesta linha,
-- lê ultimo_hash, insere em log_auditoria e atualiza a cabeça na mesma transação.
CREATE TABLE auditoria_cabeca (
  id          TINYINT UNSIGNED NOT NULL,
  ultimo_id   BIGINT NULL,
  ultimo_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT ck_auditoria_cabeca_unica CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gênese da cadeia: hash_anterior do primeiro registro é 64 zeros.
INSERT INTO auditoria_cabeca (id, ultimo_id, ultimo_hash) VALUES (1, NULL, REPEAT('0', 64));
