# Seeder de dados de demonstração (`seed-demo.js`)

Cria, numa instalação **nova e descartável** (VPS), dados **100% sintéticos** para demonstrar todo o sistema: 9 usuários (todos os perfis
e cargos), 9 procedimentos (inquérito, processo CNJ/TJPA, PIC e notícia de fato), vínculos e 16 vestígios dos 12 tipos do catálogo,
percorrendo o ciclo de custódia até cobrir todos os estados (Coletado, EmTransporte, Recebido, CustodiaComprometida, EmPericia,
Periciado com laudo v2 em PDF, Armazenado e Descartado com recibo), mais uma remessa recusada, uma recusa por lacre divergente na
entrada inicial e determinações de destinação revogadas. Nada é de pessoa ou caso real; toda operação e todo lacre levam a marca
"demonstração" / `DEMO-`. O usuário `demo.defesa-dpe` fica **sem vínculo de propósito** (mostra o 404 do escopo por vínculo).

Tudo passa pela API HTTP real (mesmas regras, wallet, gateway e ledger do frontend). A única escrita direta é o cadastro de
procedimentos por SQL com o pool da própria aplicação (a API não tem rota para isso).

## Como rodar na VPS

Pré-requisito: rede Fabric de pé. Na raiz do repositório:

1. `./custody.sh deploy-cc` (uma vez; ambiente novo começa na sequência 1)
2. `./custody.sh up` (migrations, wallet, gateway e API em `http://127.0.0.1:3020`)
3. Em `backend/api`:

   ```sh
   node --env-file-if-exists=../.env scripts/seed-demo.js --criar-admin
   ```

   O `--criar-admin` gera a senha do administrador (`demo.admin`) com `crypto.randomBytes`, grava no arquivo de credenciais **antes**
   de criar e chama `scripts/seed-admin.js` pela entrada padrão do processo filho (a senha nunca vai em argumento nem em ambiente).
   Se o administrador já existir e estiver no arquivo, omita a opção.

Opções: `--simular` (só imprime o plano; não exige banco, API nem `.env`), `--credenciais <arquivo>` (ou `CCTCC_DEMO_CREDENCIAIS`),
`--api-url <url>` (ou `CCTCC_API_URL`; padrão `http://127.0.0.1:3020`), `--reais <arquivo.json>` (ver "Contas reais"), `--resumo <arquivo>`
(padrão `backend/run/seed-demo-resumo.json`).

## Credenciais

As senhas geradas (>= 14 caracteres, aleatórias) existem **somente** em `~/credenciais-demo.txt` (modo `0600`): login, papel e senha, uma
por linha. Nunca aparecem em stdout, log, argumento ou variável de ambiente. Cada usuário criado pelo admin entra com uma senha
provisória e o seeder conclui a troca obrigatória para uma senha final aleatória, então todos ficam prontos para login e o
`demo.agente` e o `demo.central` já servem ao `npm run medir:latencia`. O administrador da VPS deve ler o arquivo e **trocar as senhas**
(o seeder entra com as do arquivo: para rodá-lo de novo, a senha do `demo.admin` e a dos usuários `demo.*` ali precisam estar atuais).
As contas reais são exceção: ver a seção abaixo.

## Contas reais (`--reais`)

Únicas contas **não fictícias**: as das pessoas do projeto (autor, coautor e orientadores). Todas as demais continuam `demo.*`.

1. Na VPS, crie o arquivo **fora do repositório** (ele tem nomes de pessoas e não pode ser versionado). Exemplo, com nomes FICTÍCIOS:

   ```sh
   (umask 077; cat > ~/usuarios-reais.json <<'JSON'
   [
     { "login": "ana.exemplo",   "nome": "Ana Exemplo Souza" },
     { "login": "bruno.exemplo", "nome": "Bruno Exemplo Lima",  "perfil": "ADMIN" },
     { "login": "carla.exemplo", "nome": "Carla Exemplo Rocha", "perfil": "PERITO" },
     { "login": "davi.exemplo",  "nome": "Davi Exemplo Alves",  "perfil": "EXTERNO", "cargo": "JUIZ" }
   ]
   JSON
   )
   ```

   - `perfil` (padrão `ADMIN`): `ADMIN`, `CENTRAL`, `PERITO`, `COLETOR` ou `EXTERNO`.
   - `cargo`: obrigatório em `EXTERNO` (`JUIZ`, `MINISTERIO_PUBLICO`, `ADVOGADO`), opcional em `COLETOR` (`DELEGADO`), proibido nos demais.
   - `login`: 3 a 60 caracteres (minúsculas, números, `.`, `-`, `_`), sem repetição; `demo.` é reservado às contas fictícias.

2. Em `backend/api` (acrescente `--criar-admin` se o `demo.admin` ainda não existir):

   ```sh
   node --env-file-if-exists=../.env scripts/seed-demo.js --reais ~/usuarios-reais.json
   ```

   O arquivo é validado inteiro antes de qualquer chamada. Com `--simular` dá para conferir sem criar nada.

3. Cada senha **provisória** (aleatória) fica na seção `CONTAS REAIS` de `~/credenciais-demo.txt` (`0600`): login, perfil, nome e
   senha. Entregue a cada pessoa **só a linha dela**, por canal seguro (pessoalmente ou mensageiro com criptografia ponta a ponta;
   não envie o arquivo inteiro).

4. No primeiro login o sistema obriga a pessoa a **trocar a senha**. O seeder não faz essa troca e nunca conhece a senha definitiva
   (depois da troca, a linha provisória do arquivo deixa de valer e pode ser apagada).

Rodar de novo não recria a conta, não regera a senha e não toca nela (relatório: `já existia`). Se o login já existir com outro
perfil ou cargo, isso entra em `falhas` e nada é alterado. Contas `ADMIN` têm visão global. O seeder **não concede vínculo** a
contas reais: o relatório lista quem precisa (magistrado, MP, defesa e delegado), e o admin concede em T-10, botão "Vínculos".
O relatório e os logs citam só os logins, nunca nomes nem senhas.

## Idempotência e retomada

Rodar de novo não duplica: reconhece usuário (`demo.*`), procedimento (número), vínculo e vestígio (lacre `DEMO-*`) e diz no relatório
o que já existia. Um roteiro interrompido continua do último evento confirmado no ledger. Falha em um vestígio vai para o relatório
(`falhas`, código de saída 1) e não impede os demais; basta rodar de novo. O relatório final (contagens por tipo e por estado,
operações, falhas; sem senhas) sai no stdout e em `backend/run/seed-demo-resumo.json`.

## Testes

`npm test` em `backend/api` (arquivo `test/seed-demo.test.js`): roda o seeder inteiro offline contra a pilha em processo.
