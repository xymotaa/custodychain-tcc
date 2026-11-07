-- Autoria: Lucas Barros Mota (2026)
-- Fatia 5 (nova migration: 001 a 007 não são editadas). Destinação final em DUAS ETAPAS (D3): a Central SOLICITA
-- anexando a decisão judicial e um ator distinto APROVA ou RECUSA. A tabela `descarte` já tinha o essencial
-- (tipo DESCARTE/RESTITUICAO, anexo de autorização, solicitante, aprovador e o CHECK de RN16); faltava:
--   1. situacao: PENDENTE (intenção gravada na TX1) -> SOLICITADA (o ledger confirmou a solicitação) -> APROVADA ou
--      RECUSADA (o ledger confirmou a resposta); FALHA quando o ledger recusou a solicitação em definitivo.
--   2. solicitacao_operation_id: a operação DESTINACAO_SOLICITAR no ledger; a aprovação e a recusa a citam.
--   3. motivo_recusa: o texto da recusa fica só no MySQL (ao ledger vai o hash, RN15).
--   4. did_magistrado passa a aceitar NULL: quem decide só é conhecido na aprovação (RN20: DID do ator com
--      credencial do perfil autorizado). Depois de preenchido é imutável.
-- RN11: nada é excluído. O trigger de DELETE (002) continua valendo; o de UPDATE é recriado para proteger as colunas
-- novas e a observação, que é fato da solicitação.
ALTER TABLE descarte
  MODIFY did_magistrado VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN situacao VARCHAR(12) NOT NULL DEFAULT 'PENDENTE',
  ADD COLUMN solicitacao_operation_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN motivo_recusa TEXT NULL,
  ADD UNIQUE KEY uq_descarte_solicitacao_operation (solicitacao_operation_id),
  ADD CONSTRAINT ck_descarte_situacao CHECK (situacao IN ('PENDENTE','SOLICITADA','APROVADA','RECUSADA','FALHA'));

DROP TRIGGER trg_descarte_bu;

CREATE TRIGGER trg_descarte_bu BEFORE UPDATE ON descarte FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.tipo <=> NEW.tipo)
       OR (OLD.did_magistrado IS NOT NULL AND NOT (OLD.did_magistrado <=> NEW.did_magistrado))
       OR NOT (OLD.autorizacao_anexo_id <=> NEW.autorizacao_anexo_id)
       OR NOT (OLD.solicitado_por_id <=> NEW.solicitado_por_id)
       OR NOT (OLD.observacao <=> NEW.observacao)
       OR NOT (OLD.solicitacao_operation_id <=> NEW.solicitacao_operation_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em descarte';
  END IF;
END;
