# Implantação na VPS: revisão do Rodrigo (R-01 a R-07), 09/12/2026

Roteiro da seção E do SPEC `docs/spec-revisao-rodrigo-09-12-2026.md`. **Nada daqui foi executado.** Quem roda é o usuário, na ordem abaixo, conferindo cada passo antes do seguinte. Senhas (contas `demo.*`, portão do site) só o usuário digita; nenhum passo lê nem imprime o `.env`.

O que muda na VPS: chaincode `custodychain` da sequência 1 para a 2 (R-06), migration 015 (índices, `vestigio.custodia_comprometida` e o trigger `trg_vestigio_bu` recriado), API e frontend novos, e os procedimentos `SINTETICO-*` sem vestígio e sem vínculo vigente passam a `ENCERRADO`.

Convenções: `APELIDO` é o apelido de SSH do `~/.ssh/config` (acesso de root por chave), `DOMINIO` é o domínio do site. Os comandos marcados **local** rodam na sua máquina, na raiz do repositório; os marcados **VPS** rodam depois de `ssh APELIDO`, em `/root/custodychain-tcc`.

## 0. Pré-requisitos (local)
- Suítes verdes e **um commit** com tudo o que vai para a VPS (o pacote sai do commit, não da pasta de trabalho).
- `git status --short` vazio, ou só com o que você decidiu deixar de fora.
- Janela de manutenção combinada: entre os passos 2 e 6 o sistema fica fora do ar.

## 1. Pacote do código (local, depois VPS)
**Local:** gera o pacote a partir do commit (o `git archive` só leva arquivos versionados; `.env`, wallet, anexos, `run/` e `certs/` nunca entram). `backend/bin` fica de fora porque já está na VPS e pesa ~280 MB.
```bash
git archive --format=tar.gz -o ~/custodychain-revisao-09-12.tar.gz HEAD -- . ':(exclude)backend/bin'
scp ~/custodychain-revisao-09-12.tar.gz APELIDO:/root/
```
**VPS:** antes de abrir o pacote, guarda o código atual para a volta atrás (sem `.env`, wallet, anexos, certificados, material do Fabric e `node_modules`).
```bash
cd /root && umask 077
tar czf /root/codigo-antes-revisao-09-12.tar.gz \
  --exclude='custodychain-tcc/backend/.env' --exclude='custodychain-tcc/backend/wallet/data' \
  --exclude='custodychain-tcc/backend/api/data' --exclude='custodychain-tcc/backend/run' \
  --exclude='custodychain-tcc/backend/certs' --exclude='custodychain-tcc/backend/network/organizations' \
  --exclude='custodychain-tcc/backend/bin' --exclude='node_modules' custodychain-tcc
tar xzf /root/custodychain-revisao-09-12.tar.gz -C /root/custodychain-tcc
```
**Conferir:** `ls /root/custodychain-tcc/backend/api/migrations/015_escala_e_nao_conformidade.sql` existe; `ls -l /root/custodychain-tcc/backend/.env` continua lá, com a data antiga.

## 2. Parar os serviços e fazer o backup (VPS)
Antes de parar, a fila precisa estar vazia, para o backup não pegar operação no meio:
```bash
cd /root/custodychain-tcc
./custody.sh status
```
**Conferir:** `Outbox ... PENDENTE=0 PROCESSANDO=0 FALHA=0`. Se houver pendência, espere um minuto e repita; FALHA diferente de zero: pare aqui e investigue.

O `stop` derruba também o MySQL; o backup precisa dele, então ele sobe sozinho logo depois (só o contêiner, sem API, wallet nem gateway):
```bash
./custody.sh stop
docker start cctcc-mysql
until [ "$(docker inspect -f '{{.State.Health.Status}}' cctcc-mysql)" = healthy ]; do sleep 2; done
./custody.sh backup
```
O SPEC pedia o backup antes do `stop`; ficou depois porque o backup só é um retrato único (MySQL, wallet e anexos no mesmo instante) com os serviços parados, e o `stop` também para o MySQL.

