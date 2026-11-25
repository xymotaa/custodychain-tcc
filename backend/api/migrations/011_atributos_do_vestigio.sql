-- Autoria: Lucas Barros Mota (2026)
-- Nova migration (001 a 010 não são editadas). Atributos específicos por tipo de vestígio (arma: calibre e número de
-- série; computador: marca, modelo e série; celular: IMEI; veículo: placa e chassi...). O catálogo de campos de cada tipo
-- é backend/contracts/catalogo-de-atributos.json; a API valida e normaliza. Os valores ficam SÓ no MySQL (dado sensível,
-- RN15/RNF17): ao ledger vai somente `atributosHash` (SHA-256 do JSON canônico), opcional em COLETA_REGISTRAR, e o
-- `hashVestigio` não muda (vestígios já ancorados não podem ficar Divergentes).
--   1. vestigio.atributos (JSON, NULL: vestígios anteriores e tipos sem campos).
--   2. Tipos novos do catálogo (munição, arma branca, valores), idempotente pela chave única de `categoria`.
--      Os demais tipos do catálogo já existem desde as migrations 003 e 006.
--   3. `atributos` passa a imutável depois do cadastro (RN03: nada é editado); o trigger de UPDATE é recriado com TODAS
--      as proteções anteriores (002) mais esta.
ALTER TABLE vestigio ADD COLUMN atributos JSON NULL;

INSERT INTO tipo_vestigio (categoria, descricao, area_pericial, exige_hash)
SELECT novo.categoria, novo.descricao, novo.area_pericial, novo.exige_hash FROM (
  SELECT 'MUNICAO' AS categoria, 'Munição, estojo ou projétil' AS descricao, 'Balística' AS area_pericial, 0 AS exige_hash
  UNION ALL SELECT 'ARMA_BRANCA', 'Arma branca', 'Criminalística geral', 0
  UNION ALL SELECT 'VALORES', 'Valores', 'Perícia contábil', 0
) AS novo
WHERE NOT EXISTS (SELECT 1 FROM tipo_vestigio atual WHERE atual.categoria = novo.categoria);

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
       OR (OLD.asset_ref IS NOT NULL AND NOT (OLD.asset_ref <=> NEW.asset_ref)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em vestigio';
  END IF;
END;
