-- Autoria: Lucas Barros Mota (2026)
-- Fatia 4 (nova migration: 001 a 006 não são editadas). Só o que o ciclo de custódia precisa e o esquema não tinha:
--   1. movimentacao.estado_anterior: o estado do vestígio ANTES da remessa. A recusa (RN19) volta a ele (D2: a
--      remessa também parte de Recebido, Periciado e CustodiaComprometida, então "Coletado" não basta).
--   2. movimentacao.remessa_operation_id: a operação REMESSA_CRIAR no ledger; o recebimento e a recusa a citam.
--   3. movimentacao.lacre_confere: SÓ o resultado da conferência de lacre (RN21). O número digitado pelo
--      recebedor nunca é persistido nem vai ao ledger (D8): a API o compara com lacre.numero e descarta.
--   4. movimentacao.situacao ganha FALHA: o ledger recusou a remessa em definitivo (o estado do vestígio não mudou).
--      Sem isso a remessa recusada ficaria PENDENTE para sempre.
--   5. O trigger de movimentacao passa a proteger as colunas novas: estado_anterior e remessa_operation_id são
--      imutáveis; lacre_confere é preenchida uma vez (RN03).
ALTER TABLE movimentacao
  ADD COLUMN estado_anterior VARCHAR(30) NULL,
  ADD COLUMN remessa_operation_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN lacre_confere TINYINT(1) NULL,
  ADD UNIQUE KEY uq_movimentacao_remessa_operation (remessa_operation_id),
  ADD CONSTRAINT ck_movimentacao_estado_anterior CHECK (estado_anterior IS NULL OR estado_anterior IN
    ('Reconhecido','Coletado','EmTransporte','Recebido','EmPericia','Periciado','Armazenado','CustodiaComprometida','Descartado'));

ALTER TABLE movimentacao DROP CHECK ck_movimentacao_situacao;
ALTER TABLE movimentacao
  ADD CONSTRAINT ck_movimentacao_situacao CHECK (situacao IN ('PENDENTE','ACEITA','RECUSADA','FALHA'));

DROP TRIGGER trg_movimentacao_bu;
CREATE TRIGGER trg_movimentacao_bu BEFORE UPDATE ON movimentacao FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.tipo <=> NEW.tipo)
       OR NOT (OLD.etapa <=> NEW.etapa)
       OR NOT (OLD.origem_id <=> NEW.origem_id)
       OR NOT (OLD.destino_id <=> NEW.destino_id)
       OR NOT (OLD.criado_por_id <=> NEW.criado_por_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR NOT (OLD.estado_anterior <=> NEW.estado_anterior)
       OR NOT (OLD.remessa_operation_id <=> NEW.remessa_operation_id)
       OR (OLD.lacre_confere IS NOT NULL AND NOT (OLD.lacre_confere <=> NEW.lacre_confere)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em movimentacao';
  END IF;
END;
