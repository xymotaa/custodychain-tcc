-- Autoria: Lucas Barros Mota (2026)
-- Nova migration (001 a 013 não são editadas). Etapa 2: destinação em TRÊS ATOS e mais tipos de procedimento.
--   1. descarte.fluxo: SOLICITACAO (o fluxo antigo, a Central solicita e outro ator aprova) ou DETERMINACAO (o atual: a
--      autoridade DETERMINA anexando a decisão, a Central custodiante EXECUTA e a autoridade pode REVOGAR a determinação
--      enquanto não executada). As linhas existentes ficam SOLICITACAO. Situações novas: DETERMINADA, EXECUTADA e REVOGADA
--      (PENDENTE e FALHA continuam significando "o ledger ainda não confirmou" e "o ledger recusou").
--   2. Colunas da determinação (determinado_por_id, determinacao_operation_id, numero_documento_decisao, determinada_em) e da
--      execução (executado_por_id, execucao_operation_id, executor_matricula, data_hora_encerramento, recibo_anexo_id,
--      encerramento_hash, que amarra os textos do encerramento ao ledger) e da revogação (revogado_por_id, motivo_revogacao).
--      RN16 também no banco: quem executa não é quem determinou; a determinação não tem solicitante.
--   3. O trigger de UPDATE é recriado com TODAS as proteções da 013. Mudam só duas: numero_documento_encerramento e
--      local_destinacao, que no fluxo novo nascem NULL e são preenchidos na execução, passam a "preenche uma única vez". As
--      colunas novas de execução e de revogação seguem a mesma regra; as da determinação são imutáveis desde o INSERT.
--   4. anexo.tipo aceita RECIBO (recibo do encerramento, anexado na execução) e processo.tipo aceita PIC e NOTICIA_DE_FATO
--      (a coluna é alargada, VARCHAR(10) não comporta NOTICIA_DE_FATO). O tipo continua imutável (trg_processo_bu, 012).

--   5. Correção da 012 (achada ao rodar o esquema no MySQL real): ck_vinculo_vigencia deixava passar a revogação SEM quem e
--      quando (vigente NULL com autor e data NULL avalia como desconhecido, e CHECK só rejeita FALSE). Recriado com
--      `vigente IS NOT NULL` no primeiro ramo, de modo que cada linha avalie para verdadeiro ou falso.

ALTER TABLE descarte DROP CHECK ck_descarte_situacao;

