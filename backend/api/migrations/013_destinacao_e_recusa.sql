-- Autoria: Lucas Barros Mota (2026)
-- Nova migration (001 a 012 não são editadas). Destinação segundo a Res. 478 do CNJ e recusa de remessa com motivos.
--   1. descarte.tipo passa a aceitar TRANSFERENCIA_DEFINITIVA, DESCARTE, ANALISE_DESTRUTIVA, DEVOLUCAO_INTERESSADO e OUTROS
--      (e mantém DESCARTE e RESTITUICAO, esta só para registros antigos). GUARDA_CONTRAPROVA fica para a etapa 2.
--   2. Dados de encerramento, só no MySQL (nada novo no ledger além do código do tipo): numero_documento_encerramento e
--      local_destinacao. São NULL nas destinações anteriores; a API os exige nas novas. Imutáveis (RN03).
--   3. movimentacao.motivos_recusa (JSON, como atributos na 011): códigos dos motivos da recusa de remessa; o
--      detalhamento livre continua em motivo_recusa. Preenchido uma vez.
--   Os triggers de UPDATE são recriados com TODAS as proteções anteriores (008 e 010) mais as colunas novas.

ALTER TABLE descarte DROP CHECK ck_descarte_tipo;

ALTER TABLE descarte
  MODIFY tipo VARCHAR(30) NOT NULL,
  ADD COLUMN numero_documento_encerramento VARCHAR(60) NULL,
  ADD COLUMN local_destinacao VARCHAR(200) NULL,
  ADD CONSTRAINT ck_descarte_tipo CHECK (tipo IN
    ('DESCARTE','RESTITUICAO','TRANSFERENCIA_DEFINITIVA','ANALISE_DESTRUTIVA','DEVOLUCAO_INTERESSADO','OUTROS'));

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
       OR NOT (OLD.numero_documento_encerramento <=> NEW.numero_documento_encerramento)
       OR NOT (OLD.local_destinacao <=> NEW.local_destinacao)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em descarte';
  END IF;
END;

ALTER TABLE movimentacao ADD COLUMN motivos_recusa JSON NULL;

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
       OR NOT (OLD.data_hora_saida <=> NEW.data_hora_saida)
       OR NOT (OLD.motorista <=> NEW.motorista)
       OR NOT (OLD.placa_veiculo <=> NEW.placa_veiculo)
       OR NOT (OLD.codigo_rastreamento <=> NEW.codigo_rastreamento)
       OR (OLD.lacre_confere IS NOT NULL AND NOT (OLD.lacre_confere <=> NEW.lacre_confere))
       OR (OLD.condicoes_adequadas IS NOT NULL AND NOT (OLD.condicoes_adequadas <=> NEW.condicoes_adequadas))
       OR (OLD.houve_intercorrencia IS NOT NULL AND NOT (OLD.houve_intercorrencia <=> NEW.houve_intercorrencia))
       OR (OLD.motivos_recusa IS NOT NULL AND NOT (OLD.motivos_recusa <=> NEW.motivos_recusa)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em movimentacao';
  END IF;
END;
