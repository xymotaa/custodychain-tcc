-- Autoria: Lucas Barros Mota (2026)
-- Proteção de RN03 (nada é apagado nem reescrito) e RNF11, em duas camadas independentes:
--   1. Privilégios: o usuário da aplicação só recebe SELECT, INSERT e UPDATE (ver db-init/01-usuarios.sh).
--   2. Triggers (este arquivo), que valem para QUALQUER usuário, inclusive o de DDL:
--      a) BEFORE DELETE em todas as tabelas de domínio: SIGNAL SQLSTATE '45000'.
--      b) BEFORE UPDATE: bloqueia a alteração das colunas imutáveis (o porquê está acima de cada trigger).
--         "Preenchida uma vez" = pode passar de NULL para um valor, nunca mais mudar.
--      c) log_auditoria é totalmente imutável: qualquer UPDATE é negado.
-- Correção de um fato = novo registro (nova versão, nova movimentação), nunca edição do anterior.

-- perfil: catálogo; código e método DID definem a emissão de DIDs.
-- Imutáveis: codigo, metodo_did.
CREATE TRIGGER trg_perfil_bd BEFORE DELETE ON perfil FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em perfil';
END;

CREATE TRIGGER trg_perfil_bu BEFORE UPDATE ON perfil FOR EACH ROW
BEGIN
  IF NOT (OLD.codigo <=> NEW.codigo)
       OR NOT (OLD.metodo_did <=> NEW.metodo_did) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em perfil';
  END IF;
END;

-- tipo_vestigio: catálogo; a categoria identifica o tipo para sempre.
-- Imutáveis: categoria.
CREATE TRIGGER trg_tipo_vestigio_bd BEFORE DELETE ON tipo_vestigio FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em tipo_vestigio';
END;

CREATE TRIGGER trg_tipo_vestigio_bu BEFORE UPDATE ON tipo_vestigio FOR EACH ROW
BEGIN
  IF NOT (OLD.categoria <=> NEW.categoria) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em tipo_vestigio';
  END IF;
END;

-- processo: o número identifica o processo perante o juízo.
-- Imutáveis: numero, criado_em.
CREATE TRIGGER trg_processo_bd BEFORE DELETE ON processo FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em processo';
END;

CREATE TRIGGER trg_processo_bu BEFORE UPDATE ON processo FOR EACH ROW
BEGIN
  IF NOT (OLD.numero <=> NEW.numero)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em processo';
  END IF;
END;

-- interveniente: identidade: DID, login e chave pública não mudam (a chave só é preenchida uma vez, na ativação).
-- Imutáveis: did, login, criado_em, key_id (após preenchida), public_key_multibase (após preenchida).
CREATE TRIGGER trg_interveniente_bd BEFORE DELETE ON interveniente FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em interveniente';
END;

