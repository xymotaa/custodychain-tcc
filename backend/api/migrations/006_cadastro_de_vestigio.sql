-- Autoria: Lucas Barros Mota (2026)
-- Fatia 3 (nova migration: 001 a 005 já foram aplicadas e têm checksum). Só dados de domínio, nenhuma mudança
-- de esquema ou de trigger:
--   1. Tipos de vestígio com os mesmos rótulos que o formulário de cadastro (T-03) oferece. O rótulo
--      (`descricao`) entra no hashVestigio e é lido do MySQL pelo verificador, então precisa ser estável.
--   2. Processos SINTÉTICOS de demonstração, identificados só por pseudônimo (`nome_operacao`). O sistema ainda
--      não tem tela de processos; sem isto o cadastro de vestígio não teria a quem se vincular. Número real de
--      processo nunca vai ao ledger (RN15) nem à tela.
-- Executa uma única vez (controle em schema_migrations).

INSERT INTO tipo_vestigio (categoria, descricao, area_pericial, exige_hash) VALUES
  ('APARELHO_CELULAR',    'Aparelho celular',       'Computação forense',   1),
  ('COMPUTADOR',          'Computador',             'Computação forense',   1),
  ('MIDIA_ARMAZENAMENTO', 'Mídia de armazenamento', 'Computação forense',   1),
  ('DOCUMENTO',           'Documento',              'Documentoscopia',      0),
  ('MATERIAL_BIOLOGICO',  'Material biológico',     'Biologia forense',     0),
  ('ARMA',                'Arma',                   'Balística',            0),
  ('OUTRO',               'Outro',                  'Criminalística geral', 0);

INSERT INTO processo (numero, nome_operacao, orgao_origem, situacao) VALUES
  ('SINTETICO-0001', 'Caso Ipê',    'Órgão sintético de demonstração', 'ATIVO'),
  ('SINTETICO-0002', 'Caso Jatobá', 'Órgão sintético de demonstração', 'ATIVO'),
  ('SINTETICO-0003', 'Caso Buriti', 'Órgão sintético de demonstração', 'ATIVO');
