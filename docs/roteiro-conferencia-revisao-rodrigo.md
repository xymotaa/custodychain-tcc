# Roteiro de conferência manual: revisão do Rodrigo (R-01 a R-07)

Para conferir no navegador o que os testes automáticos não cobrem (interação de campos, ordenação, links, aparência). Use `VITE_DATA_MODE=mock` (`cd frontend && npm run dev`), senha `demo2026`, e ao começar apague os dados do navegador (a chave do mock mudou para `v7`, então ele recomeça sozinho). Repita os pontos principais no modo `api` quando houver ambiente (VPS).

Estado: ttelas revisadas e aprovadas, **sem conferência visual** feita por pessoa.

1. **Painel (T-02), como `central`:** contadores por estado e "Com não conformidade de lacre"; pendências com "Abrir"; busca por `0016` + Enter; filtros Estado e Tipo; "Limpar filtros"; ordenar por Rótulo, Tipo, Processo/Procedimento e Estado; paginar.
2. **"Seus vínculos", como `externo`, `mp`, `defesa` e `delegado`:** tabela com `número · tipo` e o nome da operação em cinza; "vigente, N vestígios" ou "vencido em dd/mm/aaaa"; usuário sem vínculo vê "Nenhum procedimento vinculado" e o resto do Painel some.
3. **Recebimento (T-04), como `central` e `perito`:** só itens em trânsito para você; aceitar com lacre correto; lacre divergente fora da entrada inicial (aviso rose e "Prosseguir mesmo assim"); lacre divergente na entrada inicial (só "Recusar remessa"); recusar com motivos; a lista recarrega depois de cada ato.
4. **Movimentações (T-05), como `coletor`:** o campo Vestígio é uma lista com busca (digite parte do RE; setas, Enter e Esc, e o Esc não fecha a tela); destino restrito pela regra de destino único (Delegado e MP só à Central); transferir; buscar o histórico por rótulo e por `0016`.
5. **Perícia (T-09), como `perito`:** a lista traz Recebido, Em perícia, Periciado e **Custódia comprometida**; a marca "Com não conformidade de lacre" aparece; no item em Custódia comprometida o botão "Iniciar perícia" existe e o diálogo mostra o aviso curto; percorra iniciar, laudo em PDF, resselar e devolver; abra `#/pericia/:id` direto: a aba Rede **não** deve pedir a lista inteira.
6. **Rótulo como link (R-04):** link para o Verificador para central, perito, externo e admin; **texto simples** para o coletor sem cargo; confira por teclado (Tab e Enter) em T-02, T-04, T-05, T-06, T-07, T-08, T-09 e T-11.
7. **Arquivo (T-06):** buscar `RE-2026-0016`, `re-2026-0016` e `0016` (os três devem achar); número `2026` e trecho do nome do procedimento; hash de 64 caracteres; lacre exato; coleta de/até; Enter e botão; ordenar por Rótulo, Tipo e Processo/Procedimento; paginar; limpar.
8. **Cadastro (T-03):** lista de procedimento com busca (número ou nome; setas, Enter, Esc); cadastrar; o botão "Transferir este vestígio" tem a altura dos outros; "Cadastrar outro" limpa o campo.
9. **Verificador (T-11):** filtros Rótulo, Processo/Procedimento, Estado e Hash; ordenar; a marca de não conformidade aparece; abrir `#/verificador/:id` direto (a Rede **não** deve pedir a lista); "Verificar novamente" e "Conferir arquivo".
10. **Usuários (T-10), como `admin`:** buscar `dpe` (acha `demo.defesa-dpe`); filtrar por cargo, instituição e situação; "Vínculos": conceder pelo campo de busca, tentar duplicar (mensagem de que já tem vínculo vigente), revogar, vínculo com validade; criar usuário (Cargo e Instituição só para advogado).
11. **Destinação (T-07):** como Juiz, determinar (os tipos dependem do cargo); como Central, executar (não pode executar o que ela determinou); as três listas atualizam; como Delegado, "Fora da sua competência" em procedimento que não é inquérito; o Delegado só revoga a própria determinação.
12. **Relatórios (T-08):** escolher o procedimento filtra os comprovantes; limpar volta à lista toda; gerar o relatório e, **durante a geração**, trocar o procedimento (o relatório antigo não pode aparecer); abrir o comprovante e imprimir em PDF; os textos dizem "processo/procedimento".
13. **Estados vazios de quem é sujeito a vínculo:** sem vínculo, "Nenhum procedimento vinculado"; com vínculo em procedimento sem vestígios, "Procedimento vinculado sem vestígios" (T-06, T-08, T-11); com filtro aplicado, mensagem genérica.
14. **Geral:** mudar de página não pisca a tabela; resposta lenta não sobrescreve a mais nova; erro de rede mostra "Tentar novamente"; Enter nos filtros busca e o foco fica visível.

## Pontos que dependem do Rodrigo (sem travar a entrega)
- O BO é um tipo de procedimento ou um campo separado? (R-02)
- A meta de 50 mil vestígios e os tempos bastam? (R-05)
- Nova perícia a partir de Armazenado ou Periciado (P-08, R-06).
- Defensoria (R-07): ele viu o problema acontecer? Em que usuário e tela? O teste automático do fluxo completo **não achou defeito**; a causa mais provável é dado (vínculo vencido ou no usuário errado) ou sessão expirada (30 minutos ociosos).