**Conferir** (o comando já falha alto se algo faltar; o que importa é a última linha `Backup completo em ...`):
```bash
ls -ld /root/backups-custodychain/*/                 # pasta drwx------ (0700); nenhuma terminada em .incompleto
cd /root/backups-custodychain/<AAAAMMDD-HHMMSS>
ls -l                                                # mysql.sql, wallet.db, anexos/, MANIFESTO.sha256, todos -rw------- (0600)
tail -n 1 mysql.sql                                  # -- Dump completed on ...
sha256sum -c --quiet MANIFESTO.sha256 && echo manifesto confere
cd /root/custodychain-tcc
```
O dump roda dentro do contêiner com o papel de DDL; a senha não sai do contêiner. Recomendado: copiar o backup para fora da VPS (**local**: `scp -r APELIDO:/root/backups-custodychain/<AAAAMMDD-HHMMSS> ~/backups-vps/` e `chmod -R go-rwx ~/backups-vps`). Ele contém dados pessoais e as chaves cifradas da wallet.

## 3. Conferir a sequência do chaincode (VPS)
```bash
cd /root/custodychain-tcc/backend/network && bash -c '
  export FABRIC_CFG_PATH="$PWD/../config" PATH="$PWD/../bin:$PATH"; set +u
  source scripts/utils.sh && source scripts/envVar.sh && setGlobals 1 >/dev/null
  peer lifecycle chaincode querycommitted -C mychannel -n custodychain'
cd /root/custodychain-tcc
```
**Conferir:** `Version: 1.0-<hash>, Sequence: 1` (a implantação de 27/11). **Se não for `Sequence: 1`, pare:** a VPS não está no estado que o SPEC supõe e o deploy precisa ser reavaliado. Anote a versão (é a referência da volta atrás).

## 4. Implantar o chaincode na sequência 2 (VPS)
```bash
./custody.sh deploy-cc
```
**Conferir:** a saída diz `Atualizando custodychain em mychannel: 1.0-<hash antigo> (sequência 1) -> 1.0-<hash novo> (sequência 2)` e termina com `implantado ... sequência 2`. Repita o comando do passo 3: agora `Sequence: 2`. Se disser "nada a fazer", o código do chaincode no pacote é o mesmo da VPS: pare e confira o passo 1.

## 5. Subir os serviços e aplicar a migration 015 (VPS)
```bash
./custody.sh up
./custody.sh status
```
**Conferir:** `Migrations aplicadas: ... 014_destinacao_determinada.sql, 015_escala_e_nao_conformidade.sql`; `Proteção RN03 do vestígio (trg_vestigio_bu): presente`; wallet, gateway e API em execução; `FALHA=0`.

## 6. Encerrar os procedimentos SINTETICO-* (VPS)
Primeiro só simula (não escreve nada):
```bash
cd /root/custodychain-tcc/backend/api
npm run procedimentos:encerrar-sinteticos
```
**Conferir:** a lista "Seriam encerrados" tem só `SINTETICO-*` sem vestígio e sem vínculo vigente; os "Mantidos" dizem o motivo (tem vestígio, tem vínculo vigente, já encerrado). Se algo da lista não deve ser encerrado, pare. Estando certo:
```bash
npm run procedimentos:encerrar-sinteticos -- --aplicar
npm run procedimentos:encerrar-sinteticos            # repetir a simulação: "Seriam encerrados: 0"
cd /root/custodychain-tcc
```
Cada encerramento grava `PROCEDIMENTO_ENCERRADO` (entidade `processo`) na trilha; nada é apagado. Não há comando para reabrir.

## 7. Publicar o frontend (local)
```bash
bash docs/publicar-site-vps.sh APELIDO DOMINIO --simular   # mostra o que faria
bash docs/publicar-site-vps.sh APELIDO DOMINIO
```
O script compila em modo `api`, troca `/var/www/custodychain` e guarda a versão anterior em `/var/www/custodychain.antigo`.

