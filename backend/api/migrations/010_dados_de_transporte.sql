-- Autoria: Lucas Barros Mota (2026)
-- Nova migration. Dados de transporte (etapa 6, RF13/RF14). `movimentacao` já tinha codigo_rastreamento,
-- data_hora_saida, data_hora_chegada, condicoes_adequadas, houve_intercorrencia e descricao_intercorrencia; faltavam
-- o responsável pelo transporte (motorista) e a placa do veículo. Tudo fica só no MySQL: ao ledger vai somente
-- `transporteHash` (SHA-256 do JSON canônico), e o hashVestigio não muda (RN15).
--   1. movimentacao.motorista e movimentacao.placa_veiculo (NULL: remessas anteriores e remessas sem dados de transporte).
--   2. Os dados da SAÍDA (motorista, placa, rastreamento, saída) são fato da remessa e passam a imutáveis (RN03);
--      os da CHEGADA são gravados uma vez, no recebimento.
ALTER TABLE movimentacao
  ADD COLUMN motorista VARCHAR(120) NULL,
  ADD COLUMN placa_veiculo VARCHAR(8) NULL;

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
       OR (OLD.houve_intercorrencia IS NOT NULL AND NOT (OLD.houve_intercorrencia <=> NEW.houve_intercorrencia)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em movimentacao';
  END IF;
END;
