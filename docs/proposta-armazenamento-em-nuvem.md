# Proposta: armazenamento de provas na nuvem

Autoria: Lucas Barros Mota (2026)

**Estado: proposta, não implementada.** Este documento registra uma ideia para evolução futura. Nada aqui existe no código, e nada foi validado, medido nem cotado. O escopo da versão atual congela em 20/11/2026.

## Problema
Hoje a perícia guarda as provas em pendrives, SSDs, HDDs, CDs e mídias semelhantes. O volume chega a terabytes, o que é caro e trabalhoso de manter. Um servidor local foi considerado, mas exige infraestrutura e pessoal dedicado, então a instituição prefere a nuvem. O desejo é gerar um link para os arquivos, de modo que o juiz apenas clique e acesse a prova, com a garantia, registrada na blockchain, de que nenhuma prova foi alterada.

## Ponto de partida no projeto
- O ledger **já guarda só hashes e identificadores**, nunca o arquivo (RN15/RNF17). O hash do anexo vai ao ledger como `anexoSha256`.
- Os arquivos ficam hoje em um volume local, indexado por SHA-256.
- A verificação recalcula o hash e compara com o registrado (T-11 e o verificador externo em `backend/verificador-externo/`).

Portanto a mudança é de **onde o arquivo mora**, e não do modelo de integridade: o arquivo vai para a nuvem e o hash continua na blockchain.

## Solução proposta

### 1. Armazenamento de objetos compatível com S3
- É o meio mais barato de guardar muitos terabytes e o padrão de mercado.
- **Camadas frias:** vestígios no estado "Armazenado" que ninguém consulta mais podem migrar para classes de arquivamento (tipo Glacier). Custam menos e demoram mais para recuperar. Isso combina com o ciclo de custódia do sistema.
- **Preço:** varia por provedor e muda com o tempo. Provedores especializados em armazenamento costumam ser mais baratos que os grandes. Antes de decidir, conferir na tabela vigente: preço por TB armazenado, taxa de saída de dados (egress), retenção mínima e custo de recuperação das camadas frias. Nenhum valor foi levantado aqui.

### 2. Imutabilidade na própria nuvem (WORM)
- Recursos como Object Lock com versionamento impedem apagar ou sobrescrever o objeto durante o prazo de retenção, inclusive para o administrador da conta. **Verificar** se o provedor escolhido oferece e em que modo.
- Resultado: duas proteções independentes. O provedor impede a alteração e o hash no ledger revela qualquer alteração que escape.

### 3. Link para o juiz
O link **não** deve apontar direto para o arquivo.
- Deve abrir a **página de verificação do sistema** (como a T-11): mostra o hash registrado no ledger, recalcula o hash do arquivo e só então libera o download.
- Por baixo, usa uma URL temporária assinada: expira em minutos, é por usuário e fica registrada na auditoria. Um link permanente de prova sigilosa viraria um vazamento.
- A parte contrária ou a perícia independente pode usar o verificador externo (script) para conferir sem confiar no sistema.

### 4. Envio direto, sem passar o terabyte pelo servidor
- O navegador envia em partes (multipart) direto para o bucket, com URL assinada. O envio pode ser retomado se cair.
- O hash precisa ser calculado de forma **incremental (streaming)**. O WebCrypto do navegador não oferece isso por si só, então seria preciso uma biblioteca de hash, ou então usar o checksum SHA-256 que o próprio provedor calcula (confirmar suporte).
- Para imagens de disco muito grandes, uma opção é ancorar no ledger a **raiz de uma árvore de hashes por pedaços (Merkle)**. Permite verificação parcial e retomada. Opcional, e pode render uma contribuição para o artigo.
- Arquivos idênticos podem ser guardados uma vez só, porque a chave do objeto é o próprio SHA-256 (já é o esquema do volume atual).

## Pontos que podem decidir a viabilidade
- **Sigilo e LGPD:** prova judicial tem sigilo e pode exigir dados em território nacional. Confirmar com o jurídico da instituição se nuvem estrangeira é permitida. Existe região em São Paulo em provedores grandes e há provedores brasileiros.
- **Criptografia:** cifrar os objetos com chaves que não fiquem na mesma conta que os dados.
- **Disponibilidade:** a blockchain detecta alteração, mas não recupera um arquivo perdido. É necessária uma cópia em outra região ou em outro provedor.
- **Auditoria periódica:** um job que confere os hashes contra o ledger. Em terabytes, ler tudo custa, então usar os checksums do próprio provedor sempre que possível.

## O que não é recomendado
- **IPFS ou Filecoin públicos:** o conteúdo é público, não há como apagar quando a lei exige e a complexidade é alta.
- **IPFS privado:** exige servidores próprios, que é justamente o que a instituição quer evitar. O projeto antigo (`BaF-CoC-CustodyChain`) usava IPFS privado, e a versão atual o cortou.

## O que mudaria no código (estimativa qualitativa)
- Uma camada de armazenamento trocável (porta e adaptadores): o volume local atual e um adaptador S3-compatível.
- Rotas de URL assinada para envio e para leitura, com auditoria de cada acesso.
- Envio em partes e hash incremental no frontend.
- Política de ciclo de vida (camada fria) ligada ao estado "Armazenado".
- **Fronteira de confiança nova** (o provedor de nuvem): por isso passa pelo `architecture` e pela aprovação do usuário antes de implementar, e exige decisão sobre sigilo, criptografia e redundância.

## Como demonstrar sem contratar nuvem
Rodar o **MinIO** em contêiner, que expõe a mesma API do S3. Dá para implementar e demonstrar o fluxo inteiro (envio em partes, URL assinada, página de verificação) e depois trocar apenas o endereço e as credenciais pelo provedor real. A implantação em nuvem real ficaria descrita como trabalho futuro.

## Pendências de decisão (para quando for implementar)
1. Qual provedor, região e camadas de armazenamento (depende do jurídico e do orçamento).
2. Quem gerencia as chaves de criptografia.
3. Prazo de retenção do WORM e política para descarte (RN11 e destinação final).
4. Estratégia de cópia (segunda região ou segundo provedor).
5. Tamanho máximo esperado por arquivo e se vale a árvore de hashes.
