-- Autoria: Lucas Barros Mota (2026)
-- Dados de domínio mínimos (catálogos). Nenhum usuário é criado aqui: o login real é outra fatia.
-- Executa uma única vez (controle em schema_migrations), portanto não precisa ser idempotente.

INSERT INTO perfil (id, codigo, nome, metodo_did) VALUES
  (1, 'ADMIN',    'Administrador',       'did:legal:admin'),
  (2, 'CUSTODIA', 'Central de Custódia', 'did:legal:custodian'),
  (3, 'COLETOR',  'Agente Coletor',      'did:legal:delegate'),
  (4, 'PERITO',   'Perito',              'did:legal:expert'),
  (5, 'EXTERNO',  'Órgão Externo',       'did:legal:judge');

INSERT INTO tipo_vestigio (categoria, descricao, area_pericial, exige_hash) VALUES
  ('BALISTICO',        'Arma de fogo',            'Balística',              0),
  ('VEICULO',          'Veículo automotor',       'Engenharia legal',       0),
  ('MATERIAL_GENERICO','Material genérico',       'Criminalística geral',   0),
  ('ANEXO_DIGITAL',    'Mídia digital',           'Computação forense',     1),
  ('DROGA',            'Substância entorpecente', 'Química forense',        0),
  ('PADRAO_CONFRONTO', 'Padrão de confronto',     'Papiloscopia',           0),
  ('SUPORTE',          'Suporte de coleta',       'Criminalística geral',   0);
