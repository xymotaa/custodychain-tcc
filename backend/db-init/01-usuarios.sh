#!/bin/bash
# Autoria: Lucas Barros Mota (2026)
# Roda só na primeira inicialização do volume. Cria os bancos e separa dois papéis:
#   DDL  : dono do esquema; roda as migrations (inclui CREATE TRIGGER).
#   APP  : usado pela API; SOMENTE SELECT, INSERT, UPDATE (RN03: sem DELETE/DROP/ALTER/TRIGGER).
set -euo pipefail

for valor in "$MYSQL_DDL_PASSWORD" "$MYSQL_APP_PASSWORD" "$MYSQL_DDL_USER" "$MYSQL_APP_USER" \
             "$MYSQL_DATABASE" "$MYSQL_TEST_DATABASE"; do
  case "$valor" in
    *\'*|*\\*|*\`*) echo "db-init: valor com aspas, crase ou barra invertida não é aceito." >&2; exit 1 ;;
  esac
done

export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
mysql -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${MYSQL_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS \`${MYSQL_TEST_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER '${MYSQL_DDL_USER}'@'%' IDENTIFIED BY '${MYSQL_DDL_PASSWORD}';
CREATE USER '${MYSQL_APP_USER}'@'%' IDENTIFIED BY '${MYSQL_APP_PASSWORD}';

GRANT ALL PRIVILEGES ON \`${MYSQL_DATABASE}\`.* TO '${MYSQL_DDL_USER}'@'%';
GRANT ALL PRIVILEGES ON \`${MYSQL_TEST_DATABASE}\`.* TO '${MYSQL_DDL_USER}'@'%';

GRANT SELECT, INSERT, UPDATE ON \`${MYSQL_DATABASE}\`.* TO '${MYSQL_APP_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${MYSQL_TEST_DATABASE}\`.* TO '${MYSQL_APP_USER}'@'%';
SQL