CREATE TRIGGER trg_interveniente_bu BEFORE UPDATE ON interveniente FOR EACH ROW
BEGIN
  IF NOT (OLD.did <=> NEW.did)
       OR NOT (OLD.login <=> NEW.login)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR (OLD.key_id IS NOT NULL AND NOT (OLD.key_id <=> NEW.key_id))
       OR (OLD.public_key_multibase IS NOT NULL AND NOT (OLD.public_key_multibase <=> NEW.public_key_multibase)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em interveniente';
  END IF;
END;

-- vestigio: o hash ancorado cobre descrição e rótulos; alterá-los invalidaria a prova. asset_ref é definido uma vez.
-- Imutáveis: processo_id, tipo_vestigio_id, descricao, rotulo_evidencia, rotulo_conjunto, hash_sha256, criador_id, criado_em, asset_ref (após preenchida).
CREATE TRIGGER trg_vestigio_bd BEFORE DELETE ON vestigio FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em vestigio';
END;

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
       OR (OLD.asset_ref IS NOT NULL AND NOT (OLD.asset_ref <=> NEW.asset_ref)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em vestigio';
  END IF;
END;

-- anexo: o hash e o caminho garantem que o arquivo referenciado é o arquivo recebido.
-- Imutáveis: vestigio_id, tipo, nome_arquivo, caminho_relativo, hash_sha256, algoritmo, tamanho_bytes, enviado_por_id, enviado_em.
CREATE TRIGGER trg_anexo_bd BEFORE DELETE ON anexo FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em anexo';
END;

CREATE TRIGGER trg_anexo_bu BEFORE UPDATE ON anexo FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.tipo <=> NEW.tipo)
       OR NOT (OLD.nome_arquivo <=> NEW.nome_arquivo)
       OR NOT (OLD.caminho_relativo <=> NEW.caminho_relativo)
       OR NOT (OLD.hash_sha256 <=> NEW.hash_sha256)
       OR NOT (OLD.algoritmo <=> NEW.algoritmo)
       OR NOT (OLD.tamanho_bytes <=> NEW.tamanho_bytes)
       OR NOT (OLD.enviado_por_id <=> NEW.enviado_por_id)
       OR NOT (OLD.enviado_em <=> NEW.enviado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em anexo';
  END IF;
END;

-- lacre: número e vínculo são o fato físico; o desfecho (situacao, rompimento) evolui.
-- Imutáveis: vestigio_id, numero, lacre_anterior_id, aplicado_por_id, aplicado_em.
CREATE TRIGGER trg_lacre_bd BEFORE DELETE ON lacre FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em lacre';
END;

CREATE TRIGGER trg_lacre_bu BEFORE UPDATE ON lacre FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.numero <=> NEW.numero)
       OR NOT (OLD.lacre_anterior_id <=> NEW.lacre_anterior_id)
       OR NOT (OLD.aplicado_por_id <=> NEW.aplicado_por_id)
       OR NOT (OLD.aplicado_em <=> NEW.aplicado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em lacre';
  END IF;
END;

-- movimentacao: quem moveu, o quê e entre quem é fato histórico; só o desfecho (situacao, aprovação, recusa, chegada) evolui.
-- Imutáveis: vestigio_id, tipo, etapa, origem_id, destino_id, criado_por_id, criado_em.
CREATE TRIGGER trg_movimentacao_bd BEFORE DELETE ON movimentacao FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em movimentacao';
END;

CREATE TRIGGER trg_movimentacao_bu BEFORE UPDATE ON movimentacao FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.tipo <=> NEW.tipo)
       OR NOT (OLD.etapa <=> NEW.etapa)
       OR NOT (OLD.origem_id <=> NEW.origem_id)
       OR NOT (OLD.destino_id <=> NEW.destino_id)
       OR NOT (OLD.criado_por_id <=> NEW.criado_por_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em movimentacao';
  END IF;
END;

-- credencial: a emissão é fato; só situacao e validade evoluem (revogação, expiração).
-- Imutáveis: identificador, tipo, titular_id, emissor_id, processo_id, vestigio_id, emitida_em.
CREATE TRIGGER trg_credencial_bd BEFORE DELETE ON credencial FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em credencial';
END;

CREATE TRIGGER trg_credencial_bu BEFORE UPDATE ON credencial FOR EACH ROW
BEGIN
  IF NOT (OLD.identificador <=> NEW.identificador)
       OR NOT (OLD.tipo <=> NEW.tipo)
       OR NOT (OLD.titular_id <=> NEW.titular_id)
       OR NOT (OLD.emissor_id <=> NEW.emissor_id)
       OR NOT (OLD.processo_id <=> NEW.processo_id)
       OR NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.emitida_em <=> NEW.emitida_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em credencial';
  END IF;
END;

-- pericia: o objeto da perícia não muda; designação e andamento evoluem.
-- Imutáveis: vestigio_id, processo_id, solicitada_em.
CREATE TRIGGER trg_pericia_bd BEFORE DELETE ON pericia FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em pericia';
END;

CREATE TRIGGER trg_pericia_bu BEFORE UPDATE ON pericia FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.processo_id <=> NEW.processo_id)
       OR NOT (OLD.solicitada_em <=> NEW.solicitada_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em pericia';
  END IF;
END;

-- laudo: o conteúdo e os hashes são o laudo; correção = nova versão. Assinatura é preenchida uma vez.
-- Imutáveis: pericia_id, numero, versao, laudo_anterior_id, conteudo, hash_laudo, hash_vestigios, criado_em, anexo_pdf_id (após preenchida), assinado_por_id (após preenchida), assinado_em (após preenchida), assinatura_ed25519 (após preenchida).
CREATE TRIGGER trg_laudo_bd BEFORE DELETE ON laudo FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em laudo';
END;

CREATE TRIGGER trg_laudo_bu BEFORE UPDATE ON laudo FOR EACH ROW
BEGIN
  IF NOT (OLD.pericia_id <=> NEW.pericia_id)
       OR NOT (OLD.numero <=> NEW.numero)
       OR NOT (OLD.versao <=> NEW.versao)
       OR NOT (OLD.laudo_anterior_id <=> NEW.laudo_anterior_id)
       OR NOT (OLD.conteudo <=> NEW.conteudo)
       OR NOT (OLD.hash_laudo <=> NEW.hash_laudo)
       OR NOT (OLD.hash_vestigios <=> NEW.hash_vestigios)
       OR NOT (OLD.criado_em <=> NEW.criado_em)
       OR (OLD.anexo_pdf_id IS NOT NULL AND NOT (OLD.anexo_pdf_id <=> NEW.anexo_pdf_id))
       OR (OLD.assinado_por_id IS NOT NULL AND NOT (OLD.assinado_por_id <=> NEW.assinado_por_id))
       OR (OLD.assinado_em IS NOT NULL AND NOT (OLD.assinado_em <=> NEW.assinado_em))
       OR (OLD.assinatura_ed25519 IS NOT NULL AND NOT (OLD.assinatura_ed25519 <=> NEW.assinatura_ed25519)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em laudo';
  END IF;
END;

-- armazenamento: vínculo e entrada são fato; posição, situação e saída evoluem.
-- Imutáveis: vestigio_id, entrada_em.
CREATE TRIGGER trg_armazenamento_bd BEFORE DELETE ON armazenamento FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em armazenamento';
END;

CREATE TRIGGER trg_armazenamento_bu BEFORE UPDATE ON armazenamento FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.entrada_em <=> NEW.entrada_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em armazenamento';
  END IF;
END;

-- descarte: a autorização judicial e quem solicitou são fato; a aprovação e a execução evoluem.
-- Imutáveis: vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, solicitado_por_id, criado_em.
CREATE TRIGGER trg_descarte_bd BEFORE DELETE ON descarte FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em descarte';
END;

CREATE TRIGGER trg_descarte_bu BEFORE UPDATE ON descarte FOR EACH ROW
BEGIN
  IF NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.tipo <=> NEW.tipo)
       OR NOT (OLD.did_magistrado <=> NEW.did_magistrado)
       OR NOT (OLD.autorizacao_anexo_id <=> NEW.autorizacao_anexo_id)
       OR NOT (OLD.solicitado_por_id <=> NEW.solicitado_por_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em descarte';
  END IF;
END;

-- registro_ledger: o envelope assinado e seu hash são a prova a publicar; só o andamento do outbox evolui.
-- Imutáveis: operation_id, tipo_envelope, envelope_json, hash_canonico, comando_json, agregado_id, entidade_origem, registro_origem_id, evento, vestigio_id, criado_em.
CREATE TRIGGER trg_registro_ledger_bd BEFORE DELETE ON registro_ledger FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em registro_ledger';
END;

CREATE TRIGGER trg_registro_ledger_bu BEFORE UPDATE ON registro_ledger FOR EACH ROW
BEGIN
  IF NOT (OLD.operation_id <=> NEW.operation_id)
       OR NOT (OLD.tipo_envelope <=> NEW.tipo_envelope)
       OR NOT (OLD.envelope_json <=> NEW.envelope_json)
       OR NOT (OLD.hash_canonico <=> NEW.hash_canonico)
       OR NOT (OLD.comando_json <=> NEW.comando_json)
       OR NOT (OLD.agregado_id <=> NEW.agregado_id)
       OR NOT (OLD.entidade_origem <=> NEW.entidade_origem)
       OR NOT (OLD.registro_origem_id <=> NEW.registro_origem_id)
       OR NOT (OLD.evento <=> NEW.evento)
       OR NOT (OLD.vestigio_id <=> NEW.vestigio_id)
       OR NOT (OLD.criado_em <=> NEW.criado_em) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em registro_ledger';
  END IF;
END;

-- auditoria_cabeca: apenas ultimo_id e ultimo_hash avançam; a identidade da linha única não muda.
-- Imutáveis: id.
CREATE TRIGGER trg_auditoria_cabeca_bd BEFORE DELETE ON auditoria_cabeca FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em auditoria_cabeca';
END;

CREATE TRIGGER trg_auditoria_cabeca_bu BEFORE UPDATE ON auditoria_cabeca FOR EACH ROW
BEGIN
  IF NOT (OLD.id <=> NEW.id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em auditoria_cabeca';
  END IF;
END;

-- log_auditoria: trilha encadeada por hash (RN14); qualquer alteração quebraria a cadeia.
CREATE TRIGGER trg_log_auditoria_bd BEFORE DELETE ON log_auditoria FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em log_auditoria';
END;

CREATE TRIGGER trg_log_auditoria_bu BEFORE UPDATE ON log_auditoria FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: log_auditoria é imutável';
END;