## 8. Validação ao vivo (navegador e VPS)
Só leitura leve na VPS: **não** rode `npm run carga:leitura` nem testes de carga lá (a carga roda só no MySQL descartável local; os números estão em `docs/medicoes/leitura-20261209/`).
1. Abrir o site, limpar os dados do navegador e entrar com cada perfil `demo.*` (você digita as senhas). Seguir os pontos de `docs/roteiro-conferencia-revisao-rodrigo.md` no modo `api`: buscas (Arquivo `RE-2026-0016`, `re-2026-0016`, `0016`; Usuários `dpe`), rótulo como link, Painel e "Seus vínculos", Movimentações.
2. R-06: como perito, no item em Custódia comprometida (na demonstração, `RE-2026-0008` se ainda estiver nesse estado), iniciar a perícia; a marca "Com não conformidade de lacre" aparece; no Verificador o item fica **Íntegro** depois que a operação for ancorada.
3. Procedimentos: os `SINTETICO-*` encerrados não aparecem mais nas listas de seleção.
4. Na VPS:
```bash
./custody.sh verificar-trilha     # "Trilha de auditoria íntegra" (saída 0)
./custody.sh status               # FALHA=0 na outbox
```

## 9. Volta atrás
Decida pelo passo em que o problema apareceu. Antes de qualquer volta: `./custody.sh stop`.
- **Frontend** (VPS): `mv /var/www/custodychain /var/www/custodychain.revisao && mv /var/www/custodychain.antigo /var/www/custodychain`. Sem reiniciar nada.
- **Código da API, gateway e wallet** (VPS): `tar xzf /root/codigo-antes-revisao-09-12.tar.gz -C /root` e `./custody.sh up`. A migration 015 só acrescenta (índices, uma coluna com padrão 0 e o trigger com as mesmas proteções), então a API antiga funciona com ela; não existe "desfazer migration". Arquivos novos do pacote (ex.: scripts) ficam na pasta, sem efeito.
- **Chaincode:** não tem volta (o Fabric não rebaixa a sequência). A sequência 2 é compatível com a API antiga: as operações e os payloads não mudaram; muda só a transição `CustodiaComprometida → EmPericia`, que a API antiga não usa, e a marca no ativo.
- **Banco (último recurso):** restaurar o dump do passo 2 desfaz tudo o que foi gravado depois dele, inclusive o encerramento dos `SINTETICO-*`. Só faça se **nenhuma operação de custódia** foi registrada depois do backup; senão o MySQL fica atrás do ledger e o Verificador acusa divergência. Com os serviços parados e o MySQL de pé:
```bash
cd /root/backups-custodychain/<AAAAMMDD-HHMMSS> && sha256sum -c --quiet MANIFESTO.sha256
docker exec -i cctcc-mysql sh -c 'MYSQL_PWD="$MYSQL_DDL_PASSWORD" exec mysql -u"$MYSQL_DDL_USER"' < mysql.sql
```
  O dump recria as tabelas (inclusive triggers e `schema_migrations`) do banco do projeto; a senha também fica dentro do contêiner. (Restauração ensaiada só no MySQL descartável local, em 09/12/2026.)
- **Wallet** (só se a base estiver corrompida, serviços parados; destino = a linha `Wallet: <caminho>` do backup): `install -m 600 /root/backups-custodychain/<AAAAMMDD-HHMMSS>/wallet.db /root/custodychain-tcc/backend/wallet/data/wallet.db`. Uma chave rotacionada depois do backup se perde; prefira não restaurar sem necessidade.
- **Anexos:** nunca são apagados nem alterados (o nome é o sha256), então não precisam voltar; se faltar algum, copie sem sobrescrever para a pasta de origem que o backup mostrou na linha `Anexos: ... de <pasta>` (padrão `backend/api/data/anexos`): `cp -an /root/backups-custodychain/<AAAAMMDD-HHMMSS>/anexos/. /root/custodychain-tcc/backend/api/data/anexos/`.
