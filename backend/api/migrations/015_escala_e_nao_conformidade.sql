-- Autoria: Lucas Barros Mota (2026)
-- Nova migration (001 a 014 não são editadas). Escala das consultas e marca persistente de não conformidade (revisão do Rodrigo, 09/12/2026,
-- R-05 e R-06; SPEC docs/spec-revisao-rodrigo-09-12-2026.md, B10). Só acrescenta: índices, uma coluna gerada, uma coluna de marca e o trigger recriado.
--   1. Índices para os filtros e contadores das listagens paginadas (estado, custodiante, procedimento, coleta, destinatário da remessa, destinação).
--   2. registro_ledger.evento_nome: o nome do evento sem o sufixo `#n` da tentativa (coluna gerada VIRTUAL, sem custo de gravação). O índice
--      da consulta de movimentações é (id, evento_nome, estado, vestigio_id): os eventos de remessa são quase metade da outbox, então o
--      MySQL prefere varrer em ordem de id a usar (evento_nome, id); com as colunas do filtro no índice, a contagem e a página de ids não
--      tocam na linha larga da outbox (envelope assinado). Medido no teste de carga de 09/12/2026 (docs/medicoes/leitura-20261209).
--   3. vestigio.custodia_comprometida: a marca "já teve não conformidade de lacre", que sobrevive a qualquer mudança de estado (a perícia e a
--      reselagem tiram o ESTADO CustodiaComprometida, não a marca). Preenchida para os vestígios existentes: estado CustodiaComprometida ou
--      alguma remessa aceita com lacre divergente. De 1 nunca volta a 0 (trigger), como o ASSET do ledger.
--   4. O trigger de UPDATE de vestigio é recriado com TODAS as proteções da 011 mais a monotonicidade da marca.

ALTER TABLE vestigio
  ADD KEY ix_vestigio_estado (estado, id),
  ADD KEY ix_vestigio_custodiante_estado (custodiante_atual_id, estado),
  ADD KEY ix_vestigio_processo_estado (processo_id, estado),
  ADD KEY ix_vestigio_coleta (data_hora_coleta);

ALTER TABLE movimentacao
  ADD KEY ix_movimentacao_destino_situacao (destino_id, situacao);

ALTER TABLE descarte
  ADD KEY ix_descarte_situacao_vestigio (situacao, vestigio_id);

ALTER TABLE registro_ledger
  ADD COLUMN evento_nome VARCHAR(40) GENERATED ALWAYS AS (SUBSTRING_INDEX(evento, '#', 1)) VIRTUAL,
  ADD KEY ix_registro_ledger_remessas (id, evento_nome, estado, vestigio_id);

ALTER TABLE vestigio
  ADD COLUMN custodia_comprometida TINYINT(1) NOT NULL DEFAULT 0;

UPDATE vestigio v SET v.custodia_comprometida = 1
 WHERE v.estado = 'CustodiaComprometida'
    OR EXISTS (SELECT 1 FROM movimentacao m WHERE m.vestigio_id = v.id AND m.lacre_confere = 0 AND m.situacao = 'ACEITA');

DROP TRIGGER trg_vestigio_bu;

CREATE TRIGGER trg_vestigio_bu BEFORE UPDATE ON vestigio FOR EACH ROW
BEGIN
  IF NOT (OLD.processo_id <=> NEW.processo_id)
       OR NOT (OLD.tipo_vestigio_id <=> NEW.tipo_vestigio_id)
       OR NOT (OLD.descricao <=> NEW.descricao)
       OR NOT (OLD.rotulo_evidencia <=> NEW.rotulo_evidencia)
       OR NOT (OLD.rotulo_conjunto <=> NEW.rotulo_conjunto)
       OR NOT (OLD.hash_sha256 <=> NEW.hash_sha256)
       OR NOT (OLD.criador_id <=> NEW.criador_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR NOT (OLD.atributos <=> NEW.atributos)
       OR (OLD.custodia_comprometida = 1 AND NEW.custodia_comprometida <> 1)
       OR (OLD.asset_ref IS NOT NULL AND NOT (OLD.asset_ref <=> NEW.asset_ref)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em vestigio';
  END IF;
END;
