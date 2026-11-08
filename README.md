# CustodyChain

## Origem e atribuição

Este repositório é derivado de [leandroloffi/CustodyChain](https://github.com/leandroloffi/CustodyChain), de Leandro Loffi (2024). A cópia e a alteração do código foram autorizadas por ele em 23/09/2026, com a condição de citar o trabalho de origem. O repositório público original não integra o resultado da tese de doutorado do autor. Esta versão é modificada por Lucas Barros Mota (Unifesspa, 2026) como parte de um artigo sobre cadeia de custódia de evidências com blockchain. Componentes do Hyperledger `fabric-samples` seguem a Apache License 2.0 e mantêm seus cabeçalhos originais. Detalhes em [NOTICE](NOTICE).

## Demonstração do frontend (modo simulado)

O frontend roda em modo MOCK: dados em `localStorage`, tudo rotulado como simulado, sem backend.

    cd frontend && npm install && npm run dev:demo   # http://localhost:5173
    npm test                                          # testes unitários (node:test)

Roteiro de apresentação (modo simulado e modo api) em [docs/roteiro-demo.md](docs/roteiro-demo.md). O que cada fatia entrega e o que foi (e não foi) validado ao vivo: [docs/](docs/) (`fatia-1` a `fatia-6`).

---

# 1. Download this project
	git clone https://github.com/leandroloffi/CustodyChain

# 2. Install dependencies
	sudo su
 	sudo apt-get install git 
	sudo apt-get install curl
	sudo apt-get install docker-compose
	sudo apt-get install npm
	sudo apt-get install jq
 	sudo apt install python3-distutils-extra
	sudo systemctl start docker
	sudo usermod -a -G docker <username>
	sudo docker --version
	sudo docker-compose --version
	systemctl enable docker

# 3. Rede Fabric e serviços (fluxo seguro via custody.sh)
	# A rede de teste do Fabric é gerenciada à parte (uma vez):
	cd backend/network/
	./network.sh up createChannel -c mychannel -ca
	cd ../..
	# Implanta ou ATUALIZA o chaincode `custodychain` (não derruba a rede):
	./custody.sh deploy-cc
	# Sobe MySQL, wallet, gateway (HTTPS) e API, aplicando as migrations:
	./custody.sh up
	./custody.sh seed        # cria o primeiro administrador (interativo)
	./custody.sh status      # serviços, migrations e fila da outbox
	./custody.sh verificar-trilha   # confere a trilha de auditoria (RN14); 0 íntegra, 1 ruptura
	./custody.sh stop        # para os serviços (não toca na rede Fabric)

	# ATENÇÃO: nunca use `./network.sh down`. Ele remove imagens e contêineres `dev-peer*` do Docker inteiro
	# (filtro global) e já destruiu um laboratório de outro projeto. O custody.sh não o chama.

# 4. Verificador externo (lê só o ledger, pelo peer da Org2)
	# O pacote vem de GET /api/vestigios/:id/pacote-verificacao (perfis que verificam)
	node backend/verificador-externo/verificar.js --pacote pacote.json [--anexo arquivo] [--org 2]

# 5. FRONTEND - PORT 5173
	cd frontend/
	npm install
	VITE_DATA_MODE=api npm run dev -- --host   # contra a API real
	# ou: npm run dev:demo                      # modo simulado (sem backend)
