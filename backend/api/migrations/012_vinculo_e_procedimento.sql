-- Autoria: Lucas Barros Mota (2026)
-- Nova migration (001 a 011 não são editadas). Vínculo do usuário ao procedimento e tipo do procedimento.
--   1. processo.tipo: INQUERITO ou PROCESSO, definido no cadastro e imutável (RN03). O processo sintético "Caso Aroeira"
--      (inquérito) é semeado de forma idempotente; os três anteriores continuam PROCESSO (DEFAULT).
--   2. interveniente: cargo DELEGADO (perfil COLETOR) e instituicao (OAB ou DPE, só para o advogado/defesa). A regra
--      cargo x perfil vive na API (cargos.js). O trigger de UPDATE é recriado com TODAS as proteções da 009 mais a
--      instituição imutável depois de preenchida.
--   3. vinculo_processo: quem é sujeito a vínculo (EXTERNO, ou COLETOR com cargo DELEGADO) só vê os procedimentos para os
--      quais o ADMIN lhe concedeu vínculo vigente, com o documento que o justifica (só o sha256 do arquivo; o arquivo fica
--      no armazém). Nada é apagado (RN03): revogar é a transição vigente 1 -> NULL, uma única vez. A unicidade
--      (interveniente, processo, vigente) impede dois vínculos vigentes iguais e permite vários revogados (NULL).

ALTER TABLE processo
  ADD COLUMN tipo VARCHAR(10) NOT NULL DEFAULT 'PROCESSO',
  ADD CONSTRAINT ck_processo_tipo CHECK (tipo IN ('INQUERITO','PROCESSO'));

INSERT INTO processo (numero, nome_operacao, orgao_origem, situacao, tipo)
SELECT 'SINTETICO-IPL-0001', 'Caso Aroeira', 'Órgão sintético de demonstração', 'ATIVO', 'INQUERITO'
 WHERE NOT EXISTS (SELECT 1 FROM processo WHERE numero = 'SINTETICO-IPL-0001');

DROP TRIGGER trg_processo_bu;

CREATE TRIGGER trg_processo_bu BEFORE UPDATE ON processo FOR EACH ROW
BEGIN
  IF NOT (OLD.numero <=> NEW.numero)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR NOT (OLD.tipo <=> NEW.tipo) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em processo';
  END IF;
END;

ALTER TABLE interveniente DROP CHECK ck_interveniente_cargo;

ALTER TABLE interveniente
  ADD CONSTRAINT ck_interveniente_cargo CHECK (cargo IS NULL OR cargo IN ('JUIZ','MINISTERIO_PUBLICO','ADVOGADO','DELEGADO')),
  ADD COLUMN instituicao VARCHAR(3) NULL,
  ADD CONSTRAINT ck_interveniente_instituicao CHECK (instituicao IS NULL OR instituicao IN ('OAB','DPE'));

DROP TRIGGER trg_interveniente_bu;

CREATE TRIGGER trg_interveniente_bu BEFORE UPDATE ON interveniente FOR EACH ROW
BEGIN
  IF NOT (OLD.perfil_id <=> NEW.perfil_id)
       OR NOT (OLD.did <=> NEW.did)
       OR NOT (OLD.login <=> NEW.login)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR (OLD.cargo IS NOT NULL AND NOT (OLD.cargo <=> NEW.cargo))
       OR (OLD.instituicao IS NOT NULL AND NOT (OLD.instituicao <=> NEW.instituicao))
       OR (OLD.key_id IS NOT NULL AND (NEW.key_id IS NULL OR NEW.public_key_multibase IS NULL))
       OR ((OLD.key_id <=> NEW.key_id) <> (OLD.public_key_multibase <=> NEW.public_key_multibase)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em interveniente';
  END IF;
END;

CREATE TABLE vinculo_processo (
  id                BIGINT NOT NULL AUTO_INCREMENT,
  interveniente_id  BIGINT NOT NULL,
  processo_id       BIGINT NOT NULL,
  documento_tipo    VARCHAR(12) NOT NULL,
  documento_numero  VARCHAR(60) NULL,
  documento_nome    VARCHAR(255) NOT NULL,
  documento_sha256  CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  documento_tamanho BIGINT NOT NULL,
  valida_ate        DATETIME(6) NULL,
  concedido_por_id  BIGINT NOT NULL,
  concedido_em      DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  -- 1 = vigente (não revogado); NULL = revogado. O UNIQUE abaixo usa isso: um vigente por (usuário, procedimento).
  vigente           TINYINT(1) NULL DEFAULT 1,
  revogado_por_id   BIGINT NULL,
  revogado_em       DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vinculo_vigente (interveniente_id, processo_id, vigente),
  KEY ix_vinculo_processo (processo_id),
  KEY ix_vinculo_concedido_por (concedido_por_id),
  KEY ix_vinculo_revogado_por (revogado_por_id),
  CONSTRAINT fk_vinculo_interveniente FOREIGN KEY (interveniente_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vinculo_processo FOREIGN KEY (processo_id) REFERENCES processo (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vinculo_concedido_por FOREIGN KEY (concedido_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vinculo_revogado_por FOREIGN KEY (revogado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  CONSTRAINT ck_vinculo_documento_tipo CHECK (documento_tipo IN ('PORTARIA','OFICIO','PROCURACAO','DECISAO','OUTRO')),
  CONSTRAINT ck_vinculo_vigencia CHECK (
    (vigente = 1 AND revogado_por_id IS NULL AND revogado_em IS NULL)
    OR (vigente IS NULL AND revogado_por_id IS NOT NULL AND revogado_em IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- vinculo_processo: a concessão é fato; só a revogação (vigente 1 -> NULL, com quem e quando) evolui, uma única vez.
-- Imutáveis: id, interveniente_id, processo_id, documento_*, valida_ate, concedido_por_id, concedido_em; depois de revogado, tudo.
CREATE TRIGGER trg_vinculo_processo_bd BEFORE DELETE ON vinculo_processo FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em vinculo_processo';
END;

CREATE TRIGGER trg_vinculo_processo_bu BEFORE UPDATE ON vinculo_processo FOR EACH ROW
BEGIN
  IF NOT (OLD.id <=> NEW.id)
       OR NOT (OLD.interveniente_id <=> NEW.interveniente_id)
       OR NOT (OLD.processo_id <=> NEW.processo_id)
       OR NOT (OLD.documento_tipo <=> NEW.documento_tipo)
       OR NOT (OLD.documento_numero <=> NEW.documento_numero)
       OR NOT (OLD.documento_nome <=> NEW.documento_nome)
       OR NOT (OLD.documento_sha256 <=> NEW.documento_sha256)
       OR NOT (OLD.documento_tamanho <=> NEW.documento_tamanho)
       OR NOT (OLD.valida_ate <=> NEW.valida_ate)
       OR NOT (OLD.concedido_por_id <=> NEW.concedido_por_id)
       OR NOT (OLD.concedido_em <=> NEW.concedido_em)
       OR OLD.vigente IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em vinculo_processo';
  END IF;
END;
