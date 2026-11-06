-- Autoria: Lucas Barros Mota (2026)
-- Correções da revisão da Fatia 0 (nova migration: 001 e 002 já foram aplicadas e têm checksum).
--   1. RN16 no banco: quem cria/solicita um registro não pode aprová-lo (MOVIMENTACAO e DESCARTE).
--      Aprovador ausente (NULL) continua válido: o registro ainda não foi aprovado.
--   2. interveniente.perfil_id passa a ser imutável: o método do DID (did:legal:<perfil>) deriva do perfil,
--      e trocar o perfil de um usuário existente seria escalada de privilégio sem novo DID/credencial.

ALTER TABLE movimentacao
  ADD CONSTRAINT ck_movimentacao_rn16 CHECK (aprovado_por_id IS NULL OR aprovado_por_id <> criado_por_id);

ALTER TABLE descarte
  ADD CONSTRAINT ck_descarte_rn16 CHECK (aprovado_por_id IS NULL OR aprovado_por_id <> solicitado_por_id);

DROP TRIGGER trg_interveniente_bu;

CREATE TRIGGER trg_interveniente_bu BEFORE UPDATE ON interveniente FOR EACH ROW
BEGIN
  IF NOT (OLD.perfil_id <=> NEW.perfil_id)
       OR NOT (OLD.did <=> NEW.did)
       OR NOT (OLD.login <=> NEW.login)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR (OLD.key_id IS NOT NULL AND NOT (OLD.key_id <=> NEW.key_id))
       OR (OLD.public_key_multibase IS NOT NULL AND NOT (OLD.public_key_multibase <=> NEW.public_key_multibase)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em interveniente';
  END IF;
END;
