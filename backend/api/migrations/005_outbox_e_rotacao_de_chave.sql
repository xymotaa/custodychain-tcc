-- Autoria: Lucas Barros Mota (2026)
-- Fatia 2 (nova migration: 001 a 004 já foram aplicadas e têm checksum).
--   1. Outbox genérica sobre registro_ledger: quem pediu a operação (solicitante_id, para o GET de
--      operações), o token do lease (só quem reivindicou a linha pode concluí-la) e o código do erro
--      (diagnóstico legível por máquina: CC_* do chaincode ou um código próprio da outbox).
--      solicitante_id passa a ser imutável como o resto da identidade da operação; o andamento
--      (estado, tentativas, lease, erro) continua mutável.
--   2. Rotação de chave: key_id e public_key_multibase de interveniente passam a poder MUDAR, mas só
--      juntos e nunca para NULL. Antes a chave só podia ser preenchida uma vez; a troca obrigatória de
--      senha (D1) gera chave nova. A chave antiga fica no ledger (RETIRED no documento DID) e a troca é
--      auditada em log_auditoria. did e login seguem imutáveis.

ALTER TABLE registro_ledger
  ADD COLUMN solicitante_id BIGINT NULL AFTER agregado_id,
  ADD COLUMN lease_token CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER lease_ate,
  ADD COLUMN erro_codigo VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER erro,
  ADD KEY ix_registro_ledger_agregado (agregado_id, estado, id),
  ADD KEY ix_registro_ledger_solicitante (solicitante_id),
  ADD CONSTRAINT fk_registro_ledger_solicitante FOREIGN KEY (solicitante_id) REFERENCES interveniente (id) ON DELETE RESTRICT;

DROP TRIGGER trg_registro_ledger_bu;

CREATE TRIGGER trg_registro_ledger_bu BEFORE UPDATE ON registro_ledger FOR EACH ROW
BEGIN
  IF NOT (OLD.operation_id <=> NEW.operation_id)
       OR NOT (OLD.tipo_envelope <=> NEW.tipo_envelope)
       OR NOT (OLD.envelope_json <=> NEW.envelope_json)
       OR NOT (OLD.hash_canonico <=> NEW.hash_canonico)
       OR NOT (OLD.comando_json <=> NEW.comando_json)
       OR NOT (OLD.agregado_id <=> NEW.agregado_id)
       OR NOT (OLD.solicitante_id <=> NEW.solicitante_id)
       OR NOT (OLD.entidade_origem <=> NEW.entidade_origem)
       OR NOT (OLD.registro_origem_id <=> NEW.registro_origem_id)
       OR NOT (OLD.evento <=> NEW.evento)
       OR NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em registro_ledger';
  END IF;
END;

DROP TRIGGER trg_interveniente_bu;

CREATE TRIGGER trg_interveniente_bu BEFORE UPDATE ON interveniente FOR EACH ROW
BEGIN
  IF NOT (OLD.perfil_id <=> NEW.perfil_id)
       OR NOT (OLD.did <=> NEW.did)
       OR NOT (OLD.login <=> NEW.login)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR (OLD.key_id IS NOT NULL AND (NEW.key_id IS NULL OR NEW.public_key_multibase IS NULL))
       OR ((OLD.key_id <=> NEW.key_id) <> (OLD.public_key_multibase <=> NEW.public_key_multibase)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em interveniente';
  END IF;
END;