ALTER TABLE descarte
  ADD COLUMN fluxo VARCHAR(12) NOT NULL DEFAULT 'SOLICITACAO',
  ADD COLUMN determinado_por_id BIGINT NULL,
  ADD COLUMN determinacao_operation_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN numero_documento_decisao VARCHAR(60) NULL,
  ADD COLUMN determinada_em DATETIME(6) NULL,
  ADD COLUMN executado_por_id BIGINT NULL,
  ADD COLUMN execucao_operation_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN executor_matricula VARCHAR(30) NULL,
  ADD COLUMN data_hora_encerramento DATETIME(6) NULL,
  ADD COLUMN recibo_anexo_id BIGINT NULL,
  ADD COLUMN encerramento_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN revogado_por_id BIGINT NULL,
  ADD COLUMN motivo_revogacao TEXT NULL,
  ADD UNIQUE KEY uq_descarte_determinacao_operation (determinacao_operation_id),
  ADD UNIQUE KEY uq_descarte_execucao_operation (execucao_operation_id),
  ADD KEY ix_descarte_determinado_por (determinado_por_id),
  ADD KEY ix_descarte_executado_por (executado_por_id),
  ADD KEY ix_descarte_recibo (recibo_anexo_id),
  ADD KEY ix_descarte_revogado_por (revogado_por_id),
  ADD CONSTRAINT fk_descarte_determinado_por FOREIGN KEY (determinado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  ADD CONSTRAINT fk_descarte_executado_por FOREIGN KEY (executado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  ADD CONSTRAINT fk_descarte_recibo FOREIGN KEY (recibo_anexo_id) REFERENCES anexo (id) ON DELETE RESTRICT,
  ADD CONSTRAINT fk_descarte_revogado_por FOREIGN KEY (revogado_por_id) REFERENCES interveniente (id) ON DELETE RESTRICT,
  ADD CONSTRAINT ck_descarte_fluxo CHECK (fluxo IN ('SOLICITACAO','DETERMINACAO')),
  ADD CONSTRAINT ck_descarte_situacao CHECK (situacao IN
    ('PENDENTE','SOLICITADA','APROVADA','RECUSADA','FALHA','DETERMINADA','EXECUTADA','REVOGADA')),
  ADD CONSTRAINT ck_descarte_rn16_execucao CHECK (executado_por_id IS NULL OR executado_por_id <> determinado_por_id),
  ADD CONSTRAINT ck_descarte_fluxo_determinacao CHECK (fluxo <> 'DETERMINACAO' OR (solicitado_por_id IS NULL AND determinado_por_id IS NOT NULL));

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
       OR (OLD.numero_documento_encerramento IS NOT NULL AND NOT (OLD.numero_documento_encerramento <=> NEW.numero_documento_encerramento))
       OR (OLD.local_destinacao IS NOT NULL AND NOT (OLD.local_destinacao <=> NEW.local_destinacao))
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR NOT (OLD.fluxo <=> NEW.fluxo)
       OR NOT (OLD.determinado_por_id <=> NEW.determinado_por_id)
       OR NOT (OLD.determinacao_operation_id <=> NEW.determinacao_operation_id)
       OR NOT (OLD.numero_documento_decisao <=> NEW.numero_documento_decisao)
       OR (OLD.determinada_em IS NOT NULL AND NOT (OLD.determinada_em <=> NEW.determinada_em))
       OR (OLD.executado_por_id IS NOT NULL AND NOT (OLD.executado_por_id <=> NEW.executado_por_id))
       OR (OLD.execucao_operation_id IS NOT NULL AND NOT (OLD.execucao_operation_id <=> NEW.execucao_operation_id))
       OR (OLD.executor_matricula IS NOT NULL AND NOT (OLD.executor_matricula <=> NEW.executor_matricula))
       OR (OLD.data_hora_encerramento IS NOT NULL AND NOT (OLD.data_hora_encerramento <=> NEW.data_hora_encerramento))
       OR (OLD.recibo_anexo_id IS NOT NULL AND NOT (OLD.recibo_anexo_id <=> NEW.recibo_anexo_id))
       OR (OLD.encerramento_hash IS NOT NULL AND NOT (OLD.encerramento_hash <=> NEW.encerramento_hash))
       OR (OLD.revogado_por_id IS NOT NULL AND NOT (OLD.revogado_por_id <=> NEW.revogado_por_id))
       OR (OLD.motivo_revogacao IS NOT NULL AND NOT (OLD.motivo_revogacao <=> NEW.motivo_revogacao)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em descarte';
  END IF;
END;

ALTER TABLE anexo DROP CHECK ck_anexo_tipo;

ALTER TABLE anexo
  ADD CONSTRAINT ck_anexo_tipo CHECK (tipo IN ('FOTOGRAFIA','DOCUMENTO','IMAGEM_FORENSE','LAUDO','AUTORIZACAO','RECIBO','OUTRO'));

ALTER TABLE processo DROP CHECK ck_processo_tipo;

ALTER TABLE processo
  MODIFY tipo VARCHAR(20) NOT NULL DEFAULT 'PROCESSO',
  ADD CONSTRAINT ck_processo_tipo CHECK (tipo IN ('INQUERITO','PROCESSO','PIC','NOTICIA_DE_FATO'));

ALTER TABLE vinculo_processo DROP CHECK ck_vinculo_vigencia;

ALTER TABLE vinculo_processo
  ADD CONSTRAINT ck_vinculo_vigencia CHECK (
    (vigente IS NOT NULL AND vigente = 1 AND revogado_por_id IS NULL AND revogado_em IS NULL)
    OR (vigente IS NULL AND revogado_por_id IS NOT NULL AND revogado_em IS NOT NULL));
