# Laudo por upload de arquivo (PDF)

Autoria: Lucas Barros Mota (2026). Substitui a emissão do laudo por texto (`conclusao`).

## Decisões (aprovadas)
- Só PDF, validado pelos magic bytes `%PDF-` na posição 0 do arquivo já guardado (422 `LAUDO_NAO_E_PDF`); content-type e extensão não valem.
- `hashLaudo` = SHA-256 dos BYTES do PDF (igual a `anexo.hash_sha256`). Ao ledger vão só `hashLaudo`, `hashVestigios`, `laudoVersao` e `laudoAnteriorHash`; o chaincode não mudou.
- Enviar `conclusao` agora é 400 "Parâmetro não aceito". Laudos antigos (texto, `laudo.conteudo` preenchido, sem `anexo_pdf_id`) continuam legíveis em `GET /laudos` e verificáveis (hash do texto aparado).
- Sem migration e sem novo deploy do chaincode: `laudo.anexo_pdf_id` existe desde a 001 e a 014 já aceita `anexo.tipo = 'LAUDO'`.
- Limite de tamanho: o global `ANEXO_LIMITE_MB`.

## Contrato
- `PUT /api/anexos/:sha256`: passou a aceitar o Perito (`emitirLaudo`).
- `POST /api/vestigios/:id/eventos` `{ tipo: 'emitirLaudo', laudo: { nome, tamanho, sha256 } }`. Erros: 422 `ANEXO_NAO_ENVIADO`, 422 `ANEXO_DIVERGENTE`, 422 `LAUDO_NAO_E_PDF`, 409 `LAUDO_REPETIDO` (mesmo sha256 do laudo vigente). Na TX1 grava o anexo `LAUDO` e o laudo já com `anexo_pdf_id` (sem UPDATE).
- `GET /api/vestigios/:id/laudos`: cada item traz `arquivo: { nome, tamanho } | null`; `conteudo` só nos antigos. `laudoVigente` do vestígio também traz `arquivo`.
- `GET /api/vestigios/:id/laudos/:versao/arquivo` (permissão `verificar`, respeita o vínculo): 200 `application/pdf` com `Content-Disposition: attachment`, `Content-Security-Policy: sandbox`; 404 `ARQUIVO_DO_LAUDO_INEXISTENTE` (versão não confirmada, mal formada ou laudo antigo em texto); 409 `ARQUIVO_DO_LAUDO_ALTERADO` (o SHA-256 recalculado do disco não confere; o arquivo não é servido). Todo download concedido grava `LAUDO_BAIXADO` na trilha encadeada, de qualquer perfil; fora do vínculo é 404 e `CONSULTA_EXTERNA_NEGADA`.

## Cuidados
- O anexo do cadastro é o de menor id com tipo fora de `AUTORIZACAO`, `RECIBO` e `LAUDO` (SQL e banco em memória); sem isso o PDF viraria o "anexo do cadastro" de um vestígio sem anexo e o `hashVestigio` recalculado mudaria (Divergente). Há teste de regressão.
- Verificador: o hash do laudo reproduzido é o do arquivo (quando há `anexo_pdf_id`) ou o do texto (antigos), e o PDF vigente é conferido no disco (`ANEXO_AUSENTE` / `ANEXO_ALTERADO`).

## Frontend
- T-09: seletor de PDF (confere `%PDF-`, calcula o SHA-256 e mostra nome, tamanho e hash), lista de laudos em `DataTable` com "Baixar" (novos) e "Ver texto" (antigos). T-08: "Baixar laudo" no card "Laudo vigente", fora da impressão.
- Modo simulado: o arquivo não é guardado (só o hash), sem download.
- Extra só do modo api: `baixarArquivoDoLaudo(vestigioId, versao)`, com `suportaDownloadDeLaudo`.
