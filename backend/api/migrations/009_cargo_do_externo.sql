-- Autoria: Lucas Barros Mota (2026)
-- Nova migration (001 a 008 não são editadas). Cargo do usuário de perfil EXTERNO (B2):
--   JUIZ, MINISTERIO_PUBLICO ou ADVOGADO. Só o JUIZ aprova ou recusa destinação; essa regra vive na API (camada de
--   aplicação), não no chaincode, que continua conhecendo apenas o perfil da VC.
--   1. interveniente.cargo: NULL para os demais perfis (obrigatório para EXTERNO e proibido para os outros é regra da API).
--   2. Os EXTERNO já existentes (dados sintéticos) passam a JUIZ, preservando o que já podiam fazer.
--   3. O cargo, uma vez definido, é imutável (RN03): o trigger de UPDATE é recriado com a regra nova.
ALTER TABLE interveniente
  ADD COLUMN cargo VARCHAR(20) NULL,
  ADD CONSTRAINT ck_interveniente_cargo CHECK (cargo IS NULL OR cargo IN ('JUIZ','MINISTERIO_PUBLICO','ADVOGADO'));

UPDATE interveniente SET cargo = 'JUIZ'
 WHERE cargo IS NULL AND perfil_id = (SELECT id FROM perfil WHERE codigo = 'EXTERNO');

DROP TRIGGER trg_interveniente_bu;

CREATE TRIGGER trg_interveniente_bu BEFORE UPDATE ON interveniente FOR EACH ROW
BEGIN
  IF NOT (OLD.perfil_id <=> NEW.perfil_id)
       OR NOT (OLD.did <=> NEW.did)
       OR NOT (OLD.login <=> NEW.login)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR (OLD.cargo IS NOT NULL AND NOT (OLD.cargo <=> NEW.cargo))
       OR (OLD.key_id IS NOT NULL AND (NEW.key_id IS NULL OR NEW.public_key_multibase IS NULL))
       OR ((OLD.key_id <=> NEW.key_id) <> (OLD.public_key_multibase <=> NEW.public_key_multibase)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em interveniente';
  END IF;
END;
