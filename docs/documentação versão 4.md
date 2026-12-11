\documentclass[12pt,a4paper]{article}

% --------------------------------------------------------------- idioma
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[brazil]{babel}

% ---------------------------------------------------- fonte e espacamento
% ABNT NBR 14724: fonte 12, serifada; espacamento 1,5 no corpo
\usepackage{mathptmx}          % Times
\usepackage[scaled=0.92]{helvet}
\usepackage{courier}
\usepackage{setspace}
% permite hifenar identificadores longos em fonte monoespacada
\usepackage[htt]{hyphenat}
\usepackage{indentfirst}

% ABNT NBR 14724: margens 3 cm (esq./sup.) e 2 cm (dir./inf.)
\usepackage[a4paper,left=3cm,top=3cm,right=2cm,bottom=2cm,
            headheight=15pt,headsep=1cm]{geometry}

% --------------------------------------------------------------- tabelas
\usepackage{booktabs}
\usepackage{tabularx}
\usepackage{ltablex}
\usepackage{array}
\usepackage{longtable}
\usepackage{multirow}

% ----------------------------------------------------------------- resto
\usepackage{enumitem}
\usepackage{fancyhdr}
\usepackage{xcolor}
\usepackage{titlesec}
\usepackage{listings}
\usepackage{amssymb}
\usepackage[labelsep=endash,font=small,skip=4pt]{caption}
\usepackage{tikz}
\usetikzlibrary{positioning, shapes.geometric, arrows, fit, calc}
\usepackage[hidelinks]{hyperref}

% ABNT: recuo de paragrafo 1,25 cm; corpo em 1,5 linha
\setlength{\parindent}{1.25cm}
\emergencystretch=2.5em
\onehalfspacing

% ---------------------------------------------------------------- cores
\definecolor{cinzaEsc}{HTML}{333333}
\definecolor{cinzaMed}{HTML}{666666}
\definecolor{cinzaClaro}{HTML}{F2F2F2}
\definecolor{azulLink}{HTML}{1A4D8F}

\hypersetup{
  colorlinks=true,
  linkcolor=cinzaEsc,
  urlcolor=azulLink,
  pdftitle={Cadeia de Custodia com Blockchain - Documento de Projeto Consolidado},
  pdfauthor={Lucas Barros Mota}
}

% ------------------------------------------------------- cabecalho/rodape
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0.4pt}
\renewcommand{\footrulewidth}{0pt}
\fancyhead[L]{\footnotesize Cadeia de Custódia com Blockchain}
\fancyhead[R]{\footnotesize Documentação Técnica}
\fancyfoot[L]{\footnotesize Versão 4.1}
\fancyfoot[R]{\footnotesize Página \thepage}

% ------------------------------------------------- titulos (ABNT NBR 6024)
% secao primaria em caixa alta e negrito; secundaria em negrito;
% tercearia sem negrito. Numeracao alinhada a margem esquerda.
\titleformat{\section}{\normalsize\bfseries\MakeUppercase}{\thesection}{1em}{}
\titleformat{\subsection}{\normalsize\bfseries}{\thesubsection}{1em}{}
\titleformat{\subsubsection}{\normalsize\mdseries}{\thesubsubsection}{1em}{}
\titlespacing*{\section}{0pt}{\baselineskip}{0.5\baselineskip}
\titlespacing*{\subsection}{0pt}{\baselineskip}{0.5\baselineskip}
\titlespacing*{\subsubsection}{0pt}{\baselineskip}{0.5\baselineskip}

% ------------------------------------------ tabelas (padrao IBGE / ABNT)
% sem fios verticais; titulo acima; fonte abaixo; corpo em espaco simples
\keepXColumns
\renewcommand{\arraystretch}{1.15}
\setlength{\tabcolsep}{4pt}
\newcolumntype{L}[1]{>{\raggedright\arraybackslash}p{#1}}
\newcolumntype{C}[1]{>{\centering\arraybackslash}p{#1}}
\newcommand{\sm}{\footnotesize}

% ABNT: informacao qualitativa e "Quadro"; dado numerico e "Tabela"
\DeclareCaptionType{quadro}[Quadro][Lista de quadros]
\renewcommand{\listfigurename}{Lista de ilustrações}
\renewcommand{\contentsname}{Sumário}
\captionsetup[quadro]{position=above, justification=raggedright,
                      singlelinecheck=false, labelfont=bf, labelsep=endash}
\captionsetup[table]{position=above, justification=raggedright,
                     singlelinecheck=false, labelfont=bf}
\captionsetup[figure]{position=below, justification=centering,
                      singlelinecheck=false}

% "Fonte:" sob a tabela, conforme NBR 14724
\newcommand{\fonte}[1]{%
  \par\vspace{2pt}\noindent{\footnotesize Fonte: #1}\par\vspace{4pt}}

% ambiente padronizado: titulo, corpo em espaco simples, fonte
\newenvironment{tabelaabnt}[2]% #1 = rotulo, #2 = titulo
  {\begin{table}[htbp]\centering\singlespacing\small
   \caption{#2}\label{#1}}
  {\end{table}}

% marcadores de permissao
\newcommand{\sims}{$\checkmark$}
\newcommand{\naos}{\textemdash}
\newcommand{\nunca}{$\times$}

% --------------------------------------------------------------- listings
\lstdefinestyle{caixa}{
  basicstyle=\ttfamily\scriptsize,
  float=false,
  aboveskip=10pt,
  belowskip=10pt,
  backgroundcolor=\color{cinzaClaro},
  frame=single,
  rulecolor=\color{cinzaMed},
  framesep=6pt,
  xleftmargin=0pt,
  breaklines=true,
  showstringspaces=false,
  columns=fullflexible,
  keepspaces=true
}
\lstset{style=caixa}

% ------------------------------------------------------------- listas
\newenvironment{quadroabnt}[2]{%
  \begingroup\singlespacing\footnotesize
  \captionof{quadro}{#2}\label{#1}}%
  {\endgroup\fonte{Elaborado pelo autor.}}

\newenvironment{alineas}{%
  \begin{enumerate}[label=\alph*),leftmargin=1.6em,itemsep=2pt]}{\end{enumerate}}

% ------------------------------------------------------------- diagramas
\tikzset{
  >=stealth,
  bloco/.style={draw, rounded corners=1.5pt, align=center, inner sep=5pt, font=\small},
  larga/.style={bloco, text width=0.86\textwidth},
  meia/.style={bloco, text width=0.38\textwidth},
  estado/.style={draw, rounded corners=3pt, font=\scriptsize, align=center,
                 text width=2.15cm, minimum height=7.5mm, inner sep=2pt},
  terminal/.style={estado, double, double distance=1pt},
  rot/.style={font=\scriptsize, inner sep=2pt}
}

\newcommand{\nota}[1]{%
  \par\medskip
  \noindent\fcolorbox{cinzaMed}{cinzaClaro}{%
    \begin{minipage}{\dimexpr\textwidth-2\fboxsep-2\fboxrule}
      \small #1
    \end{minipage}}%
  \par\medskip
}

\begin{document}

% =====================================================================
% CAPA
% =====================================================================
\begin{titlepage}
\centering
\vspace*{2.5cm}

{\Huge\bfseries Cadeia de Custódia de Evidências\\[0.3cm] com Blockchain\par}

\vspace{0.8cm}
{\Large Documentação Técnica\par}
\vspace{0.3cm}
{\large Artigo científico --- produto de software como artefato\par}

\vspace{2.5cm}

\begin{tabular}{@{}ll@{}}
\toprule
\textbf{Tipo de documento} & Documentação técnica de produto de software \\
\textbf{Versão} & 4.1 \\
\textbf{Tipo de trabalho} & Artigo, com produto de software como artefato \\
\textbf{Entregas} & Documentação técnica, demonstração funcional \\
                  & e registro no INPI \\
\textbf{Autor} & Lucas Barros Mota \\
\textbf{Instituição} & Unifesspa --- FACSI \\
\textbf{Situação do produto} & Em desenvolvimento \\
\textbf{Data de emissão} & 25/11/2026 \\
\bottomrule
\end{tabular}

\vfill
{\large 9 de dezembro de 2026\par}
\end{titlepage}

% =====================================================================
\listoffigures
\newpage

\listofquadro
\newpage

\tableofcontents
\newpage

% =====================================================================
\section*{Histórico de versões}

\begin{quadroabnt}{qua:historico}{Histórico de versões deste documento}
\begin{tabularx}{\textwidth}{|L{0.09\textwidth}|L{0.14\textwidth}|X|}
\hline
\textbf{Versão} & \textbf{Data} & \textbf{Alterações} \\ \hline
3.0 & 23/09/2026 & Documento de projeto consolidado: decisões D-01 a D-18, requisitos, modelo de dados, telas e plano, sobre a arquitetura ASP.NET Core MVC. \\ \hline
4.0 & 08/11/2026 & Atualização para o sistema como implementado: SPA Svelte e API Node.js no lugar do ASP.NET; identidade custodiada com login e senha; \textit{chaincode} \texttt{custodychain} com operações assinadas; \textit{gateway} v2 sobre HTTPS; fila assíncrona idempotente; perícia com reselagem; verificador externo; rede Fabric 3.1.5 fixada; quadro de situação de validação; fora do MVP: fracionamento e unificação, XML, alertas de prazo, \textit{backup}, nuvem. Trabalho passa a ser um artigo. \\ \hline
4.1 & 27/11, 09/12 e 11/12/2026 & Ajustes da entrega do protótipo e alinhamento com a Resolução 478/2024 (CONSEP) e com a dissertação de qualificação. (a) O administrador deixa de autorizar destinação final (D-28); cargo do perfil externo (migração 009); dados de transporte e \textit{hash} opcional de transporte no ledger (migração 010); conferência prévia do lacre antes do recebimento; ferramenta de medição de latência; terminologia \textquotedblleft vestígios\textquotedblright; correção de RF13 e RF51 (D-21). (b) Atributos específicos por tipo de vestígio, com \textit{hash} opcional no ledger (D-37, migração 011). (c) Papéis jurídicos (Delegado, Magistrado, Ministério Público e Defesa), vínculo do usuário ao procedimento, consulta registrada na trilha, tipo do procedimento e recusa de remessa com motivos enumerados (D-31 a D-34 e D-36; migrações 012 e 013). (d) Destinação final em três atos --- determinar, executar e revogar --- com \textit{hash} do encerramento no ledger, que substitui a D-27 (D-35; migração 014 e \textit{chaincode} em sequência 3); o Ministério Público passa a cadastrar a FAV (D-38); lacre divergente é recusa na chegada inicial e não conformidade depois (D-39). (e) Laudo por arquivo PDF no lugar do texto (D-43). (f) \textit{Chaincode} com cargo na credencial de permissão, fechamento do fluxo antigo de destinação, guarda para depósito e contraprova e destino único das remessas do Delegado e do Ministério Público (D-40 a D-42 e D-44), implementado e validado em processo, ainda não implantado. (g) Ferramenta de medição com Hyperledger Caliper, implementada e não executada. Itens (b) a (g) com a suíte automatizada aprovada; validação ao vivo pendente (Quadro~\ref{qua:validacao}). (h) Em 09/12/2026, revisão do protótipo pelo coorientador (R-01 a R-07): busca, paginação e ordenação no servidor em todas as listas, com meta de 50 mil vestígios medida em teste de carga; procedimento identificado pelo número; rótulo do vestígio como atalho ao verificador; perícia a partir da custódia comprometida, com marca persistente de não conformidade; quadro \textquotedblleft Seus vínculos\textquotedblright; cópia de segurança (D-45 a D-50; migração 015; \textit{chaincode} alterado, ainda não implantado). (i) Em 11/12/2026, procedimento informado pelo número no cadastro do vestígio, criado se não existir (D-51, R-08), e redesenho visual do sistema. \\ \hline
\end{tabularx}
\end{quadroabnt}

\medskip
\noindent As decisões D-19 a D-44, os requisitos com marcação \textbf{A} ou \textbf{N} e o
Quadro~\ref{qua:validacao} registram o que mudou. Nada neste documento afirma
medição própria de desempenho: a ferramenta de medição ainda não foi construída.

\newpage

% =====================================================================
\section{Trabalhos relacionados e posicionamento}
\label{sec:relacionados}

Quatro trabalhos formam a base direta deste projeto. Dois são brasileiros e
tratam explicitamente da Lei nº 13.964/2019; dois são internacionais e tratam do
problema genérico da cadeia de custódia digital.

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Comparativo dos trabalhos relacionados e posicionamento deste projeto}\label{qua:comparativo}
\begin{tabularx}{\textwidth}{|L{0.17\textwidth}|L{0.20\textwidth}|L{0.19\textwidth}|X|L{0.15\textwidth}|}
\hline
\textbf{Trabalho} & \textbf{Escopo} & \textbf{Plataforma} & \textbf{Papéis} & \textbf{Validação} \\ \hline
Loffi (2025) \newline UFSC, tese &
Cadeia digital entre operadores do direito &
Hyperledger Fabric, SSI, DIDs W3C &
Seis: \texttt{judge}, \texttt{delegate}, \texttt{expert}, \texttt{lawyer}, \texttt{prosecutor}, \texttt{admin} &
Protótipo funcional com latência medida \\ \hline
Silva (2024) \newline UTFPR, dissertação &
Identificação e coleta (etapas 1 a 4) &
Ethereum, Solidity, PoA, IPFS &
Três: criador, dono, envolvidos &
Contrato de prova de conceito, dados simulados \\ \hline
Nascimento (2024) \newline UFSC, dissertação &
Dados telemáticos obtidos por ordem judicial &
Rede de consórcio totalmente permissionada &
Administrador, investigador, provedor, interessados &
Protótipo de interface e diagnóstico institucional \\ \hline
Rana \textit{et al.} (2023) \newline IEEE Access &
Proteção genérica de evidência judicial &
Polygon (camada 2), Solidity, IPFS &
Quatro, em cadeia de aprovação: criador, super, admin, usuário &
Contrato em rede de teste, com custo em \textit{gas} medido \\ \hline
\textbf{Este trabalho} &
\textbf{Dez etapas do art. 158-B e a central de custódia do 158-E} &
\textbf{Fabric, com \textit{chaincode}, \textit{gateway} e \textit{wallet} próprios} &
\textbf{Cinco perfis (administrador, central, coletor, perito, órgão externo), mapeados ao \texttt{did:legal} e à extensão \texttt{custodian}} &
\textbf{Sistema operacional, medição própria} \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Aporte de cada um a este projeto}

\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item \textbf{Loffi}: a arquitetura de referência --- funções do \textit{chaincode}, contrato REST do \textit{gateway}, esquema de cifragem da \textit{wallet} e o método \texttt{did:legal}. É a especificação implementada neste trabalho, com reuso autorizado apenas da rede de teste e código próprio nos demais componentes (Seção~\ref{sec:componentes}).
  \item \textbf{Silva}: o \textit{Lacre Digital}, adotado como conteúdo mínimo da credencial (Seção~\ref{sec:fav}), e a discussão sobre proteção de dados.
  \item \textbf{Nascimento}: o critério formal de escolha da rede (Seção~\ref{sec:belotti}) e o padrão de arquivamento off-chain.
  \item \textbf{Rana \textit{et al.}}: a aprovação em dois passos com segregação de funções e a medição de custo por transação.
\end{itemize}

\subsection{Onde este trabalho se distingue}

Nenhum dos quatro cobre a Central de Custódia física prevista no art.~158-E,
nem as etapas de recebimento, processamento, armazenamento e descarte com
custodiante identificado. Silva encerra na coleta; Loffi opera no plano da
credencial digital entre operadores do direito; Nascimento trata de dados
telemáticos obtidos junto a provedores, não de vestígio físico; Rana
\textit{et al.} tratam de evidência judicial genérica, sem vínculo com
legislação brasileira.

A lacuna é consistente e confirmada por omissão em quatro trabalhos
independentes. É ela que a extensão \texttt{did:legal:custodian} preenche.

A divisão de trabalho com a dissertação de Oscar (2027) é a seguinte: a
dissertação propõe o framework BaF-CoC, a arquitetura de referência e o
enquadramento normativo, incluindo a especificação da extensão; a este trabalho
cabe implementá-la, medi-la e reportar o que a implementação revela sobre a
proposta. A contribuição aqui é o artefato executável e a evidência empírica,
não o método.

\subsection{Justificativa formal da escolha de rede}
\label{sec:belotti}

A pergunta ``por que blockchain e não um banco de dados com log assinado?'' é
respondida pelo critério de decisão sistematizado por Belotti (2019) a partir da
revisão de mais de trezentos trabalhos técnicos, e aplicado por Nascimento (2024)
ao mesmo domínio. O percurso pelo diagrama, neste caso, é:

\begin{enumerate}[leftmargin=1.6em,itemsep=1pt]
  \item É necessário compartilhar o estado de um livro-razão entre partes? \textbf{Sim} --- perícia, polícia, Ministério Público e Judiciário.
  \item Há mais de um participante escrevendo registros? \textbf{Sim.}
  \item A manutenção da rede cabe a um grupo definido de participantes? \textbf{Sim.}
  \item O livro-razão precisa ser verificável por terceiros? \textbf{Sim} --- a defesa precisa auditar a cadeia.
  \item A confidencialidade é requisito? \textbf{Sim} --- dados de investigação em curso.
\end{enumerate}

O percurso conduz a uma rede totalmente permissionada, o que corrobora a
escolha por Hyperledger Fabric. O argumento quantitativo complementar vem de
Rana \textit{et al.} (2023): em rede pública ou de camada 2, cada registro de
evidência consome \textit{gas} e portanto tem custo monetário recorrente ---
a função de criação de evidência medida pelos autores consome mais de cem mil
unidades de \textit{gas} por chamada. Em rede permissionada não há esse custo,
o que é decisivo para um sistema que grava sete eventos por vestígio.

\subsection{Proteção de dados e imutabilidade}
\label{sec:lgpd}

Silva (2024) identifica uma tensão que este trabalho herda e precisa declarar: a
LGPD assegura o direito ao esquecimento e a eliminação de dados pessoais,
enquanto a blockchain é projetada para impedir exatamente isso. O conflito não
tem solução puramente técnica.

Neste projeto a tensão é mitigada, não resolvida, pelo modelo híbrido da
Seção~\ref{sec:ledger}: nenhum dado pessoal ou conteúdo de caso é gravado no ledger --- apenas
identificadores, hashes e credenciais. A eliminação de dados pessoais ocorre no
armazenamento off-chain, sem quebrar o encadeamento. O registro on-chain passa a
provar que um dado existiu e não foi alterado, sem revelar o dado. A
cripto-exclusão (\textit{crypto-shredding}), em que a chave de decodificação é
destruída tornando o dado matematicamente inacessível, fica registrada como
evolução, não como escopo.

\subsection{Rede Blockchain Brasil}

A Rede Blockchain Brasil, criada em 2022 por acordo entre o BNDES e o Tribunal
de Contas da União, é uma rede público-permissionada nacional para aplicações
de interesse público, com governança própria e código aberto. Sua existência dá
precedente institucional brasileiro à hipótese de consórcio entre perícia,
polícia, Ministério Público e Judiciário. O MVP não se integra a ela, mas a
registra como destino natural da evolução.

% =====================================================================
\section{Decisões consolidadas}
\label{sec:decisoes}

\subsection{Decisões}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Decisões de projeto consolidadas}\label{qua:decisoes}
\begin{tabularx}{\textwidth}{|L{0.055\textwidth}|L{0.27\textwidth}|X|}
\hline
\textbf{\#} & \textbf{Decisão} & \textbf{Justificativa} \\ \hline
\endhead
D-01 & Padrão MVC com implementação de blockchain & Definido na reunião de 08/09. Na v4 a camada web é uma SPA com API (ver D-03) \\ \hline
D-02 & Reaproveitar a rede Fabric e a base de \textit{chaincode} de Loffi (2025), com autorização expressa, e estendê-las & Autorização concedida pelo autor em 23/09/2026, tendo como única condição a referência ao trabalho. A rede de teste foi reconstruída neste repositório com versões fixadas (D-19). O \textit{chaincode} público não corresponde à arquitetura descrita na tese e permanece no repositório sem uso; o \textit{chaincode} \texttt{custodychain} é autoria própria. Ver Seção~\ref{sec:componentes} \\ \hline
D-03 & SPA em Svelte 5 (Vite e Tailwind) e API em Node.js (Express), no lugar de ASP.NET Core MVC e .NET 10 & Decisão do autor: o desenho da versão em ASP.NET foi considerado inadequado, e Node.js unifica a pilha com \textit{gateway}, \textit{wallet} e \textit{chaincode}. Desvio da v3 \\ \hline
D-04 & MySQL 8.4 como banco relacional, com SQL puro e sem ORM & O MySQL foi mantido e roda em contêiner sem atrito no Linux; o EF Core deixa de existir. Migrações em arquivos \texttt{.sql} versionados \\ \hline
D-05 & Ambiente totalmente local, isolado, sem nuvem & Dados de investigação; e o MVP não precisa de infraestrutura externa. O armazenamento de binários em nuvem fica como proposta de evolução \\ \hline
D-06 & Automatizar a emissão de credencial de evidência & Etapa manual na tese original; é requisito RF49 \\ \hline
D-07 & Relatórios visuais, com PDF gerado pela impressão do navegador; XML fora do MVP & O usuário final não é técnico e o relatório precisa servir de peça processual. A impressão evita dependência nova \\ \hline
D-08 & Integração via REST: a API Node.js consome o \textit{gateway} por \texttt{fetch} sobre HTTPS, com CA local & O \textit{gateway} é camada de abstração entre a aplicação e o \textit{chaincode}, de modo que a aplicação nunca fale com o ledger diretamente. O contrato REST passou a ser próprio (rotas \texttt{/v2}, com operações assinadas) e deixa de ser idêntico ao de Loffi (2025) \\ \hline
D-09 & Modelo híbrido on-chain e off-chain & O chaincode gerencia DIDs e credenciais verificáveis, não um ledger genérico de vestígios. Ver Seção~\ref{sec:ledger} \\ \hline
D-10 & Chamadas ao ledger de forma assíncrona, com estado intermediário na interface & Latências medidas na tese de Loffi (2025): 2.364~ms para emissão, 2.381~ms para atualização, 1.070~ms para verificação. Bloquear a requisição HTTP nesses tempos inviabiliza a usabilidade. Medição própria desta implementação: pendente \\ \hline
D-11 & Descartar o Hyperledger Composer como base de código & Projeto descontinuado e arquivado desde 2019. Permanece apenas como referência bibliográfica \\ \hline
D-12 & Implementar a extensão \texttt{did:legal:custodian} especificada no framework BaF-CoC & O \texttt{did:legal} define seis subgrupos e nenhum cobre o custodiante da central. A extensão é proposta na dissertação de Oscar (2027); a este trabalho cabe implementá-la e validá-la. Ver Seção~\ref{sec:perfis} \\ \hline
D-13 & Adotar o \textit{Lacre Digital} de Silva (2024) como conteúdo mínimo da credencial de custódia & Sete campos publicados e citáveis, incluindo os rótulos que resolvem fracionamento e unificação. Ver Seção~\ref{sec:fav} \\ \hline
D-14 & Separar criação de aprovação, com segregação de funções & Padrão de Rana \textit{et al.} (2023): quem cria um registro não o aprova. Aplica-se à remessa, ao recebimento e à destinação final \\ \hline
D-15 & Escrever as funções de identidade, credencial e custódia do \textit{chaincode} & O repositório público implementa registro de ativo 5W2H, sem DIDs, credenciais verificáveis ou controle de acesso. As funções necessárias não existem lá e foram escritas no \textit{chaincode} \texttt{custodychain} \\ \hline
D-16 & \textit{Revogada.} Substituída pela D-02 após a autorização de 23/09/2026 & A restrição de não consultar o repositório existia enquanto não havia licença. Com autorização expressa, o reuso é lícito e a atribuição é a condição \\ \hline
D-17 & Adotar serialização determinística com ordenação recursiva de chaves antes de toda gravação de estado & Padrão já empregado por Loffi (2025). Converge com defeito identificado nesta implementação, em que o tipo \texttt{json} do MySQL reordenava chaves e inviabilizava reproduzir o resumo criptográfico \\ \hline
D-18 & Trabalho acadêmico: artigo, com produto de software como artefato & As entregas continuam sendo documentação técnica, demonstração funcional e registro no INPI. Norma aplicável ao artigo: a confirmar \\ \hline
D-19 & Rede Fabric criada a partir deste repositório, com versões fixadas: peer e orderer 3.1.5, \textit{fabric-ca} 1.5.12 & Reprodutibilidade (RNF19). A tentativa com peer 2.5.9 subiu a rede, mas falhou ao construir o \textit{chaincode} pelo socket do Docker 29 (\textit{broken pipe}); o peer 3.1.5 construiu. A causa exata não foi confirmada \\ \hline
D-20 & Identidade custodiada: login por usuário e senha; a chave Ed25519 do usuário fica na \textit{wallet}, cifrada por chave derivada da senha de login, e é destravada só durante a sessão & Remove a criação visível de DID e o código de pareamento. Troca o modelo de identidade autossoberana estrita por identidade descentralizada custodiada. Desvio da v3 (RF01, RF03, RNF15, RNF18) \\ \hline
D-21 & Toda escrita no ledger é uma operação assinada de esquema fechado, enfileirada em uma \textit{outbox} idempotente & O \textit{chaincode} decide (credencial vigente, perfil, custodiante, RN16); a API só pré-valida. Substitui a credencial de cadeia de custódia por transição (RF51) \\ \hline
D-22 & A transferência também parte de Recebido, Periciado e CustodiaComprometida; a recusa volta ao estado anterior & Permite ao perito devolver o vestígio à Central (art.~158-F) e fecha o fluxo até Armazenado. A v3 não previa o caso \\ \hline
D-23 & Custódia comprometida é persistente: o vestígio que chega comprometido continua comprometido em qualquer recebimento posterior & Evita que um recebimento com lacre conferindo apague o comprometimento. A v3 não previa o caso \\ \hline
D-24 & Iniciar a perícia rompe o lacre, com justificativa; a reselagem é uma operação própria (\texttt{LACRE\_RESSELAR}) & Segue o documento (rompimento, exame, laudo, novo lacre). Enquanto o lacre estiver rompido, o ledger recusa remessa e guarda \\ \hline
D-25 & O \textit{hash} do vestígio cobre também o local e o instante da coleta & Torna detectável a adulteração de campos exigidos pelo formulário de coleta (RF08 e RF09) \\ \hline
D-26 & Verificador externo próprio, que confia só no ledger, e pacote de verificação emitido pela API & Atende RNF16 e RF52: terceiro sem acesso ao sistema consulta o peer da Org2 e confere dados, cadeia e assinaturas \\ \hline
D-27 & \textit{Substituída pela D-35.} Destinação final em duas etapas: a Central solicita anexando a decisão judicial; o órgão externo, com cargo de Juiz, aprova ou recusa, sempre ator distinto & Aplicava a RN16 e a RN20 à destinação. As operações \texttt{DESTINACAO\_SOLICITAR}, \texttt{\_APROVAR} e \texttt{\_RECUSAR} permanecem no \textit{chaincode} só para o histórico \\ \hline
D-28 & O administrador só gere identidade e audita: não autoriza destinação final nem pratica ato de custódia & O \textit{chaincode} rejeita (\texttt{CC\_NAO\_AUTORIZADO}) a aprovação ou recusa feita por administrador. Alinha o artefato à Figura 6 da dissertação \\ \hline
D-29 & O perfil externo tem cargo (Juiz, Ministério Público ou Advogado); quem decide a destinação é definido pelo cargo (revisada pela D-31 e pela D-35) & O cargo é rótulo imposto na camada de aplicação (403 \texttt{CARGO\_SEM\_PERMISSAO}), não no \textit{chaincode}; quem chamar o \textit{chaincode} diretamente com credencial externa não é barrado pelo cargo. Limitação declarada \\ \hline
D-30 & Dados de transporte ficam no MySQL; o ledger recebe só um \textit{hash} opcional (\texttt{transporteHash}) na remessa e no recebimento & Mantém RN15 e não altera o \textit{hash} do vestígio, então os vestígios já ancorados continuam íntegros \\ \hline
D-31 & Papéis jurídicos como combinação de perfil e cargo: Delegado é Coletor com cargo Delegado; Magistrado é Externo com cargo Juiz; Ministério Público é Externo com cargo Ministério Público; Defesa é Externo com cargo Advogado e instituição OAB ou DPE (opcional); Agente coletor é Coletor sem cargo & Evita um perfil novo para cada autoridade e preserva a credencial de permissão do \textit{chaincode} (que só conhece o perfil). O cargo é imposto na API (403 \texttt{CARGO\_SEM\_PERMISSAO}); o \textit{chaincode} aplica o teto do perfil, e quem o chamar direto com a credencial não é barrado pelo cargo (limitação já declarada na D-29). Revisa a D-29 \\ \hline
D-32 & Vínculo do usuário ao procedimento: Externo e Delegado só enxergam os procedimentos para os quais têm vínculo vigente. Só o administrador concede e revoga, com documento (portaria, ofício, procuração, decisão ou outro, com \textit{hash} SHA-256) e validade opcional. Admin, Central, Perito e Agente coletor veem tudo & Atende ao princípio de que a autoridade só acessa o que está habilitada a acessar, sem dar ao administrador poder sobre a custódia. Recurso fora do vínculo responde 404, igual ao inexistente, para não revelar a existência; as listas são filtradas na consulta SQL. Nenhum vínculo nasce da migração: os Externos já existentes ficam sem acesso até o administrador vincular \\ \hline
D-33 & Cada leitura feita por quem está sujeito a vínculo grava \texttt{CONSULTA\_EXTERNA} ou \texttt{CONSULTA\_EXTERNA\_NEGADA} na trilha encadeada & Rastreia o acesso externo (RN14); se o registro falhar, a leitura falha (500) em vez de passar sem rastro. O modo simulado não grava esse registro \\ \hline
D-34 & O procedimento tem tipo imutável: inquérito, processo, procedimento investigatório criminal (PIC) ou notícia de fato. O Delegado só decide em inquérito; o Magistrado decide em qualquer tipo; o Ministério Público e a Defesa nunca decidem & Confirmado pelo orientador em 25/11/2026: o inquérito é pré-processo e não tem juiz, e o Magistrado decide onde estiver habilitado pelo vínculo. A Resolução 478 (art.~9º, §1º) admite boletim de ocorrência, inquérito policial ou PIC na requisição de exame. Os tipos PIC e notícia de fato foram liberados na migração 014; não há cadastro de procedimento, que continua semeado \\ \hline
D-35 & Destinação final em três atos: a autoridade \textbf{determina} (anexando a decisão), a Central \textbf{executa} (documento, local, data e hora, responsável com matrícula e recibo opcional) e a autoridade pode \textbf{revogar} a determinação ainda não executada. Quem determina não executa (RN16). Operações \texttt{DESTINACAO\_DETERMINAR}, \texttt{DESTINACAO\_EXECUTAR} e \texttt{DESTINACAO\_REVOGAR}. Substitui a D-27 & A decisão autoriza; a destinação só ocorre com o lançamento do movimento na Central (devolve, arquiva ou descarta), conforme o orientador (25/11/2026). Quem decide assina primeiro, e a assinatura vai ao ledger, o que preserva o não-repúdio. O ledger guarda o tipo, o \textit{hash} da decisão, os DIDs de quem determinou e de quem executou e o \textit{hash} do encerramento; documento, local, matrícula e recibo ficam no MySQL, e o verificador recalcula o \textit{hash} do encerramento a partir do banco. A revogação segue a hierarquia confirmada pelo orientador em 26/11/2026 (\textquotedblleft Delegado obedece juiz\textquotedblright): o Magistrado revoga qualquer determinação; o Delegado só revoga a que ele mesmo determinou. É mudança de contrato do \textit{chaincode} (sequência 3). Com a D-41, o fluxo antigo deixa de ser aceito para escrita no próximo \textit{deploy}. Desvio da v3 \\ \hline
D-36 & Recusa de remessa com ao menos um dos oito motivos enumerados e detalhamento opcional; ao ledger vai somente o \textit{hash} da justificativa (motivos ordenados e detalhamento) & Atende ao termo de recusa da Resolução 478 (art.~9º, §2º) e mantém RN15 \\ \hline
D-37 & Atributos específicos por tipo de vestígio (12 tipos: arma de fogo, munição, arma branca, computador, aparelho celular, mídia de armazenamento, veículo, documento, droga, material biológico, valores e outro), validados contra um catálogo único; os valores ficam só no MySQL e ao ledger vai um \textit{hash} opcional (\texttt{atributosHash}) & Responde ao retorno de quem leu a documentação (calibre e número de série da arma, IMEI do celular, placa e chassi do veículo). Não altera o \textit{hash} do vestígio, então os vestígios já ancorados continuam íntegros \\ \hline
D-38 & O Ministério Público, na qualidade de Externo com cargo, cadastra a FAV e encaminha o vestígio à Central & A Resolução 478 (art.~8º, §1º, VIII, e art.~9º) prevê que o Ministério Público também apreende, requisita exame e entrega vestígios. O \textit{chaincode} aceita o perfil Externo em \texttt{COLETA\_REGISTRAR} e \texttt{REMESSA\_CRIAR}; a API restringe ao cargo Ministério Público e ao procedimento vinculado. Juiz e Advogado recebem 403 \\ \hline
D-39 & Lacre divergente na chegada inicial à Central é recusa; depois de iniciada a cadeia pela Central é não conformidade. Revisa a RN21 & Resposta do orientador em 26/11/2026, alinhada à Resolução 478 (art.~8º, §4º, e art.~9º, §2º): a recusa interrompe e devolve à autoridade requisitante; a não conformidade registra e segue. A regra é aplicada pela API e, no \textit{chaincode} do próximo \textit{deploy}, também pelo ledger (\texttt{CC\_LACRE\_DIVERGENTE\_NA\_ENTRADA}, D-40); na sequência 3, hoje implantada, o ledger ainda aceita o recebimento divergente (limitação do R-17). Os oito motivos enumerados de recusa não incluem lacre ou embalagem divergente; hoje o usuário marca o mais próximo (\texttt{VESTIGIO\_INCOMPATIVEL}) e o detalhamento já vem preenchido \\ \hline
D-40 & O cargo do usuário passa a ser uma \textit{claim} \texttt{cargo} da credencial de permissão, assinada pelo administrador (RN07), e o \textit{chaincode} impõe as regras que dependem dele; cargo ausente nega (\textit{fail-closed}) & Até a sequência 3 o ledger só conhecia o perfil, e todo Externo tinha o mesmo método de DID, de modo que Juiz, Ministério Público e Defesa eram indistinguíveis; as regras de cargo só valiam pela API (R-17). Passam ao ledger: só o Ministério Público, entre os Externos, cadastra e encaminha; só o Juiz (Externo) ou o Delegado (Coletor) determina e revoga destinação; o Delegado só determina a devolução ao interessado e só revoga a que ele mesmo determinou; recebimento com lacre divergente vindo de Coletado é recusado. Ficam só na API o tipo do procedimento (\textquotedblleft Delegado só em inquérito\textquotedblright) e o vínculo, que existem só no MySQL. Códigos novos \texttt{CC\_CARGO\_SEM\_PERMISSAO} e \texttt{CC\_LACRE\_DIVERGENTE\_NA\_ENTRADA}. Implementado e validado em processo; implantação só em ambiente novo, na sequência 1, e não na rede da demonstração (D-2 do registro de decisões de 27/11/2026). Desvio da v3 \\ \hline
D-41 & As operações \texttt{DESTINACAO\_SOLICITAR}, \texttt{DESTINACAO\_APROVAR} e \texttt{DESTINACAO\_RECUSAR}, do fluxo da D-27, deixam de ser aceitas para escrita no \textit{chaincode} & Na sequência 3 uma solicitação da Central seguida de uma aprovação de qualquer Externo ou Coletor ainda leva o vestígio a Descartado, sem passar pelos três atos e sem conferir o cargo; a API não oferece mais esse caminho, mas o ledger o aceita. Passam a \texttt{CC\_OPERACAO\_DESCONHECIDA}; os registros antigos continuam legíveis. Numa eventual atualização da rede existente, não pode haver solicitação pendente do fluxo antigo, pois ficaria presa. Desvio da v3 \\ \hline
D-42 & Depósito e guarda para contraprova no \textit{chaincode}: tipos \texttt{DEPOSITO} e \texttt{GUARDA\_CONTRAPROVA}, determinados só pelo Juiz; a execução mantém o vestígio Armazenado e grava a guarda vigente & Resposta do orientador em 26/11/2026 (P-06): o depósito é distinto da devolução, e o vestígio fica guardado na Central. Implementado só no ledger; a API continua recusando os tipos (400) e a T-07 ainda não os oferece, o que é a fase 2, sem novo \textit{deploy}. A saída de Armazenado para nova perícia continua fechada, à espera da decisão do orientador (P-08). Desvio da v3 \\ \hline
D-43 & O laudo é emitido por envio de um arquivo PDF, e o \textit{hash} do laudo é o SHA-256 dos bytes do arquivo & Pedido do usuário em 27/11/2026. O arquivo e o nome ficam só no servidor e ao ledger vai só o \textit{hash}, como na decisão da determinação (RN15, RNF17), de modo que qualquer pessoa confere o arquivo contra o ledger com um cálculo de SHA-256 e a assinatura do Perito passa a cobrir os bytes exatos. O servidor recalcula o \textit{hash} e confere o prefixo \texttt{\%PDF-} no início do arquivo, sem confiar no tipo informado pelo cliente; o limite é o dos anexos (25 MB). A emissão por texto deixa de existir; os laudos antigos em texto continuam legíveis e verificáveis. O download do laudo vigente, na T-09 e na T-08, é permitido a quem verifica e é registrado na trilha (\texttt{LAUDO\_BAIXADO}). Sem migração e sem alteração do \textit{chaincode}. Desvio da v3 \\ \hline
D-44 & O Delegado e o Ministério Público só enviam vestígios à Central de Custódia, nunca ao Perito & Regra do coorientador em 27/11/2026 (Delegado $\rightarrow$ Transporte $\rightarrow$ Custódia). Aplicada pela API, pelo \textit{mock} e pela interface e, no \textit{chaincode} do próximo \textit{deploy}, pelo ledger, que confere o perfil do destino na credencial vigente do destinatário. O Agente coletor sem cargo mantém Central e Perito, à espera da confirmação do coorientador (P-09). Desvio da v3 \\ \hline
D-45 & Toda lista do sistema é paginada, filtrada e ordenada no servidor (padrão de 20 itens, máximo de 100 por página); o Painel recebe da API só os agregados; as movimentações têm consulta própria; listas de seleção grandes viram campo com busca & Revisão do coorientador em 09/12/2026 (R-05): o sistema deve receber \textquotedblleft milhares\textquotedblright{} de vestígios, e as telas baixavam a lista inteira. Meta adotada: 50 mil vestígios, com p95 de até 150~ms (10 mil) e 300~ms (50 mil) por listagem e até 1~s com 10 clientes simultâneos. Os parâmetros, limites e ordenações estão congelados em \texttt{backend/contracts/consultas.json}, conferido contra a API e o frontend por testes de paridade. Índices na migração 015. Medido em 09/12/2026 (Quadro~\ref{qua:validacao}). Desvio da v3 \\ \hline
D-46 & Busca nas telas de Arquivo, Verificador e Usuários: rótulo (RE ou RC completo ou trecho, sem diferenciar maiúsculas; o formato completo usa o índice único), número ou nome do procedimento, \textit{hash} do vestígio ou de anexo, responsável, categoria, lacre (exato) e período da coleta; usuários por nome ou login, perfil, cargo, instituição e situação & Revisão do coorientador em 09/12/2026 (R-01, R-03 e R-05). A busca roda ao confirmar. O escopo de vínculo (RN22) vale na contagem e na página; quem é sujeito a vínculo tem cada busca registrada na trilha (RN23) \\ \hline
D-47 & O procedimento é identificado por \textquotedblleft número $\cdot$ tipo\textquotedblright, com o nome da operação como informação secundária; o rótulo das telas passa a \textquotedblleft Processo/Procedimento\textquotedblright{} & Revisão do coorientador em 09/12/2026 (R-02): o identificador é o número do processo judicial ou do procedimento policial, não o nome da operação. Revoga a regra anterior de nunca exibir o número real: ele só aparece a quem já vê o procedimento (visão global, ou procedimentos vinculados, RN22). O pseudônimo sai dos contratos da API. Os procedimentos sintéticos antigos sem vestígio e sem vínculo vigente são encerrados por um \textit{script} idempotente, com registro na trilha. O boletim de ocorrência como tipo próprio depende do coorientador (P-10) \\ \hline
D-48 & O rótulo do vestígio (RE) é um atalho para o Verificador em todas as telas, para quem pode verificar; para quem não pode, é texto & Revisão do coorientador em 09/12/2026 (R-04). Os botões \textquotedblleft Verificar\textquotedblright{} continuam; os contadores do Painel não são clicáveis \\ \hline
D-49 & A perícia pode partir da custódia comprometida, e o vestígio ganha uma marca persistente de não conformidade de lacre, que nunca é removida & Revisão do coorientador em 09/12/2026 (R-06): a regra anterior impedia periciar um item com histórico de divergência de lacre. A transição \textbf{CustodiaComprometida $\rightarrow$ EmPericia} entra no \textit{chaincode}, na API, no frontend e no \textit{mock}. No ledger o ativo ganha \texttt{custodiaComprometida: true}, ausente quando não há não conformidade (os ativos antigos ficam íntegros); no MySQL, a coluna \texttt{vestigio.custodia\_comprometida}, que um gatilho impede de voltar a zero (migração 015); o verificador acusa \texttt{NAO\_CONFORMIDADE\_OMITIDA} se o banco omitir a marca registrada no ledger. Item com a marca, ao ser recebido de novo, volta a CustodiaComprometida (extensão da D-23). A nova perícia a partir de Armazenado ou Periciado continua fechada (P-08). \textit{Chaincode} alterado, não implantado; entra no próximo \textit{deploy} (R-19). Desvio da v3 \\ \hline
D-50 & Quadro \textquotedblleft Seus vínculos\textquotedblright{} para quem é sujeito a vínculo, e cópia de segurança pelo comando \texttt{./custody.sh backup} & Revisão do coorientador em 09/12/2026 (R-07): um membro da Defensoria não via dados depois de vinculado. O teste do fluxo completo da Defensoria não achou defeito no código; a causa provável é de dado (vínculo vencido ou concedido a outro usuário). O quadro lista os vínculos vigentes e vencidos do próprio usuário, com validade e a quantidade de vestígios dos vigentes, e as listas vazias explicam o motivo. A cópia de segurança grava o banco, a \textit{wallet} e os anexos com permissão restrita e manifesto de \textit{hashes}, sem imprimir senha \\ \hline
D-51 & No cadastro do vestígio, o procedimento é informado pelo número (texto livre) e pelo tipo: se o número já existe, o vestígio entra nele; se não existe, o procedimento é criado no envio do cadastro, com o nome da operação opcional. Quem é sujeito a vínculo e cria o procedimento recebe um vínculo de criação; número existente sem vínculo é recusado & Pedido do coorientador em 11/12/2026 (R-08): o cadastro estava preso à lista de procedimentos pré-existentes. A API (\texttt{POST /api/processos}) cria ou reaproveita de forma idempotente (o número é único; em corrida, prevalece um só). O número é normalizado (maiúsculas, espaços) e, com 20 dígitos, passa à forma do número único do CNJ; dígito verificador do CNJ divergente gera só aviso. O vínculo de criação (Delegado, Ministério Público) tem como documento um termo de registro gerado pelo sistema e é identificável e revogável pelo administrador na T-10. Número existente sem vínculo: 403 \texttt{PROCEDIMENTO\_SEM\_VINCULO}, sem revelar tipo nem nome, com a consulta negada na trilha. Criação e vínculo vão à trilha encadeada na mesma transação. Sem migração e sem mudança no \textit{chaincode} (o procedimento existe só no banco da aplicação); o \textit{hash} do vestígio não muda, porque o procedimento é resolvido antes do cálculo. Desvio da v3 \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Pendências}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Pendências de decisão}\label{qua:pendencias}
\begin{tabularx}{\textwidth}{|L{0.06\textwidth}|X|L{0.26\textwidth}|}
\hline
\textbf{\#} & \textbf{Pendência} & \textbf{Prazo} \\ \hline
P-01 & Destino dos binários grandes. \textbf{Decidida:} volume local indexado por SHA-256; IPFS cortado do MVP. Armazenamento em nuvem fica como proposta futura (Seção~\ref{sec:arquivamento}). & Decidida \\ \hline
P-02 & Assinatura do laudo. \textbf{Decidida:} a operação \texttt{LAUDO\_EMITIR} é assinada com a chave Ed25519 do perito na \textit{wallet}; ICP-Brasil fica como evolução. & Decidida \\ \hline
P-03 & Registro no INPI: autor (pessoa física) e titular (instituições). Requisito da modalidade, não item acessório & \textbf{Caminho crítico} \\ \hline
P-04 & Se o MVP sobe Fabric real ou usa \textit{mock}. \textbf{Decidida:} Fabric real, recriado e validado em 08/11/2026 (Quadro~\ref{qua:validacao}). A demonstração em modo simulado continua disponível, rotulada como tal. & Decidida \\ \hline
P-05 & Quem pode revogar uma determinação de destinação ainda não executada. \textbf{Decidida} em 26/11/2026: o Magistrado revoga qualquer uma; o Delegado só a que ele determinou (D-35). & Decidida \\ \hline
P-06 & \textquotedblleft Depósito\textquotedblright{} (art.~14 da Resolução 478). \textbf{Resposta do orientador} em 26/11/2026: é um tipo distinto da devolução, em que o vestígio fica guardado na Central até a destinação ou o descarte. Como a execução atual sempre leva o vestígio a Descartado, o depósito (e a guarda para contraprova, de mesma semântica) exige mudança no \textit{chaincode}; implementado no \textit{chaincode} (D-42) para um único novo \textit{deploy} (R-19). Hoje a API recusa o tipo. & Parcial: ledger pronto, API e T-07 na fase 2 \\ \hline
P-07 & Incluir um motivo de recusa de lacre ou embalagem divergente entre os oito motivos enumerados (D-39). Muda o rol e o \textit{hash} da justificativa. & A confirmar com o orientador \\ \hline
P-08 & A contraprova precisa sair de Armazenado para uma nova perícia? Hoje a transição \textbf{Armazenado $\rightarrow$ EmTransporte} está fechada, e a guarda mantém o vestígio Armazenado. Abri-la altera a máquina de estados no \textit{chaincode}, na API e na interface, e a RN19; só cabe no mesmo \textit{deploy} se decidida antes dele. & Aberta: pergunta ao orientador \\ \hline
P-09 & O Agente coletor sem cargo também só envia à Central, como o Delegado e o Ministério Público (D-44)? Hoje mantém Central e Perito. & Aberta: pergunta ao coorientador \\ \hline
P-10 & O boletim de ocorrência vira um tipo próprio de procedimento ou um campo do procedimento (D-47)? A meta de 50 mil vestígios e os tempos da D-45 bastam? O item com a marca de não conformidade deve voltar a Recebido depois da perícia, em vez de CustodiaComprometida (D-49)? O vínculo de criação para Delegado e Ministério Público (D-51) é aceitável? & Aberta: perguntas ao coorientador (09/12 e 11/12/2026) \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

% =====================================================================
\section{Arquitetura alvo}
\label{sec:arquitetura}

\begin{figure}[!ht]
\centering
\begin{tikzpicture}
  \node[larga] (nav) at (0,0)
    {\textbf{Navegador} \\[1pt] {\footnotesize SPA Svelte 5 $\cdot$ Vite $\cdot$ Tailwind}};
  \node[larga] (app) at (0,-2.1)
    {\textbf{API de aplicação --- Node.js (Express)} \\[2pt]
     {\footnotesize rotas $\rightarrow$ casos de uso $\rightarrow$ repositórios, sobre domínio puro} \\[2pt]
     {\footnotesize sessão $\cdot$ permissões $\cdot$ \textbf{\textit{outbox} assíncrona} $\cdot$ verificador $\cdot$ auditoria}};
  \node[meia] (db) at (-3.9,-4.9)
    {\textbf{MySQL 8.4} \\[1pt] {\footnotesize Estado operacional \\ SQL puro, dezessete tabelas}};
  \node[meia] (gw) at (3.9,-4.9)
    {\textbf{Wallet e Gateway} \\[1pt] {\footnotesize Node.js $\cdot$ SQLite cifrado \\ gateway sobre HTTPS}};
  \node[meia] (fab) at (3.9,-7.1)
    {\textbf{Hyperledger Fabric 3.1.5} \\[1pt] {\footnotesize chaincode custodychain \\ DIDs, credenciais e operações}};

  \draw[<->] (nav) -- node[rot, right]{HTTP/JSON, proxy \texttt{/api}} (app);
  \draw[<->] ($(app.south)+(-3.9,0)$) -- node[rot, left]{SQL} (db.north);
  \draw[<->] ($(app.south)+(3.9,0)$) -- node[rot, left]{\texttt{fetch} (HTTPS e loopback)} (gw.north);
  \draw[<->] (gw) -- node[rot, right]{Fabric Gateway SDK} (fab);
\end{tikzpicture}
\caption{Arquitetura em camadas}
\label{fig:arquitetura}
\fonte{Elaborado pelo autor.}
\end{figure}

A API depende de portas, não de implementações: o domínio (\texttt{domain}) é puro,
os casos de uso (\texttt{application}) recebem repositórios por injeção, e a
infraestrutura (\texttt{infra}) concentra o acesso a MySQL, \textit{wallet} e
\textit{gateway}, com a composição em um único módulo. O cliente do \textit{gateway} e
a \textit{outbox} são os únicos pontos que conhecem o ledger; nenhuma tela nem caso
de uso o chama diretamente. Isso permite testar as regras de negócio com bancos e
ledger substitutos, sem contêineres, e trocar a rede sem alterar a interface.

O \textit{chaincode} aceita apenas as operações assinadas de esquema fechado abaixo;
qualquer outro nome é recusado com o código \texttt{CC\_OPERACAO\_DESCONHECIDA}. A
lista é fonte única: o \textit{gateway} recusa antes de gastar uma transação, e um
teste do \textit{chaincode} garante que ela coincide com a política de custódia.

\noindent
\begin{minipage}{\textwidth}
\begin{lstlisting}
COLETA_REGISTRAR     REMESSA_CRIAR        REMESSA_RECEBER      REMESSA_RECUSAR
PERICIA_INICIAR      LACRE_RESSELAR       LAUDO_EMITIR         GUARDA_REGISTRAR
DESTINACAO_DETERMINAR DESTINACAO_EXECUTAR DESTINACAO_REVOGAR
\end{lstlisting}
\end{minipage}

\noindent
Somente essas 11 operações são emitidas pela aplicação (D-35). Na sequência 3, hoje implantada, o \textit{chaincode} mantém ainda \texttt{DESTINACAO\_SOLICITAR}, \texttt{DESTINACAO\_APROVAR} e \texttt{DESTINACAO\_RECUSAR}, do fluxo da D-27, para ler o histórico e recusar nova solicitação enquanto houver determinação pendente; o \textit{chaincode} do próximo \textit{deploy} deixa de aceitá-las para escrita, e o conjunto de operações cai de 14 para 11 (D-41); a API e a interface deixaram de emiti-las, e um pedido desses tipos recebe 400. O vocabulário aceito no escopo das credenciais de permissão ainda reserva nomes de versões anteriores (\texttt{PERICIA\_RECEBER}, \texttt{LACRE\_ROMPER} e \texttt{AMOSTRA\_*}); o \textit{chaincode} os rejeita na execução, e um teste automatizado garante essa rejeição.

\subsection{Endpoints do gateway consumidos pela aplicação}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Endpoints do gateway consumidos pela aplicação}\label{qua:endpoints}
\begin{tabularx}{\textwidth}{|L{0.07\textwidth}|L{0.42\textwidth}|X|}
\hline
\textbf{Método} & \textbf{Rota} & \textbf{Uso no sistema} \\ \hline
GET & \texttt{/saude} & Estado do gateway e da conexão com o Fabric \\ \hline
POST & \texttt{/v2/bootstrap/admin} & Criação única do primeiro administrador \\ \hline
GET & \texttt{/v2/governanca/identidades} & Administradores ativos registrados no ledger \\ \hline
GET & \texttt{/v2/dids/:did} & Resolver o DID de um ator \\ \hline
POST & \texttt{/v2/dids/pending} & Cadastro de usuário pelo administrador (DID pendente) \\ \hline
POST & \texttt{/v2/dids/:did/activate} & Ativação do DID \\ \hline
POST & \texttt{/v2/dids/:did/rotate-key} & Rotação de chave na troca de senha \\ \hline
POST & \texttt{/v2/dids/:did/recover-key} & Recuperação de chave pelo administrador \\ \hline
POST & \texttt{/v2/dids/:did/revocations} & Revogação de DID \\ \hline
POST & \texttt{/v2/credenciais/permissao} & Emitir credencial de permissão \\ \hline
POST & \texttt{/v2/credenciais/:credencialId/revogar} & Revogar credencial de permissão \\ \hline
GET & \texttt{/v2/credenciais/:credencialId/verificar} & Verificar vigência e revogação \\ \hline
GET & \texttt{/v2/credenciais/:credencialId} & Ler credencial \\ \hline
POST & \texttt{/v2/operacoes} & Submeter operação assinada (gatilho de cada etapa) \\ \hline
GET & \texttt{/v2/operacoes/:operationId} & Consultar o resultado de uma operação \\ \hline
GET & \texttt{/v2/ativos/:assetRef} & Estado do vestígio no ledger \\ \hline
GET & \texttt{/v2/ativos/:assetRef/historico} & Linha do tempo do vestígio no ledger \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
O contrato REST acima é próprio desta implementação e substitui o publicado por
Loffi (2025), que tinha catorze rotas e não previa operações assinadas, rotação de
chave nem política de domínio no \textit{chaincode}. A comparabilidade com a tese
passa a ser conceitual (DIDs e credenciais verificáveis), não de contrato. A
especificação de cada componente está na Seção~\ref{sec:componentes}.


% =====================================================================
\section{Componentes a implementar}
\label{sec:componentes}

A SPA e a API são apenas as camadas superiores. Abaixo delas existem três
componentes que este trabalho também constrói: o \textit{chaincode}, o
\textit{gateway} e a \textit{wallet}. Esta seção especifica os três.

\subsection{Origem dos componentes e atribuição}
\label{sec:reuso}

O autor da arquitetura de referência, Leandro Loffi, concedeu autorização
expressa em 23 de setembro de 2026 para cópia e alteração de seu repositório
público, tendo como única condição a referência ao trabalho. Esta seção
registra o que foi reaproveitado e o que é autoria própria, separação que
sustenta o registro de programa de computador previsto na modalidade.

\begin{quadroabnt}{qua:origem}{Origem dos componentes do produto}
\begin{tabularx}{\textwidth}{|L{0.26\textwidth}|L{0.17\textwidth}|X|}
\hline
\textbf{Componente} & \textbf{Origem} & \textbf{Observação} \\ \hline
Rede Fabric de teste & Loffi (2025) & Canal, organizações, material criptográfico e \textit{scripts} de subida, reaproveitados e alterados: versões fixadas, remoção do \texttt{networkDown} global e comandos \texttt{fabric-up} e \texttt{fabric-reset} (autoria própria) \\ \hline
Chaincode \texttt{basic} & Loffi (2025) & Mantido no repositório sem uso. O \textit{chaincode} \texttt{custodychain} é autoria própria \\ \hline
Registro de ativo 5W2H & Loffi (2025) & Referência conceitual; não reaproveitado no \texttt{custodychain}, que guarda só identificadores e \textit{hashes} \\ \hline
Serialização determinística & Conceito de Loffi (2025) & Ordenação recursiva de chaves antes de gravar estado (D-17); implementação própria (JSON canônico \texttt{c14n-v1}) \\ \hline
Funções de identidade e credencial do \textit{chaincode} & Autoria própria & Não existem no repositório de origem \\ \hline
Extensão \texttt{did:legal:custodian} & Autoria própria & Especificada na dissertação de Oscar (2027) \\ \hline
\textit{Gateway} e \textit{wallet} & Autoria própria & O \textit{gateway} público expõe quatro rotas de ativo; o desta implementação expõe dezessete rotas \texttt{/v2}. A \textit{wallet} não existe no repositório de origem \\ \hline
Aplicação web completa & Autoria própria & Dezesseis tabelas, onze telas mais a troca obrigatória de senha, regras de negócio, relatórios, verificador e verificador externo; sem repositório distribuído \\ \hline
\end{tabularx}
\end{quadroabnt}

\subsection{Divergência entre a tese e o repositório público}

O repositório \texttt{leandroloffi/CustodyChain} não implementa a arquitetura
descrita na tese. Enquanto o Capítulo 4 especifica onze funções de
\textit{chaincode} voltadas a identificadores descentralizados e credenciais
verificáveis, o código publicado contém seis funções de manipulação de ativo,
em noventa e quatro linhas, sem identidade autossoberana e sem controle de
acesso. O \textit{gateway} expõe quatro rotas, contra as catorze descritas; a
\textit{wallet} não existe no repositório.

O próprio autor registrou essa diferença ao conceder a autorização,
esclarecendo que o material publicado não integra o resultado do seu doutorado.

A consequência prática é que a especificação permanece sendo a tese, e não o
código: as funções de identidade e credencial precisam ser escritas de todo
modo. O reuso efetivo concentra-se na infraestrutura de rede, cuja configuração
é justamente o ponto de maior atrito na adoção do Hyperledger Fabric.

\subsection{Chaincode}

Executa sobre Hyperledger Fabric, escrito em JavaScript com o
\textit{Fabric Contract API} para Node.js. Gerencia identificadores
descentralizados, credenciais de permissão e a máquina de estados por ativo; não
armazena vestígios, apenas identificadores, resumos criptográficos e DIDs.

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Funções do chaincode e requisitos atendidos}\label{qua:chaincode}
\begin{tabularx}{\textwidth}{|L{0.38\textwidth}|X|L{0.115\textwidth}|}
\hline
\textbf{Função} & \textbf{Responsabilidade} & \textbf{Requisito} \\ \hline
\texttt{BootstrapAdminDid} & Registra o primeiro administrador, uma única vez & RF03 \\ \hline
\texttt{RegistrarDidV2Pendente} & Registra o DID pendente, com a chave pública gerada na \textit{wallet} (nunca no \textit{chaincode}) & RF03, RF47 \\ \hline
\texttt{AtivarDidV2} & Ativa o DID, exigindo assinatura de emissor autorizado & RF03 \\ \hline
\texttt{RotacionarChaveDidV2} & Troca a chave do DID com dupla prova (chave atual e candidata) & RF47 \\ \hline
\texttt{RecuperarChaveDidV2} & Recuperação de chave pelo administrador & RF47 \\ \hline
\texttt{RevogarDidV2Assinado} & Revoga um DID mediante assinatura & RF04 \\ \hline
\texttt{ResolverDid} & Devolve o documento DID & RF48 \\ \hline
\texttt{EmitirCredencialPermissaoV2} & Emite credencial de permissão vinculando titular, perfil e prazo & RF49 \\ \hline
\texttt{RevogarCredencialV2} & Revoga credencial de permissão & RF50, RN17 \\ \hline
\texttt{VerificarCredencial}, \texttt{ObterCredencial} & Confere vigência e revogação; lê a credencial & RF52 \\ \hline
\texttt{RegistrarOperacaoAssinadaV1} & Executa uma das operações de custódia (onze emitidas pela aplicação, mais três legadas de destinação mantidas para o histórico): valida esquema, credencial vigente, perfil, custodiante e RN16, e grava a transição de estado do ativo & RF13, RF16, RF35, RF51, RN16, RN19, RN21 \\ \hline
\texttt{LerAtivo}, \texttt{HistoricoDoAtivo} & Estado e histórico de operações de um ativo, com o \texttt{txId} de cada uma & RF15, RF38 \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
Três invariantes valem para todas as funções de escrita: nenhuma apaga estado;
toda operação verifica antes a credencial de permissão do signatário (RN17); e
nenhum dado pessoal ou conteúdo de caso é gravado, apenas identificadores,
resumos criptográficos e credenciais (RN15). O \textit{chaincode} não usa data
nem aleatoriedade: o instante vem do carimbo da transação, e a serialização é
determinística.

\subsection{Gateway}

Serviço Node.js que expõe sobre HTTPS o contrato REST da
Seção~\ref{sec:arquitetura} e traduz cada rota em invocação ao
\textit{chaincode} pelo Fabric Gateway SDK. Usa uma identidade Fabric única
(Org1MSP), exige um \textit{token} de serviço e não habilita CORS. Concentra
quatro responsabilidades:

\begin{alineas}
  \item validação prévia dos parâmetros, de modo que o \textit{chaincode} não
  seja onerado com verificações triviais;
  \item tradução entre o vocabulário REST da aplicação e a interface de
  transação do Fabric;
  \item terminação TLS, com certificado emitido por uma CA local gerada por
  \texttt{./custody.sh up} (chaves com permissão 0600), cuja CA a API recebe em
  \texttt{GATEWAY\_CA\_CERT};
  \item tratamento estruturado de erro por códigos \texttt{CC\_*}, distinguindo
  falha de validação, de autorização e de rede --- distinção que a \textit{outbox}
  consome para decidir entre falhar e retentar. O gateway devolve também o
  \texttt{txId} e o número do bloco de cada operação.
\end{alineas}

\subsection{Wallet}

Serviço Node.js sobre SQLite, em \texttt{127.0.0.1}, que custodia a chave do
usuário e assina em nome dele. É uma \textit{wallet} custodial e invisível: o
usuário só conhece login e senha. A chave privada nunca sai da \textit{wallet} (não
existe rota de exportação), mas a senha trafega da API para ela, em \textit{loopback}
(RNF18).

\begin{alineas}
  \item chave Ed25519 do usuário cifrada por chave derivada da senha de login por
  \texttt{scrypt} (N=32768) e AES-256-GCM, com o DID e o identificador da chave como
  dados autenticados;
  \item sessões da \textit{wallet} em memória, com expiração por ociosidade (30 min) e
  absoluta (8 h);
  \item registro de assinaturas (\texttt{signing\_log}) que recusa com 409 uma
  operação reenviada com conteúdo diferente do já assinado;
  \item banco SQLite com permissão 0600, fora do controle de versão.
\end{alineas}

\nota{Na v3, a credencial de custódia era cifrada pelo identificador do processo
(decisão de Loffi, 2025) para permitir a auditoria por qualquer pessoa com acesso
ao processo. Esta implementação não adota esse esquema: não há credencial de
custódia por etapa, e a auditoria independente é feita pelo verificador externo,
que lê o ledger pelo peer da Org2 e confere dados, cadeia e assinaturas (Seção~\ref{sec:telas}).
A consequência é que a chave do usuário fica custodiada no servidor, o que amplia a
superfície de confiança (risco R-11).}

\subsection{Ordem de construção e critério de pronto}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Ordem de construção dos componentes e critério de pronto}\label{qua:ordem}
\begin{tabularx}{\textwidth}{|L{0.05\textwidth}|L{0.24\textwidth}|X|}
\hline
\textbf{\#} & \textbf{Etapa} & \textbf{Critério de pronto} \\ \hline
1 & Rede de teste Fabric em contêineres & Canal criado, nós respondendo \\ \hline
2 & \textit{Chaincode}: DIDs & Gerar, ativar e resolver um DID pela linha de comando do Fabric \\ \hline
3 & \textit{Chaincode}: credenciais & Emitir, atualizar, verificar e revogar credencial, com histórico de estados preservado \\ \hline
4 & \textit{Wallet} & Armazenar e recuperar credencial cifrada; senha errada não recupera \\ \hline
5 & \textit{Gateway} & As rotas \texttt{/v2} respondendo sobre HTTPS, com erro estruturado \\ \hline
6 & Cliente do \textit{gateway} e \textit{outbox} na API & A implementação substituta trocada pela real sem alterar caso de uso nem tela \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
As seis etapas foram construídas e a rede, o \textit{chaincode}, o
\textit{gateway}, a \textit{wallet} e a API foram exercitados ao vivo em
08/11/2026 (Quadro~\ref{qua:validacao}). A implementação substituta do ledger
continua existindo apenas para os testes automatizados e para a demonstração em
modo simulado.

% =====================================================================
\section{O que vai para o ledger e o que não vai}
\label{sec:ledger}

Esta é a tabela que evita retrabalho. Um erro aqui significa reescrever serviço
no meio do desenvolvimento.

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Distribuição dos dados entre o ledger e o banco relacional}\label{qua:ledger}
\begin{tabularx}{\textwidth}{|L{0.30\textwidth}|L{0.24\textwidth}|X|}
\hline
\textbf{Dado} & \textbf{Onde fica} & \textbf{Por quê} \\ \hline
Usuário, perfil, credenciais de acesso & Fabric (DID e VC de permissão) & É o núcleo SSI da tese \\ \hline
Vestígio: descrição, tipo, local, etapa & MySQL & Muda com frequência; consulta e filtro dependem de SQL \\ \hline
Vestígio: estado, custodiante e hash & Fabric (ativo), espelhado no MySQL & O ledger é a fonte de verdade do estado; o verificador compara os dois \\ \hline
Lacre: número, rompimento, reselagem & MySQL; no ledger só o \textit{hash} da reselagem e o indicador de lacre rompido & O número do lacre nunca vai ao ledger; a prova de existência é on-chain \\ \hline
Movimentação e transferência de custódia & MySQL, com operação assinada por transição & Gatilho principal de registro no ledger \\ \hline
Anexo digital: foto, \textit{dump}, laudo & Volume local por SHA-256, com o \textit{hash} no ledger & Binário nunca vai ao ledger (\textit{blockchain bloat}) \\ \hline
Laudo: conteúdo & MySQL & Texto longo e versionado \\ \hline
Laudo: hash e vínculo ao vestígio & Fabric & RN13: laudo amarrado ao hash dos vestígios \\ \hline
Trilha de auditoria de interface & MySQL, encadeada por hash & Volume alto demais para o ledger; mantém o mecanismo do DES v1.0 \\ \hline
Destinação final: determinação, execução e revogação & MySQL, com operações \texttt{DESTINACAO\_DETERMINAR}, \texttt{\_EXECUTAR} e \texttt{\_REVOGAR} no ledger & Encerra a cadeia. No ledger: tipo, \textit{hash} da decisão, DIDs de quem determinou e de quem executou e \textit{hash} do encerramento \\ \hline
Destinação: documento e local de encerramento, matrícula do executor, recibo, número da decisão, motivo da revogação & MySQL; o \textit{hash} do encerramento amarra os campos ao ledger & RN15; o verificador recalcula o \textit{hash} e acusa divergência se o banco for alterado por fora \\ \hline
Atributos do vestígio por tipo (calibre, IMEI, placa) & MySQL; no ledger só o \textit{hash} opcional \texttt{atributosHash} & RN15: dado sensível de caso nunca em claro no ledger \\ \hline
Vínculo do usuário ao procedimento e documento do vínculo & MySQL, com concessão e revogação na trilha encadeada & Controle de acesso da aplicação; não é fato de custódia \\ \hline
Dados de transporte (motorista, placa, horários, condições) & MySQL; no ledger só o \textit{hash} opcional \texttt{transporteHash} & RN15: nenhum dado pessoal em claro \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\nota{Regra prática: vai para o ledger aquilo que precisa resistir a quem
administra o banco de dados. O restante permanece no MySQL.}

% =====================================================================
\section{Perfis, papéis e a lacuna do \texttt{did:legal}}
\label{sec:perfis}

Três fontes definiram perfis diferentes. A reconciliação adotada é a seguinte:

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Reconciliação entre os perfis do sistema e os subgrupos did:legal}\label{qua:perfis}
\begin{tabularx}{\textwidth}{|L{0.22\textwidth}|L{0.18\textwidth}|L{0.24\textwidth}|X|}
\hline
\textbf{Perfil no sistema} & \textbf{DES v1.0} & \textbf{Reunião 08/09} & \textbf{\texttt{did:legal}} \\ \hline
Administrador & Administrador & Administrador & \texttt{admin} \\ \hline
Central de Custódia & \naos & Central de custódia & \textbf{nenhum} \\ \hline
Agente Coletor & Agente Coletor & \naos & \texttt{delegate} (aproximação) \\ \hline
Delegado (Coletor com cargo Delegado) & \naos & Delegado & \texttt{delegate} \\ \hline
Perito & Perito & Perito A e Perito B & \texttt{expert} \\ \hline
Magistrado (Externo com cargo Juiz) & Auditor & Juiz & \texttt{judge} \\ \hline
Ministério Público (Externo com cargo Ministério Público) & Auditor & \naos & \texttt{prosecutor} \\ \hline
Defesa (Externo com cargo Advogado, instituição OAB ou DPE) & Auditor & Advogado & \texttt{lawyer} \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{A lacuna e o papel deste trabalho}

A tese de Loffi (2025) modela a cadeia de custódia digital entre operadores do
direito. Ela não modela a Central de Custódia física do art.~158-E, isto é, o
local onde o vestígio é guardado, com controle de entrada e saída, prazo de
guarda e destinação final. O subgrupo correspondente não existe no
\texttt{did:legal} original.

A extensão \texttt{did:legal:custodian} que preenche essa lacuna é proposta na
dissertação de Oscar (2027). Este trabalho a implementa e a submete a teste.
Essa divisão importa por dois motivos:

\begin{enumerate}[leftmargin=1.4em]
  \item \textbf{Uma especificação só se sustenta quando alguém a constrói.}
  Nenhuma das quatro arquiteturas revisadas cobre as etapas 9 e 10 com
  custodiante identificado, e nenhuma foi implementada em sistema operacional
  com usuários reais. Construir e medir é o que separa proposta de resultado.
  \item \textbf{A implementação é independente.} O \textit{chaincode}, o
  \textit{gateway} e a \textit{wallet} são escritos a partir da especificação
  publicada, com reuso autorizado e atribuído da rede de teste e da base de
  \textit{chaincode} (decisões D-02 e D-15). A separação entre o que é reuso e o
  que é autoria própria está na Seção~\ref{sec:reuso}.
\end{enumerate}

\subsection{Matriz de permissões}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Matriz de permissões por perfil}\label{qua:permissoes}
\begin{tabularx}{\textwidth}{|X|C{0.085\textwidth}|C{0.085\textwidth}|C{0.085\textwidth}|C{0.085\textwidth}|C{0.085\textwidth}|}
\hline
\textbf{Operação} & \textbf{Admin} & \textbf{Central} & \textbf{Coletor} & \textbf{Perito} & \textbf{Externo} \\ \hline
Gerir usuários (gerar e ativar DID) & \sims & \naos & \naos & \naos & \naos \\ \hline
Emitir credencial de permissão & \sims & \naos & \naos & \naos & \naos \\ \hline
Cadastrar vestígio (FAV) & \naos & \sims & \sims & \naos & MP \\ \hline
Receber ou recusar vestígio & \naos & \sims & \naos & \sims & \naos \\ \hline
Movimentar (remessa) & \naos & \sims & \sims & \sims & MP \\ \hline
Iniciar perícia (rompe o lacre) & \naos & \naos & \naos & \sims & \naos \\ \hline
Reselar & \naos & \naos & \naos & \sims & \naos \\ \hline
Emitir laudo & \naos & \naos & \naos & \sims & \naos \\ \hline
Arquivar & \naos & \sims & \naos & \naos & \naos \\ \hline
Determinar destinação final (D-35) & \naos & \naos & Del. & \naos & Juiz \\ \hline
Executar destinação final (lançar o movimento na Central) & \naos & \sims & \naos & \naos & \naos \\ \hline
Revogar determinação ainda não executada & \naos & \naos & Del. & \naos & Juiz \\ \hline
Gerir vínculos usuário--procedimento (D-32) & \sims & \naos & \naos & \naos & \naos \\ \hline
Consultar o arquivo & \sims & \sims & \naos & \sims & \sims \\ \hline
Verificar integridade e consultar a trilha & \sims & \sims & \naos & \sims & \sims \\ \hline
Gerar relatório e comprovante & \sims & \sims & \naos & \sims & \sims \\ \hline
Alterar ou excluir registro & \nunca & \nunca & \nunca & \nunca & \nunca \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
Nenhum perfil apaga registro, inclusive o administrador. Isso decorre de RN03 e
RNF11 do DES v1.0 e é regra de negócio, não detalhe de implementação. A matriz é
implementada na API (autoridade) e espelhada na interface apenas para esconder
ações; um teste compara as duas. A decisão final de cada operação de custódia é do
\textit{chaincode}. A Central deixou de emitir credencial de permissão (RN07: só o
administrador), e o perito passou a poder movimentar para devolver o vestígio
à Central (D-22). O administrador só gere identidade e audita: desde a versão 4.1 ele
não determina destinação final (D-28). Na coluna Coletor, \textquotedblleft Del.\textquotedblright{}
vale só para o cargo Delegado, que determina apenas a devolução ao interessado e só em
inquérito; o Agente coletor, sem cargo, nunca determina. Na coluna Externo,
\textquotedblleft Juiz\textquotedblright{} vale só para o cargo Juiz (qualquer tipo de
destinação e de procedimento), e \textquotedblleft MP\textquotedblright{} só para o cargo
Ministério Público (D-38); o Advogado não pratica nenhum ato de custódia, e o Ministério
Público e a Defesa nunca determinam destinação. A matriz mostra o teto do perfil; o cargo
é imposto na API (D-31). Externo e Delegado só alcançam os procedimentos para os quais
têm vínculo vigente (D-32), e cada consulta deles fica na trilha (D-33).


% =====================================================================
\section{Requisitos}
\label{sec:requisitos}

Os identificadores do DES v1.0 são preservados integralmente, para manter a
rastreabilidade com o trabalho anterior e com a matriz legal. Cada requisito
recebe agora duas marcações adicionais.

\medskip
\noindent
\textbf{Status:}
\textbf{M} mantido sem alteração $\cdot$
\textbf{A} alterado pela arquitetura de ledger $\cdot$
\textbf{S} substituído por mecanismo equivalente $\cdot$
\textbf{R} removido, com justificativa $\cdot$
\textbf{N} novo nesta versão.

\noindent
\textbf{Escopo:} $\bullet$ dentro do MVP $\cdot$ $\circ$ fora do MVP.

\subsection{Requisitos funcionais}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Requisitos funcionais}\label{qua:rf}
\begin{tabularx}{\textwidth}{|L{0.055\textwidth}|X|C{0.04\textwidth}|C{0.045\textwidth}|L{0.20\textwidth}|}
\hline
\textbf{ID} & \textbf{Descrição} & \textbf{St} & \textbf{MVP} & \textbf{Base legal} \\ \hline
\endhead
\multicolumn{5}{|l|}{\textit{Identidade e acesso}} \\ \hline
RF01 & Autenticar usuário por login e senha; a sessão destrava a chave Ed25519 do usuário na \textit{wallet} custodial (D-20) & A & $\bullet$ & W3C DID Core \\ \hline
RF02 & Redefinição de senha pelo administrador, com senha provisória e troca obrigatória no primeiro acesso & A & $\bullet$ & --- \\ \hline
RF03 & Cadastrar interveniente pelo administrador; o DID é gerado e ativado internamente, sem ação do usuário & A & $\bullet$ & Art. 158-C \\ \hline
RF04 & Gerenciar perfis e permissões por emissão e revogação de credencial verificável & A & $\bullet$ & --- \\ \hline
RF47 & Gerar par de chaves Ed25519 e armazenar na \textit{wallet} custodial, cifrada pela senha de login, com rotação de chave na troca de senha & N & $\bullet$ & W3C VC \\ \hline
RF48 & Resolver DID e exibir os dados do ator em qualquer registro & N & $\bullet$ & Art. 158-B \\ \hline
RF49 & Emitir credencial de permissão preenchendo automaticamente quem recebe, o quê, quando, onde, por quê e como & N & $\bullet$ & D-06 \\ \hline
RF50 & Atualizar ou revogar credencial de permissão antes do recebimento, permitindo cancelar ou redirecionar remessa & N & $\bullet$ & D-06 \\ \hline
\multicolumn{5}{|l|}{\textit{Cadastro e identificação do vestígio}} \\ \hline
RF05 & Cadastrar processos & M & $\bullet$ & --- \\ \hline
RF06 & Cadastrar vestígios & M & $\bullet$ & --- \\ \hline
RF07 & Gerar identificação unívoca: rótulo de evidência e rótulo de conjunto & A & $\bullet$ & RN01 \\ \hline
RF08 & Registrar local da coleta & M & $\bullet$ & Art. 158-B, IV \\ \hline
RF09 & Registrar data e hora da coleta & M & $\bullet$ & Art. 158-B, IV \\ \hline
RF10 & Registrar o DID do agente responsável pela coleta & A & $\bullet$ & Art. 158-C \\ \hline
RF11 & Anexar fotografias & M & $\bullet$ & Art. 158-B, III \\ \hline
RF31 & Registrar o reconhecimento do vestígio e o agente responsável por sua preservação & M & $\bullet$ & Art. 158-A, §2º \\ \hline
RF32 & Registrar o marco inicial da cadeia de custódia e sua origem & M & $\bullet$ & Art. 158-A, §1º \\ \hline
RF33 & Registrar isolamento e fixação de forma distinta da coleta & M & $\bullet$ & Art. 158-B, II e III \\ \hline
\multicolumn{5}{|l|}{\textit{Lacre e acondicionamento}} \\ \hline
RF12 & Registrar o número do lacre & M & $\bullet$ & Art. 158-D \\ \hline
RF34 & Associar a cada vestígio o recipiente e os lacres com numeração individualizada e histórico & M & $\bullet$ & Art. 158-D \\ \hline
RF35 & Registrar abertura do lacre com perito e justificativa, e gerar reselagem com nova numeração & M & $\bullet$ & Art. 158-D \\ \hline
\multicolumn{5}{|l|}{\textit{Movimentação e custódia}} \\ \hline
RF13 & Registrar transferências de custódia por operação assinada a cada transição & A & $\bullet$ & Art. 158-B, VI \\ \hline
RF14 & Registrar os DIDs de origem e destino de cada transferência & A & $\bullet$ & Art. 158-B \\ \hline
RF16 & Registrar recebimento ou recusa, com justificativa obrigatória na recusa e reversão ao estado anterior & A & $\bullet$ & Art. 158-B, VII \\ \hline
RF39 & Registrar entrada e saída de vestígios na central de custódia & M & $\bullet$ & Art. 158-E \\ \hline
RF40 & Controlar prazos de guarda na central, com alertas de vencimento & M & $\circ$ & Art. 158-E \\ \hline
RF41 & Registrar a destinação final do vestígio físico (descarte, transferência definitiva, análise destrutiva, devolução ao interessado ou outros) em dois atos, determinação e execução (D-35), sem excluir o registro digital & A & $\bullet$ & Art. 158-B, X; Res. 478/2024-CONSEP \\ \hline
RF42 & Classificar cada movimentação por fase e etapa legal & M & $\bullet$ & Art. 158-B, I a X \\ \hline
RF57 & Exigir que a aprovação de um registro seja feita por ator distinto de quem o criou & N & $\bullet$ & D-14 \\ \hline
\multicolumn{5}{|l|}{\textit{Processamento pericial}} \\ \hline
RF17 & Registrar solicitações de perícia & M & $\bullet$ & Art. 158-B, VIII \\ \hline
RF18 & Registrar resultados periciais & M & $\bullet$ & Art. 158-B, VIII \\ \hline
RF19 & Emitir laudos por envio de arquivo PDF, com versões sucessivas, e baixar o arquivo do laudo vigente (D-43) & M & $\bullet$ & Art. 158-C \\ \hline
RF30 & Assinar laudo com a chave Ed25519 da wallet do perito & A & $\bullet$ & Art. 158-C \\ \hline
RF54 & Registrar fracionamento de vestígio, gerando novos rótulos de evidência sob o mesmo rótulo de conjunto & N & $\circ$ & MJSP, 2023 \\ \hline
RF55 & Registrar unificação de vestígios pertencentes ao mesmo conjunto & N & $\circ$ & MJSP, 2023 \\ \hline
RF56 & Registrar consumo do vestígio e exaurimento da amostra & N & $\circ$ & MJSP, 2023 \\ \hline
\multicolumn{5}{|l|}{\textit{Integridade e ledger}} \\ \hline
RF36 & Calcular e armazenar hash SHA-256 de todo vestígio digital na anexação & M & $\bullet$ & Integridade probatória \\ \hline
RF37 & Verificar integridade comparando o hash atual ao registrado no ledger & A & $\bullet$ & Integridade probatória \\ \hline
RF38 & Registrar carimbo de data e hora em UTC e o timestamp do bloco em cada evento & A & $\bullet$ & Art. 158-B \\ \hline
RF51 & Registrar cada gatilho de etapa como operação assinada de esquema fechado (substitui a credencial de cadeia por etapa, D-21) & N & $\bullet$ & Art. 158-B \\ \hline
RF52 & Verificar de forma independente, por verificador externo que lê só o ledger, e conferir um arquivo contra o anexo registrado & N & $\bullet$ & Auditabilidade \\ \hline
RF53 & Exibir o estado de ancoragem do registro: pendente, ancorado ou falho & N & $\bullet$ & D-10 \\ \hline
RF58 & Consultar os nós do consórcio e a altura de bloco de cada um & N & $\circ$ & Transparência \\ \hline
RF43 & Gerar, para cada bloco de eventos da trilha local, valor de encadeamento derivado do anterior & M & $\bullet$ & Integridade da trilha \\ \hline
RF44 & Verificar o encadeamento da trilha local, apontando o ponto exato de ruptura & M & $\bullet$ & Auditabilidade \\ \hline
RF45 & Emitir comprovante de integridade contendo hash, carimbo de tempo, identificador da transação e bloco & A & $\bullet$ & Prova em juízo \\ \hline
RF46 & Publicar periodicamente o hash-raiz da trilha em repositório externo de ancoragem & S & $\circ$ & Prova de anterioridade \\ \hline
\multicolumn{5}{|l|}{\textit{Consulta, auditoria e relatórios}} \\ \hline
RF15 & Consultar o histórico completo do vestígio a partir do registro de estados do ledger & A & $\bullet$ & Art. 158-A \\ \hline
RF23 & Registrar logs de acesso & M & $\bullet$ & --- \\ \hline
RF24 & Registrar logs de alterações & M & $\bullet$ & --- \\ \hline
RF25 & Gerar trilha completa de auditoria em duas camadas: local e ledger & A & $\bullet$ & Art. 158-A \\ \hline
RF26 & Pesquisar vestígios por filtros, incluindo categoria e hash & M & $\bullet$ & --- \\ \hline
RF27 & Consultar por número de processo & M & $\bullet$ & --- \\ \hline
RF28 & Consultar por responsável & M & $\bullet$ & --- \\ \hline
RF29 & Anexar documentos & M & $\bullet$ & --- \\ \hline
RF20 & Gerar relatórios gerenciais & M & $\bullet$ & --- \\ \hline
RF21 & Exportar relatórios em PDF & M & $\bullet$ & --- \\ \hline
RF22 & Exportar relatórios em XML & A & $\circ$ & --- \\ \hline
\multicolumn{5}{|l|}{\textit{Acesso por procedimento, atributos e destinação (acrescentados na versão 4.1)}} \\ \hline
RF59 & Vincular usuário externo ou delegado a um procedimento, pelo administrador, com documento (\textit{hash} SHA-256) e validade opcional, e revogar o vínculo (D-32) & N & $\bullet$ & Res. 478/2024 \\ \hline
RF60 & Restringir Externo e Delegado aos procedimentos com vínculo vigente e registrar na trilha cada consulta, permitida ou negada (D-32, D-33) & N & $\bullet$ & Art. 158-B; LGPD \\ \hline
RF61 & Registrar atributos específicos por tipo de vestígio, validados por catálogo, com \textit{hash} opcional no ledger (D-37) & N & $\bullet$ & Art. 158-B, IV e V \\ \hline
RF62 & Determinar a destinação final com a decisão anexada, por Magistrado (qualquer tipo) ou Delegado (devolução ao interessado, em inquérito) (D-35) & N & $\bullet$ & Res. 478/2024, art. 14 \\ \hline
RF63 & Executar a destinação determinada na Central, registrando documento, local, data e hora, responsável, matrícula e recibo opcional, com \textit{hash} do encerramento no ledger (D-35) & N & $\bullet$ & Res. 478/2024 \\ \hline
RF64 & Revogar a determinação de destinação ainda não executada, com justificativa (D-35) & N & $\bullet$ & --- \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsubsection*{Requisitos removidos ou substituídos}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Requisitos funcionais removidos ou substituídos}\label{qua:rf-removidos}
\begin{tabularx}{\textwidth}{|L{0.07\textwidth}|X|}
\hline
\textbf{ID} & \textbf{Justificativa} \\ \hline
RF02 & Removido na v3 por ser incompatível com identidade autossoberana estrita. Na v4 voltou em outra forma (redefinição pelo administrador), porque a identidade passou a ser custodiada (D-20). A consequência permanece registrada no risco R-07. \\ \hline
RF46 & A ancoragem periódica de um hash-raiz em repositório externo existia para suprir a ausência de um ledger. Com o registro em rede de consórcio, a função de prova de anterioridade passa a ser exercida pelo próprio bloco, validado por nós de instituições distintas. O requisito é substituído, não descartado: o mecanismo permanece disponível como evolução para ancoragem em rede pública. \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Requisitos não funcionais}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Requisitos não funcionais}\label{qua:rnf}
\begin{tabularx}{\textwidth}{|L{0.075\textwidth}|X|C{0.04\textwidth}|C{0.045\textwidth}|}
\hline
\textbf{ID} & \textbf{Descrição} & \textbf{St} & \textbf{MVP} \\ \hline
\endhead
RNF01 & Funcionar em navegadores modernos & M & $\bullet$ \\ \hline
RNF02 & Possuir interface responsiva & M & $\bullet$ \\ \hline
RNF03 & Utilizar HTTPS entre API e \textit{gateway}; a \textit{wallet} e a API escutam apenas em \texttt{127.0.0.1} & A & $\bullet$ \\ \hline
RNF04 & Armazenar senhas apenas como \textit{hash} \texttt{scrypt} com sal, nunca em claro & A & $\bullet$ \\ \hline
RNF05 & Controlar acesso por credencial verificável em vez de tabela de perfis & A & $\bullet$ \\ \hline
RNF06 & Manter logs de auditoria & M & $\bullet$ \\ \hline
RNF07 & Realizar backup periódico, incluindo os volumes de dados e a wallet & A & $\circ$ \\ \hline
RNF08 & Suportar múltiplos usuários simultaneamente & M & $\bullet$ \\ \hline
RNF09 & Responder em menos de três segundos nas operações locais; operações de ledger são assíncronas e não se submetem a esse limite & A & $\bullet$ \\ \hline
RNF10 & Seguir boas práticas de segurança da informação & M & $\bullet$ \\ \hline
RNF11 & Manter registros imutáveis, somente por acréscimo; correções por versionamento & M & $\bullet$ \\ \hline
RNF12 & Garantir integridade por hash SHA-256 ou superior & M & $\bullet$ \\ \hline
RNF13 & Usar fonte de tempo confiável e fuso padronizado em UTC & M & $\bullet$ \\ \hline
RNF14 & Manter trilha de auditoria local resistente a adulteração, por encadeamento de hash & M & $\bullet$ \\ \hline
RNF15 & Garantir não-repúdio custodiado em ações críticas por assinatura Ed25519 do ator, feita pela \textit{wallet} com a chave dele & A & $\bullet$ \\ \hline
RNF16 & Permitir verificação da trilha por ferramenta externa, independente do sistema, a partir de qualquer nó do consórcio & A & $\bullet$ \\ \hline
RNF17 & Não gravar no ledger nenhum dado pessoal ou conteúdo de caso: apenas identificadores, hashes e credenciais & A & $\bullet$ \\ \hline
RNF18 & Custodiar a chave privada na \textit{wallet}, cifrada por derivação de chave da senha de login, sem exportá-la; a senha trafega da API para a \textit{wallet} em \textit{loopback} & N & $\bullet$ \\ \hline
RNF19 & Prover ambiente de execução reproduzível por contêineres, com versões fixadas e uma sequência curta de instruções (\texttt{fabric-up}, \texttt{deploy-cc}, \texttt{up}, \texttt{seed}) & N & $\bullet$ \\ \hline
RNF20 & Operar com o ledger indisponível, enfileirando registros e sinalizando o estado pendente, sem perda de dado & N & $\bullet$ \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\noindent
\textbf{RNF04} voltou na v4: como a identidade é custodiada (D-20), o sistema
armazena o \textit{hash} \texttt{scrypt} da senha, nunca a senha em claro. A mesma
senha deriva a chave que cifra a chave Ed25519 na \textit{wallet} (RNF18), de modo
que o servidor sozinho, sem a senha do usuário, não consegue assinar por ele.
\textbf{RNF07} saiu do MVP: o comando de \textit{backup} existe apenas como
\textit{stub}.

\subsection{Regras de negócio}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Regras de negócio}\label{qua:rn}
\begin{tabularx}{\textwidth}{|L{0.065\textwidth}|X|C{0.04\textwidth}|}
\hline
\textbf{ID} & \textbf{Regra} & \textbf{St} \\ \hline
\endhead
RN01 & Todo vestígio possui identificação unívoca composta por rótulo de evidência e rótulo de conjunto & A \\ \hline
RN02 & Toda movimentação possui responsável identificado por DID resolvível & A \\ \hline
RN03 & Nenhum registro de vestígio pode ser removido do sistema, por nenhum perfil, inclusive o administrador & M \\ \hline
RN04 & Todo histórico permanece armazenado & M \\ \hline
RN05 & Laudo emitido não pode ser alterado sem versionamento & M \\ \hline
RN06 & Toda alteração é registrada em log & M \\ \hline
RN07 & Somente administradores cadastram intervenientes e emitem credencial de permissão & M \\ \hline
RN08 & Somente peritos emitem laudos & M \\ \hline
RN09 & Vestígio digital só é aceito mediante cálculo de hash de integridade & M \\ \hline
RN10 & O lacre só pode ser rompido por perito portador de credencial de permissão válida e não revogada, ao iniciar a perícia e com justificativa; a reselagem é obrigatória antes de remessa ou guarda (D-24) & A \\ \hline
RN11 & O descarte refere-se ao vestígio físico; o registro digital é perpétuo e jamais excluído & M \\ \hline
RN12 & Toda transição entre etapas exige responsável, data e hora e, quando aplicável, conferência de integridade & M \\ \hline
RN13 & Todo laudo vincula-se ao hash dos vestígios que fundamentaram a análise & M \\ \hline
RN14 & Nenhum registro da trilha local é gravado sem encadeamento ao registro imediatamente anterior & M \\ \hline
RN15 & Nenhum dado pessoal ou conteúdo de caso é gravado no ledger & A \\ \hline
RN16 & Quem cria um registro não pode aprová-lo: criação e aprovação são atos de atores distintos & N \\ \hline
RN17 & Credencial de permissão expirada ou revogada bloqueia a ação, ainda que o ator esteja autenticado & N \\ \hline
RN18 & O fracionamento preserva o rótulo de conjunto de origem; a unificação exige que todos os itens compartilhem o mesmo rótulo de conjunto (fora do MVP, junto com RF54 a RF56) & N \\ \hline
RN19 & A recusa de um vestígio reverte o registro ao estado anterior e remove o solicitante, sem deixar o item em estado indefinido & N \\ \hline
RN20 & A destinação final exige decisão anexada, determinada por ator com cargo competente (Magistrado em qualquer tipo; Delegado só a devolução ao interessado e só em inquérito), e só se consuma quando a Central a executa; quem determina não executa (D-35) & N \\ \hline
RN21 & Divergência na conferência do lacre depois que a Central iniciou a cadeia é não conformidade: leva o vestígio ao estado de custódia comprometida, que é registrado, persiste em qualquer recebimento posterior (D-23) e não pode ser revertido silenciosamente. O vestígio ganha uma marca permanente de não conformidade, no ledger e no banco, que sobrevive a qualquer mudança de estado, inclusive à perícia que parte da custódia comprometida (D-49). Na chegada inicial à Central (vestígio ainda em Coletado) a divergência é recusa: a API não permite prosseguir (409 \texttt{LACRE\_DIVERGENTE\_NA\_ENTRADA}) e a remessa só pode ser recusada, com termo e motivo (D-39); o \textit{chaincode} do próximo \textit{deploy} impõe a mesma recusa (D-40) & N \\ \hline
RN22 & Externo e Delegado só acessam o procedimento para o qual têm vínculo vigente, concedido pelo administrador com documento e validade opcional; fora do vínculo o recurso é indistinguível de um inexistente (D-32). Exceção: quem cria o procedimento no cadastro do vestígio recebe o vínculo de criação, também revogável pelo administrador (D-51) & N \\ \hline
RN23 & Toda leitura feita por quem está sujeito a vínculo, permitida ou negada, é gravada na trilha encadeada; se o registro falhar, a leitura falha (D-33) & N \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Matriz de rastreabilidade: etapa legal, requisitos e ledger}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Matriz de rastreabilidade: etapa legal, requisitos e gatilho no ledger}\label{qua:rastreabilidade}
\begin{tabularx}{\textwidth}{|L{0.21\textwidth}|L{0.08\textwidth}|X|L{0.23\textwidth}|}
\hline
\textbf{Etapa (art. 158-B)} & \textbf{Fase} & \textbf{Requisitos} & \textbf{Gatilho no ledger} \\ \hline
1. Reconhecimento & Externa & RF31, RF32 & --- \\ \hline
2. Isolamento & Externa & RF33 & --- \\ \hline
3. Fixação & Externa & RF33, RF11 & --- \\ \hline
4. Coleta & Externa & RF06--RF10, RF36, RF51 & \texttt{COLETA\_REGISTRAR} \\ \hline
5. Acondicionamento & Externa & RF12, RF34, RF35 & incluído na coleta \\ \hline
6. Transporte & Externa & RF13, RF14, RF49, RF50 & \texttt{REMESSA\_CRIAR} \\ \hline
7. Recebimento & Externa & RF16, RF37, RF57 & \texttt{REMESSA\_RECEBER} ou \texttt{REMESSA\_RECUSAR} \\ \hline
8. Processamento & Interna & RF17--RF19, RF30, RF35 & \texttt{PERICIA\_INICIAR}, \texttt{LAUDO\_EMITIR} e \texttt{LACRE\_RESSELAR} \\ \hline
9. Armazenamento & Interna & RF39 & \texttt{GUARDA\_REGISTRAR} \\ \hline
10. Descarte & Interna & RF41, RN11, RN20 & \texttt{DESTINACAO\_DETERMINAR}, depois \texttt{DESTINACAO\_EXECUTAR} (ou \texttt{DESTINACAO\_REVOGAR}) \\ \hline
Transversal & --- & RF15, RF23--RF25, RF42, RF48, RF52, RF53 & consulta, sem escrita \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}


% =====================================================================
\section{Modelo de dados}
\label{sec:dados}

O modelo do DES v1.0 tinha treze entidades e um dicionário de dados marcado
como pendente. Esta seção o completa e o revisa sob a arquitetura de ledger. Na v4,
o esquema é o das migrações 001 a 015 em \texttt{backend/api/migrations}.

\subsection{Entidades}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Entidades do modelo de dados}\label{qua:entidades}
\begin{tabularx}{\textwidth}{|L{0.21\textwidth}|X|L{0.09\textwidth}|}
\hline
\textbf{Entidade} & \textbf{Finalidade} & \textbf{Origem} \\ \hline
\endhead
PERFIL & Papel de acesso, com o método \texttt{did:legal} correspondente & Mantida \\ \hline
INTERVENIENTE & Pessoa que atua na cadeia, identificada por DID. Sucede a entidade USUARIO & Alterada \\ \hline
PROCESSO & Processo ou investigação a que os vestígios se vinculam & Mantida \\ \hline
TIPO\_VESTIGIO & Lista pré-cadastrada de naturezas de vestígio e área pericial & Nova \\ \hline
VESTIGIO & Entidade central; mantém etapa, fase e estado da cadeia & Alterada \\ \hline
ANEXO & Fotografias, documentos e vestígios digitais; guarda o hash de cada arquivo & Mantida \\ \hline
LACRE & Lacres do vestígio, auto-referenciados para preservar o histórico de reselagens & Mantida \\ \hline
MOVIMENTACAO & Remessa, transporte, recebimento e recusa & Alterada \\ \hline
PERICIA & Solicitação, designação e execução do exame & Alterada \\ \hline
AUDITORIA\_CABECA & Cabeça da trilha de auditoria: último registro e seu \textit{hash} & Nova \\ \hline
LAUDO & Laudo versionado, assinado e vinculado ao hash dos vestígios & Mantida \\ \hline
ARMAZENAMENTO & Guarda na central de custódia, com prazo e vencimento & Mantida \\ \hline
DESCARTE & Destinação final do vestígio físico: determinação, execução e revogação (D-35) & Alterada \\ \hline
VINCULO\_PROCESSO & Vínculo vigente ou revogado de um usuário a um procedimento, com o documento que o fundamenta (D-32) & Nova \\ \hline
CREDENCIAL & Espelho local das credenciais verificáveis emitidas no ledger & Nova \\ \hline
REGISTRO\_LEDGER & \textit{Outbox}: fila idempotente e comprovante de ancoragem de cada operação assinada & Nova \\ \hline
LOG\_AUDITORIA & Trilha local encadeada por hash & Mantida \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
São dezessete tabelas, com a VINCULO\_PROCESSO acrescentada na versão 4.1. A entidade PERMISSAO, com sua tabela associativa
PERFIL\_PERMISSAO, deixa de existir: o controle de acesso passa a ser exercido por
credencial verificável emitida no ledger, não por tabela local de permissões
(RNF05). A entidade OPERACAO\_AMOSTRA, prevista na v3, não foi criada porque
fracionamento, unificação, consumo e exaurimento estão fora do MVP; a tabela
AUDITORIA\_CABECA, que mantém a cabeça da trilha encadeada (RN14), foi acrescentada.

\subsection{Dicionário de dados}

Tipos expressos em MySQL 8. Toda data e hora é gravada em UTC, com precisão de
microssegundos. Chaves primárias são \texttt{BIGINT} auto-incrementais, salvo
indicação em contrário.

\subsubsection*{Identidade}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: PERFIL}\label{qua:dd-perfil}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & TINYINT & PK \\ \hline
\texttt{codigo} & VARCHAR(20) & UNIQUE. ADMIN, CUSTODIA, COLETOR, PERITO, EXTERNO \\ \hline
\texttt{nome} & VARCHAR(60) & \\ \hline
\texttt{metodo\_did} & VARCHAR(40) & \texttt{did:legal:admin}, \texttt{did:legal:custodian} etc. \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: INTERVENIENTE}\label{qua:dd-interveniente}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{perfil\_id} & TINYINT & FK $\rightarrow$ PERFIL, NOT NULL \\ \hline
\texttt{login} & VARCHAR(60) & UNIQUE, NOT NULL \\ \hline
\texttt{nome} & VARCHAR(120) & NOT NULL \\ \hline
\texttt{matricula}, \texttt{orgao}, \texttt{lotacao} & VARCHAR & Opcionais \\ \hline
\texttt{did} & VARCHAR(200) & UNIQUE, NOT NULL. Identificador no ledger \\ \hline
\texttt{did\_emissor} & VARCHAR(200) & DID de quem ativou o cadastro \\ \hline
\texttt{senha\_hash} & VARCHAR(255) & NOT NULL. \texttt{scrypt} serializado (parâmetros, sal e \textit{hash}); nunca a senha \\ \hline
\texttt{deve\_trocar\_senha} & BOOLEAN & Verdadeiro até a troca obrigatória do primeiro acesso \\ \hline
\texttt{key\_id}, \texttt{public\_key\_multibase} & VARCHAR & Chave pública vigente do DID \\ \hline
\texttt{identidade\_estado} & VARCHAR(24) & Espelho do estado do DID no ledger \\ \hline
\texttt{situacao} & VARCHAR(20) & GERADO, ATIVO, REVOGADO \\ \hline
\texttt{cargo} & VARCHAR(20) & NULL. JUIZ, MINISTERIO\_PUBLICO ou ADVOGADO para o perfil Externo (migração 009); DELEGADO para o perfil Coletor (migração 012). Imutável depois de definido \\ \hline
\texttt{instituicao} & VARCHAR(3) & NULL. OAB ou DPE, só para o cargo Advogado (migração 012) \\ \hline
\texttt{criado\_em}, \texttt{ativado\_em} & DATETIME(6) & UTC; \texttt{ativado\_em} NULL até a ativação \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\nota{A senha em claro nunca é gravada: o banco guarda o \textit{hash} \texttt{scrypt}.
A mesma senha deriva a chave que cifra a chave Ed25519 do usuário na \textit{wallet}
(D-20). É a consequência direta da volta do RNF04 e do RF02.}

\subsubsection*{Processo e vestígio}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: PROCESSO}\label{qua:dd-processo}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{numero} & VARCHAR(40) & UNIQUE, NOT NULL, imutável. Número do processo judicial (CNJ), do inquérito, do PIC ou da notícia de fato; é o identificador exibido, com o tipo (D-47) \\ \hline
\texttt{nome\_operacao} & VARCHAR(120) & Opcional; informação secundária, também usada na busca (D-46, D-51) \\ \hline
\texttt{orgao\_origem} & VARCHAR(80) & \\ \hline
\texttt{data\_abertura} & DATE & \\ \hline
\texttt{situacao} & ENUM & ATIVO, SUSPENSO, ENCERRADO \\ \hline
\texttt{tipo} & VARCHAR(20) & NOT NULL, padrão PROCESSO. INQUERITO, PROCESSO, PIC ou NOTICIA\_DE\_FATO. Imutável (migrações 012 e 014; D-34) \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: VINCULO\_PROCESSO}\label{qua:dd-vinculo}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{interveniente\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NOT NULL. Externo ou Coletor com cargo Delegado \\ \hline
\texttt{processo\_id} & BIGINT & FK $\rightarrow$ PROCESSO, NOT NULL \\ \hline
\texttt{documento\_tipo}, \texttt{documento\_numero}, \texttt{documento\_nome} & VARCHAR & PORTARIA, OFICIO, PROCURACAO, DECISAO ou OUTRO; número opcional; nome do arquivo \\ \hline
\texttt{documento\_sha256}, \texttt{documento\_tamanho} & CHAR(64), BIGINT & \textit{Hash} e tamanho do documento que fundamenta o vínculo \\ \hline
\texttt{valida\_ate} & DATETIME(6) & NULL: sem validade. Passada a data, o vínculo deixa de valer \\ \hline
\texttt{concedido\_por\_id}, \texttt{concedido\_em} & BIGINT, DATETIME(6) & Administrador que concedeu e quando \\ \hline
\texttt{vigente} & TINYINT & 1 enquanto vigente; NULL depois de revogado. A chave única impede dois vínculos vigentes do mesmo usuário ao mesmo procedimento \\ \hline
\texttt{revogado\_por\_id}, \texttt{revogado\_em} & BIGINT, DATETIME(6) & Obrigatórios quando revogado (verificação reforçada na migração 014). A revogação é definitiva: um novo vínculo exige nova concessão \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: TIPO\_VESTIGIO}\label{qua:dd-tipo}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & SMALLINT & PK \\ \hline
\texttt{categoria} & ENUM & BALISTICO, VEICULO, MATERIAL\_GENERICO, ANEXO\_DIGITAL, DROGA, PADRAO\_CONFRONTO, SUPORTE \\ \hline
\texttt{descricao} & VARCHAR(80) & NOT NULL \\ \hline
\texttt{area\_pericial} & VARCHAR(60) & \\ \hline
\texttt{exige\_hash} & BOOLEAN & Verdadeiro para vestígio digital (RN09) \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: VESTIGIO}\label{qua:dd-vestigio}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{rotulo\_evidencia} & VARCHAR(40) & UNIQUE, NOT NULL. Campo RE do \textit{Lacre Digital} \\ \hline
\texttt{rotulo\_conjunto} & VARCHAR(40) & NOT NULL, indexado. Campo RC \\ \hline
\texttt{numero\_evidencia} & VARCHAR(40) & Campo NE \\ \hline
\texttt{processo\_id} & BIGINT & FK $\rightarrow$ PROCESSO, NOT NULL \\ \hline
\texttt{tipo\_vestigio\_id} & SMALLINT & FK $\rightarrow$ TIPO\_VESTIGIO, NOT NULL \\ \hline
\texttt{descricao} & TEXT & NOT NULL \\ \hline
\texttt{criador\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{custodiante\_atual\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{asset\_ref} & VARCHAR(45) & UNIQUE. Identificador opaco do ativo no ledger \\ \hline
\texttt{ancoragem} & VARCHAR(20) & PENDENTE, ANCORADO, FALHA. Reflexo da \textit{outbox} \\ \hline
\texttt{local\_coleta} & VARCHAR(200) & Parte do \textit{hash} do vestígio (D-25) \\ \hline
\texttt{data\_hora\_coleta} & DATETIME(6) & UTC. Parte do \textit{hash} do vestígio (D-25) \\ \hline
\texttt{metodo\_coleta} & TEXT & \\ \hline
\texttt{houve\_intercorrencia} & BOOLEAN & \\ \hline
\texttt{descricao\_intercorrencia} & TEXT & \\ \hline
\texttt{etapa\_atual} & TINYINT & 1 a 10, conforme art. 158-B \\ \hline
\texttt{fase\_atual} & ENUM & EXTERNA, INTERNA \\ \hline
\texttt{estado} & ENUM & Os nove estados da Figura~\ref{fig:estados} \\ \hline
\texttt{custodia\_comprometida} & BOOLEAN & NOT NULL, padrão 0. Marca de não conformidade de lacre; um gatilho impede que volte de 1 a 0 (migração 015; D-49) \\ \hline
\texttt{criado\_em} & DATETIME(6) & NOT NULL \\ \hline
\texttt{atualizado\_em} & DATETIME(6) & \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: ANEXO}\label{qua:dd-anexo}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{tipo} & ENUM & FOTOGRAFIA, DOCUMENTO, IMAGEM\_FORENSE, LAUDO (arquivo PDF do laudo, D-43), AUTORIZACAO (decisão da destinação), RECIBO (recibo do encerramento, migração 014), OUTRO. O LAUDO, o RECIBO e a AUTORIZACAO nunca são lidos como anexo do cadastro, para não alterar o \textit{hash} do vestígio \\ \hline
\texttt{nome\_arquivo} & VARCHAR(255) & NOT NULL \\ \hline
\texttt{caminho\_relativo} & VARCHAR(500) & Convenção da Seção~\ref{sec:arquivamento} \\ \hline
\texttt{tamanho\_bytes} & BIGINT & \\ \hline
\texttt{hash\_sha256} & CHAR(64) & NOT NULL, indexado \\ \hline
\texttt{algoritmo} & VARCHAR(12) & Padrão SHA-256 \\ \hline
\texttt{enviado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{enviado\_em} & DATETIME(6) & NOT NULL \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsubsection*{Custódia}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: LACRE}\label{qua:dd-lacre}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{numero} & VARCHAR(40) & UNIQUE, NOT NULL \\ \hline
\texttt{lacre\_anterior\_id} & BIGINT & FK $\rightarrow$ LACRE, NULL. Encadeia reselagens \\ \hline
\texttt{situacao} & ENUM & INTACTO, ROMPIDO, SUBSTITUIDO \\ \hline
\texttt{aplicado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{aplicado\_em} & DATETIME(6) & \\ \hline
\texttt{rompido\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NULL \\ \hline
\texttt{rompido\_em} & DATETIME(6) & NULL \\ \hline
\texttt{justificativa\_rompimento} & TEXT & Obrigatória quando há rompimento (RN10) \\ \hline
\texttt{foto\_anexo\_id} & BIGINT & FK $\rightarrow$ ANEXO, NULL \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: MOVIMENTACAO}\label{qua:dd-mov}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{tipo} & ENUM & REMESSA, TRANSPORTE, RECEBIMENTO, RECUSA, DEVOLUCAO \\ \hline
\texttt{etapa} & TINYINT & Etapa legal correspondente (RF42) \\ \hline
\texttt{origem\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{destino\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{data\_hora\_saida} & DATETIME(6) & \\ \hline
\texttt{data\_hora\_chegada} & DATETIME(6) & NULL \\ \hline
\texttt{condicoes\_adequadas} & BOOLEAN & NULL \\ \hline
\texttt{houve\_intercorrencia} & BOOLEAN & \\ \hline
\texttt{descricao\_intercorrencia} & TEXT & \\ \hline
\texttt{codigo\_rastreamento} & VARCHAR(40) & \\ \hline
\texttt{motorista} & VARCHAR(120) & Responsável pelo transporte (migração 010) \\ \hline
\texttt{placa\_veiculo} & VARCHAR(8) & Placa do veículo (migração 010) \\ \hline
\texttt{situacao} & ENUM & PENDENTE, ACEITA, RECUSADA \\ \hline
\texttt{motivo\_recusa} & TEXT & Obrigatório na recusa (RN19) \\ \hline
\texttt{criado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NOT NULL \\ \hline
\texttt{aprovado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NULL. Deve diferir de \texttt{criado\_por\_id} (RN16) \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: ARMAZENAMENTO}\label{qua:dd-arm}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{central} & VARCHAR(80) & Unidade da central de custódia \\ \hline
\texttt{posicao} & VARCHAR(40) & Localização física na guarda \\ \hline
\texttt{entrada\_em} & DATETIME(6) & NOT NULL \\ \hline
\texttt{saida\_em} & DATETIME(6) & NULL \\ \hline
\texttt{prazo\_guarda\_ate} & DATE & Base do alerta de vencimento (RF40) \\ \hline
\texttt{recebido\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{situacao} & ENUM & GUARDADO, RETIRADO, VENCIDO \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsubsection*{Perícia}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: PERICIA}\label{qua:dd-pericia}
\begin{tabularx}{\textwidth}{|L{0.24\textwidth}|L{0.24\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{processo\_id} & BIGINT & FK $\rightarrow$ PROCESSO, NOT NULL \\ \hline
\texttt{perito\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NULL até a designação \\ \hline
\texttt{credencial\_id} & BIGINT & FK $\rightarrow$ CREDENCIAL, NULL. Permissão que autoriza o perito \\ \hline
\texttt{area\_pericial} & VARCHAR(60) & \\ \hline
\texttt{prioridade} & ENUM & NORMAL, URGENTE \\ \hline
\texttt{solicitada\_em} & DATETIME(6) & NOT NULL \\ \hline
\texttt{recebida\_em} & DATETIME(6) & NULL \\ \hline
\texttt{concluida\_em} & DATETIME(6) & NULL \\ \hline
\texttt{situacao} & ENUM & SOLICITADA, DESIGNADA, RECEBIDA, EM\_EXECUCAO, CONCLUIDA, RECUSADA \\ \hline
\texttt{motivo\_recusa} & TEXT & \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: LAUDO}\label{qua:dd-laudo}
\begin{tabularx}{\textwidth}{|L{0.24\textwidth}|L{0.24\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{pericia\_id} & BIGINT & FK $\rightarrow$ PERICIA, NOT NULL \\ \hline
\texttt{numero} & VARCHAR(40) & NOT NULL \\ \hline
\texttt{versao} & SMALLINT & NOT NULL, inicia em 1. UNIQUE com \texttt{numero} \\ \hline
\texttt{laudo\_anterior\_id} & BIGINT & FK $\rightarrow$ LAUDO, NULL. Versionamento (RN05) \\ \hline
\texttt{conteudo} & LONGTEXT & NULL nos laudos em PDF (D-43); preenchido só nos laudos antigos, em texto \\ \hline
\texttt{hash\_vestigios} & CHAR(64) & NOT NULL. Vínculo exigido pela RN13 \\ \hline
\texttt{hash\_laudo} & CHAR(64) & NOT NULL. SHA-256 dos bytes do PDF; nos laudos antigos, do texto \\ \hline
\texttt{assinatura\_ed25519} & VARCHAR(128) & \\ \hline
\texttt{assinado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{assinado\_em} & DATETIME(6) & \\ \hline
\texttt{anexo\_pdf\_id} & BIGINT & FK $\rightarrow$ ANEXO (tipo LAUDO), preenchido na criação do laudo e imutável depois; NULL só nos laudos antigos em texto \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsubsection*{Encerramento}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: DESCARTE}\label{qua:dd-descarte}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{tipo} & VARCHAR & DESCARTE, TRANSFERENCIA\_DEFINITIVA, ANALISE\_DESTRUTIVA, DEVOLUCAO\_INTERESSADO ou OUTROS (observação obrigatória). RESTITUICAO só em registros anteriores à migração 013. GUARDA\_CONTRAPROVA ainda não aceita \\ \hline
\texttt{fluxo} & VARCHAR(12) & SOLICITACAO (fluxo da D-27, só registros antigos) ou DETERMINACAO (D-35) \\ \hline
\texttt{situacao} & VARCHAR(12) & Fluxo novo: PENDENTE, DETERMINADA, EXECUTADA, REVOGADA ou FALHA. Fluxo antigo: PENDENTE, SOLICITADA, APROVADA, RECUSADA ou FALHA \\ \hline
\texttt{autorizacao\_anexo\_id} & BIGINT & FK $\rightarrow$ ANEXO, NOT NULL. Decisão ou sentença anexada (RN20) \\ \hline
\texttt{did\_magistrado} & VARCHAR(200) & NOT NULL. DID de quem determinou (ou aprovou, no fluxo antigo) \\ \hline
\texttt{determinado\_por\_id}, \texttt{determinada\_em}, \texttt{determinacao\_operation\_id}, \texttt{numero\_documento\_decisao} & BIGINT, DATETIME(6), VARCHAR & Quem determinou, quando, a operação no ledger e o número da decisão. Imutáveis depois de gravados \\ \hline
\texttt{executado\_por\_id}, \texttt{execucao\_operation\_id}, \texttt{executor\_matricula}, \texttt{data\_hora\_encerramento} & BIGINT, VARCHAR, DATETIME(6) & Central que executou, a operação no ledger, a matrícula copiada no momento da execução (pode ficar vazia) e a data e hora do encerramento. Verificação reforçada: o executor difere de quem determinou (RN16) \\ \hline
\texttt{numero\_documento\_encerramento}, \texttt{local\_destinacao} & VARCHAR(60), VARCHAR(200) & Documento e local do encerramento, preenchidos uma única vez, na execução \\ \hline
\texttt{recibo\_anexo\_id}, \texttt{encerramento\_hash} & BIGINT, CHAR(64) & Recibo opcional e \textit{hash} do encerramento, o mesmo valor que vai ao ledger \\ \hline
\texttt{revogado\_por\_id}, \texttt{motivo\_revogacao} & BIGINT, TEXT & Quem revogou a determinação e por quê \\ \hline
\texttt{solicitado\_por\_id}, \texttt{aprovado\_por\_id} & BIGINT & Só no fluxo antigo. RN16 vale entre os dois \\ \hline
\texttt{executado\_em} & DATETIME(6) & \\ \hline
\texttt{observacao} & TEXT & \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsubsection*{Integridade e ledger}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: CREDENCIAL}\label{qua:dd-credencial}
\begin{tabularx}{\textwidth}{|L{0.24\textwidth}|L{0.24\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{tipo} & ENUM & PERMISSAO, COC \\ \hline
\texttt{identificador} & VARCHAR(120) & UNIQUE, NOT NULL. Devolvido pelo gateway \\ \hline
\texttt{titular\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NOT NULL \\ \hline
\texttt{emissor\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NOT NULL \\ \hline
\texttt{processo\_id} & BIGINT & FK $\rightarrow$ PROCESSO, NULL \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NULL \\ \hline
\texttt{emitida\_em} & DATETIME(6) & NOT NULL \\ \hline
\texttt{valida\_ate} & DATETIME(6) & NULL para validade indeterminada \\ \hline
\texttt{situacao} & ENUM & VIGENTE, REVOGADA, EXPIRADA \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\nota{O conteúdo da credencial não é replicado no banco. Guardam-se o
identificador e os vínculos necessários à consulta; o documento verificável vive
no ledger e na wallet do titular. Replicá-lo criaria duas fontes de verdade para
o mesmo fato, exatamente o que a arquitetura quer evitar.}

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: REGISTRO\_LEDGER}\label{qua:dd-ledger}
\begin{tabularx}{\textwidth}{|L{0.24\textwidth}|L{0.24\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{operation\_id} & VARCHAR(64) & Identificador da operação assinada \\ \hline
\texttt{tipo\_envelope} & VARCHAR(40) & Tipo da operação ou do comando \\ \hline
\texttt{envelope\_json} & LONGTEXT & Envelope assinado, enviado ao \textit{gateway} \\ \hline
\texttt{hash\_canonico} & CHAR(64) & \textit{Hash} do envelope em JSON canônico \\ \hline
\texttt{agregado\_id} & VARCHAR(200) & Ativo a que a operação pertence; define a ordem de publicação \\ \hline
\texttt{entidade\_origem}, \texttt{registro\_origem\_id} & VARCHAR(30), BIGINT & Registro de domínio de origem (chave polimórfica) \\ \hline
\texttt{evento} & VARCHAR(40) & Evento de domínio \\ \hline
\texttt{evento\_nome} & VARCHAR, gerada & Nome do evento sem o sufixo; coluna virtual indexada para a consulta de movimentações (migração 015; D-45) \\ \hline
\texttt{vestigio\_id} & BIGINT & Desnormalizado para a linha do tempo \\ \hline
\texttt{estado} & VARCHAR(20) & PENDENTE, PROCESSANDO, PUBLICADO, FALHA, EXPIRADA \\ \hline
\texttt{tentativas}, \texttt{lease\_ate}, \texttt{lease\_token}, \texttt{proxima\_tentativa\_em}, \texttt{expires\_at} & vários & Controle de reivindicação, retentativa e validade (10 min) \\ \hline
\texttt{tx\_hash}, \texttt{bloco} & VARCHAR(128), BIGINT & NULL até a confirmação; recibo do \textit{gateway} \\ \hline
\texttt{erro}, \texttt{erro\_codigo} & TEXT, VARCHAR(60) & Última falha \\ \hline
\texttt{criado\_em}, \texttt{ancorado\_em} & DATETIME(6) & UTC \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
A reivindicação de cada operação é um único \texttt{UPDATE} atômico que só libera
uma operação quando não há outra aberta no mesmo ativo, o que preserva a ordem por
agregado mesmo com vários laços concorrentes (\texttt{OUTBOX\_CONCORRENCIA}).
A idempotência vem da unicidade do \texttt{operation\_id} e, no ledger, da
operação assinada: se a aplicação cair entre gravar no banco e confirmar no
ledger, a retentativa reenvia os mesmos bytes e não produz registro duplicado. A
fila é varrida por \texttt{(estado, criado\_em)}.

\medskip
\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: LOG\_AUDITORIA}\label{qua:dd-log}
\begin{tabularx}{\textwidth}{|L{0.24\textwidth}|L{0.24\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{interveniente\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE, NULL em eventos do sistema \\ \hline
\texttt{acao} & VARCHAR(40) & NOT NULL \\ \hline
\texttt{entidade} & VARCHAR(30) & NOT NULL \\ \hline
\texttt{registro\_id} & BIGINT & \\ \hline
\texttt{data\_hora} & DATETIME(6) & NOT NULL, UTC \\ \hline
\texttt{ip} & VARCHAR(45) & Comporta IPv6 \\ \hline
\texttt{user\_agent} & VARCHAR(255) & \\ \hline
\texttt{hash\_anterior} & CHAR(64) & NOT NULL \\ \hline
\texttt{hash\_registro} & CHAR(64) & NOT NULL, UNIQUE \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Diagrama entidade-relacionamento}

\begin{figure}[htbp]
\centering
\begin{tikzpicture}[
  ent/.style={draw, rounded corners=2pt, font=\scriptsize, align=center,
              text width=2.9cm, minimum height=7.5mm, inner sep=2pt},
  central/.style={ent, very thick}
]
  \node[ent]     (led) at (0,4.7)    {REGISTRO\_LEDGER};
  \node[ent]     (cre) at (0,2.4)    {CREDENCIAL};
  \node[ent]     (pro) at (-5.0,2.4) {PROCESSO};
  \node[ent]     (anx) at (5.0,2.4)  {ANEXO};
  \node[ent]     (itv) at (-5.0,0)   {INTERVENIENTE};
  \node[ent]     (vin) at (-5.0,4.7) {VINCULO\_PROCESSO};
  \node[central] (ves) at (0,0)      {VESTIGIO};
  \node[ent]     (lac) at (5.0,0)    {LACRE};
  \node[ent]     (tip) at (-5.0,-2.4){TIPO\_VESTIGIO};
  \node[ent]     (per) at (0,-2.4)   {PERICIA};
  \node[ent]     (mov) at (5.0,-2.4) {MOVIMENTACAO};
  \node[ent]     (arm) at (-5.0,-4.9){ARMAZENAMENTO};
  \node[ent]     (lau) at (0,-4.9)   {LAUDO};
  \node[ent]     (des) at (5.0,-4.9) {DESCARTE};

  \draw (led) -- (cre);
  \draw (cre) -- (ves);
  \draw (pro) -- (ves);
  \draw (anx) -- (ves);
  \draw (itv) -- (ves);
  \draw (vin) -- (pro);
  \draw (vin.west) -- (-7.6,4.7) -- (-7.6,0) -- (itv.west);
  \draw (lac) -- (ves);
  \draw (tip) -- (ves);
  \draw (mov) -- (ves);
  \draw (per) -- (ves);
  \draw (lau) -- (per);
  \draw (arm.east) -- (-2.4,-4.9) -- (-2.4,-1.0) -- (ves.south west);
  \draw (des.west) -- (2.9,-4.9) -- (2.9,-1.0) -- (ves.south east);
  \draw (lac.north east) to[out=40,in=-40,looseness=5] (lac.south east);
\end{tikzpicture}
\caption{Diagrama entidade-relacionamento}
\label{fig:der}
\fonte{Elaborado pelo autor.}
\end{figure}

Todas as relações do diagrama são de um para muitos, exceto CREDENCIAL e
REGISTRO\_LEDGER, que são de um para um. O laço em LACRE representa a
auto-referência das reselagens. As entidades PERFIL, LOG\_AUDITORIA e
AUDITORIA\_CABECA foram omitidas do desenho: a primeira é tabela de domínio de
INTERVENIENTE, e as duas últimas não mantêm chave estrangeira para o domínio.

\subsection{Decisões de modelagem}

\begin{enumerate}[leftmargin=1.6em,itemsep=3pt]
  \item \textbf{Identificação por rótulos, não por hierarquia.} Um eventual
  fracionamento geraria novos \texttt{rotulo\_evidencia} sob o mesmo
  \texttt{rotulo\_conjunto}, e a unificação exigiria conjunto comum (RN18). A
  linhagem específica ficaria em uma entidade OPERACAO\_AMOSTRA, hoje não criada
  porque essas operações estão fora do MVP; o modelo preserva a possibilidade sem
  obrigar o VESTIGIO a carregar auto-referência.

  \item \textbf{Chave estrangeira polimórfica em REGISTRO\_LEDGER.} O par
  \texttt{entidade\_origem} e \texttt{registro\_origem\_id} aponta para tabelas
  diferentes e, por isso, não pode ser declarado como FK no MySQL. É uma
  concessão consciente: a alternativa seria uma coluna anulável por entidade de
  origem, o que engessaria o modelo a cada novo tipo de evento. A integridade
  passa a ser responsabilidade da aplicação, e a restrição de unicidade sobre a
  tripla cobre o caso que realmente importa, que é a duplicidade.

  \item \textbf{Nenhuma exclusão em cascata.} Nenhum relacionamento usa
  \texttt{ON DELETE CASCADE}, porque nenhum registro é excluído (RN03, RN11). Todo
  relacionamento é declarado com \texttt{ON DELETE RESTRICT}.

  \item \textbf{A proibição de exclusão é reforçada no banco.} O usuário de
  aplicação do MySQL recebe apenas \texttt{SELECT}, \texttt{INSERT} e
  \texttt{UPDATE}, sem \texttt{DELETE} e sem \texttt{DROP}, e \textit{triggers}
  \texttt{BEFORE DELETE} e \texttt{BEFORE UPDATE} bloqueiam a exclusão e a
  alteração dos campos cobertos pelo \textit{hash} ancorado. Um erro de código
  deixa de ser capaz de violar a RN03.

  \item \textbf{Estado no VESTIGIO, eventos nas tabelas filhas.} O vestígio
  carrega o estado corrente para permitir consulta e filtro em SQL; o histórico
  que produziu esse estado vive em MOVIMENTACAO, LACRE, PERICIA e
  REGISTRO\_LEDGER. É desnormalização deliberada, em favor da consulta.

  \item \textbf{Segregação de funções no esquema.} As colunas
  \texttt{criado\_por\_id} e \texttt{aprovado\_por\_id} existem em MOVIMENTACAO e
  DESCARTE justamente para que a RN16 seja verificável sobre o dado, e não apenas
  no código.

  \item \textbf{Regras reforçadas no banco, não só no código.} A migração 014
  acrescenta restrições \texttt{CHECK} (o executor da destinação difere de quem a
  determinou; no fluxo novo não há solicitante) e recria o \textit{trigger} de
  DESCARTE: a determinação é imutável, e documento, local e dados da execução são
  preenchidos uma única vez. A mesma migração fecha uma brecha da 012, em que o
  \texttt{CHECK} de VINCULO\_PROCESSO deixava passar uma revogação sem autor e sem data.

  \item \textbf{Ancoragem é estado, não efeito colateral.} O campo
  \texttt{estado} de REGISTRO\_LEDGER é o que a interface lê para mostrar
  pendente, ancorado ou falho (RF53). Sem essa coluna, uma falha de rede no
  gateway seria indistinguível de um registro nunca tentado.
\end{enumerate}

\subsection{Notas de implementação}

\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item Acesso por SQL puro (\texttt{mysql2}), sem ORM; as migrações são arquivos \texttt{.sql} numerados (001 a 015), aplicados por \texttt{backend/api/scripts/migrate.js}.
  \item Charset \texttt{utf8mb4} em todo o esquema, para aceitar acentuação e caracteres fora do plano básico.
  \item \texttt{DATETIME(6)} em vez de \texttt{TIMESTAMP}: a faixa de \texttt{TIMESTAMP} termina em 2038 e o registro digital é perpétuo (RN11).
  \item Colunas de hash como \texttt{CHAR(64)}, não \texttt{VARCHAR}: o comprimento de um SHA-256 em hexadecimal é fixo.
  \item As \texttt{ENUM} de valores fechados por lei --- fase e etapa --- ficam no esquema. As listas que mudam com a prática, como tipo de vestígio, ficam em tabela de domínio.
  \item As migrações são versionadas no repositório desde a primeira. A carga inicial cria os perfis, os tipos de vestígio e processos sintéticos; o primeiro administrador é criado por \texttt{./custody.sh seed}, de forma interativa, sem senha em arquivo.
\end{itemize}

\subsection{Rastreabilidade entre requisitos e entidades}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Rastreabilidade entre entidades e requisitos}\label{qua:rastr-entidades}
\begin{tabularx}{\textwidth}{|L{0.26\textwidth}|X|}
\hline
\textbf{Entidade} & \textbf{Requisitos atendidos} \\ \hline
INTERVENIENTE, PERFIL & RF01, RF03, RF04, RF47, RF48, RN07 \\ \hline
PROCESSO & RF05, RF27, D-34 \\ \hline
VINCULO\_PROCESSO & RF59, RF60, RN22, RN23 \\ \hline
TIPO\_VESTIGIO & RF26, RF42 \\ \hline
VESTIGIO & RF06--RF10, RF31--RF33, RF42, RF61, RN01, RN12 \\ \hline
ANEXO & RF11, RF29, RF36, RF37, RN09 \\ \hline
LACRE & RF12, RF34, RF35, RN10, RN21 \\ \hline
MOVIMENTACAO & RF13, RF14, RF16, RF57, RN02, RN16, RN19 \\ \hline
PERICIA & RF17, RF18 \\ \hline
AUDITORIA\_CABECA & RF43, RF44, RN14 \\ \hline
LAUDO & RF19, RF30, RN05, RN13 \\ \hline
ARMAZENAMENTO & RF39, RF40 \\ \hline
DESCARTE & RF41, RF62--RF64, RN11, RN16, RN20 \\ \hline
CREDENCIAL & RF49, RF50, RN17 \\ \hline
REGISTRO\_LEDGER & RF15, RF45, RF51--RF53, RN15 \\ \hline
LOG\_AUDITORIA & RF23--RF25, RF43, RF44, RN03, RN06, RN14 \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

% =====================================================================
\section{Telas do MVP}
\label{sec:telas}

Consolidação das anotações manuscritas, dos mockups e da reunião. São onze
telas, mais a tela de troca obrigatória de senha do primeiro acesso, que não
consta da v3.

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Telas do produto mínimo viável}\label{qua:telas}
\begin{tabularx}{\textwidth}{|L{0.07\textwidth}|L{0.26\textwidth}|X|}
\hline
\textbf{\#} & \textbf{Tela} & \textbf{Conteúdo} \\ \hline
\multicolumn{3}{|l|}{\textit{Bloco comum}} \\ \hline
T-01 & Login & Usuário e senha. A pessoa entra direto no painel do seu perfil; a identidade e a chave ficam por trás (D-20). \\ \hline
T-02 & Dashboard & Barra lateral retrátil, barra de navegação superior e área central. Conteúdo varia por perfil. Contadores e pendências calculados na API (D-45), inclusive \textquotedblleft Com não conformidade de lacre\textquotedblright{} (D-49); para quem é sujeito a vínculo, o quadro \textquotedblleft Seus vínculos\textquotedblright{} (D-50). \\ \hline
\multicolumn{3}{|l|}{\textit{Central de Custódia}} \\ \hline
T-03 & Cadastro de vestígio (FAV) & Formulário com local e instante da coleta e os atributos próprios do tipo de vestígio (D-37). Calcula o SHA-256 do vestígio e submete \texttt{COLETA\_REGISTRAR}. Disponível também ao Ministério Público (D-38). O procedimento é informado pelo número (com sugestões dos existentes) e pelo tipo; número novo cria o procedimento no envio (D-51). \\ \hline
T-04 & Recebimento & Lista de itens em trânsito, com tipo e descrição do vestígio. Antes de registrar, o sistema confere o lacre e, se não conferir, pergunta se o usuário quer corrigir ou prosseguir mesmo assim (a custódia passa a comprometida). Registra a chegada, as condições e a intercorrência do transporte. Recusar com justificativa. Lista paginada no servidor (D-45). \\ \hline
T-05 & Movimentações & Remessa para perícia ou arquivamento, com origem, destino e assinatura da transferência, e os dados de transporte: saída, motorista, placa e código de rastreamento. O vestígio é escolhido num campo com busca; o histórico de movimentações vem de consulta própria, paginada (D-45). \\ \hline
T-06 & Arquivo & Inventário do que está guardado, paginado e ordenado no servidor. Busca por rótulo, Processo/Procedimento, \textit{hash}, responsável, categoria, lacre e período da coleta (D-46). Sem alerta de prazo de guarda (RF40 fora do MVP). \\ \hline
T-07 & Destinação final & Três blocos (D-35). \textit{Determinar}: o Magistrado ou o Delegado escolhe o vestígio visível e o tipo permitido ao seu cargo e anexa a decisão. \textit{Autorizadas aguardando execução}: a Central executa informando documento e local, com recibo opcional; responsável e matrícula vêm da sessão; o Magistrado revoga qualquer determinação e o Delegado só a que ele mesmo determinou. \textit{Concluídas}: quem decidiu, quem executou, matrícula, documento, local, data e hora e recibo. Encerra a cadeia. \\ \hline
T-08 & Relatórios & Relatório por procedimento, escolhido num campo com busca (D-47), e comprovante por vestígio (\textit{hash}, carimbo UTC, transação e bloco de cada evento). Download do laudo vigente em PDF (D-43). PDF do relatório pela impressão do navegador; XML fora do MVP. \\ \hline
\multicolumn{3}{|l|}{\textit{Perito}} \\ \hline
T-09 & Perícia & Passo a passo em quatro etapas: iniciar a perícia (rompe o lacre, com justificativa), emitir laudo enviando um arquivo PDF (e novas versões, com download), resselar e devolver à Central. A perícia pode partir também da custódia comprometida (D-49). \\ \hline
\multicolumn{3}{|l|}{\textit{Administração}} \\ \hline
T-10 & Gestão de usuários & Criar usuário (DID gerado e ativado internamente; cargo obrigatório para o perfil externo e opcional para o Coletor, que pode ser Delegado; instituição OAB ou DPE para o Advogado), redefinir senha, emitir e revogar credencial de permissão e gerir os vínculos do usuário aos procedimentos (botão \textquotedblleft Vínculos\textquotedblright: conceder com documento e validade opcional, revogar). Busca no servidor por nome ou login, perfil, cargo, instituição e situação (D-46). \\ \hline
T-11 & Auditoria e verificador & Linha do tempo por vestígio e verificação que recalcula o \textit{hash} e compara com o ledger (resultado Íntegro ou Divergente), mais a conferência de um arquivo contra o anexo registrado. Lista de vestígios com a mesma busca do Arquivo (D-46), sem restringir o estado. O verificador independente é a ferramenta de linha de comando da Seção~\ref{sec:componentes}. \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
A busca da tela T-06 usa os filtros por categoria previstos nos mockups
(balístico, veículos, material genérico e anexo digital), mais os campos da D-46.
Em todas as telas o rótulo do vestígio leva ao Verificador de quem pode verificar
(D-48), e o procedimento aparece como \textquotedblleft número $\cdot$ tipo\textquotedblright{} (D-47).

% =====================================================================
\section{Campos da Ficha de Acompanhamento de Vestígio}
\label{sec:fav}

Transcrição das anotações manuscritas, cruzada com as recomendações da Câmara
Técnica de Sistema Informatizado de Gestão de Vestígios (MJSP, 2023).

\subsection{Requisição}
\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Tipo de requisição, número, caso, ocorrência e área pericial
  \item Possui FAV anterior? Qual?
  \item Vestígio vinculado
  \item Necessidade de urgência
\end{itemize}

\subsection{Marcação de identificação --- o \textit{Lacre Digital}}

Conjunto de sete campos proposto por Silva (2024), adotado integralmente como
conteúdo mínimo gravado na credencial de cadeia de custódia (decisão D-13).

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Campos do Lacre Digital}\label{qua:lacre-digital}
\begin{tabularx}{\textwidth}{|L{0.24\textwidth}|L{0.07\textwidth}|X|}
\hline
\textbf{Dado} & \textbf{Sigla} & \textbf{Descrição} \\ \hline
Número da Evidência & NE & Identificador da evidência física para o processo judicial \\ \hline
Criador & CRI & Responsável pela coleta e pelo primeiro registro \\ \hline
Descrição da Evidência & DE & Descrição geral do item coletado \\ \hline
Número do Caso & NC & Identificador do caso ou dos autos judiciais \\ \hline
Data e Hora & DH & Carimbo de tempo da coleta, em UTC \\ \hline
Rótulo de Evidência & RE & Numeração individual gerada no primeiro registro \\ \hline
Rótulo de Conjunto & RC & Numeração de classificação do grupo a que o item pertence \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
Este projeto acrescenta dois campos próprios ao conjunto: o \textbf{hash
SHA-256} do vestígio digital e o \textbf{número do lacre físico}. O primeiro
garante a integridade do conteúdo; o segundo amarra o registro lógico ao
invólucro material, vínculo que nenhum dos trabalhos relacionados estabelece.

\nota{Os campos RE e RC substituem a solução de auto-referência que se cogitou
para tratar fracionamento e unificação. Fracionar é emitir novos RE sob o mesmo
RC; unificar é o movimento inverso. No modelo de dados, isso significa duas
colunas em \texttt{VESTIGIO} --- \texttt{rotulo\_evidencia} e
\texttt{rotulo\_conjunto} --- em vez de uma hierarquia de pai e filho.}

\subsection{Identificação do vestígio}
\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Tipo de vestígio, a partir de lista pré-cadastrada (genérica e definitiva)
  \item Descrição do material, qualitativa e quantitativa
  \item Localização e local de exame
  \item Individualização do vestígio
  \item Suporte: disco rígido, mídia removível, papel, embalagem
\end{itemize}

\subsection{Coleta (etapa 4)}
\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Data, hora, local e responsável
  \item Métodos e procedimentos utilizados
  \item Número da embalagem e número do lacre
  \item Imagens e descrição da embalagem
  \item Houve intercorrência?
\end{itemize}

\subsection{Transporte (etapa 6)}
\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Data e hora de saída; data e hora de chegada
  \item Responsável ou motorista
  \item As condições foram adequadas?
  \item Houve intercorrência no transporte?
  \item Código de rastreamento (identificador único)
\end{itemize}

\subsection{Recebimento (etapa 7)}
\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Confirmação ou recusa, com motivo
  \item Identificação do recebedor, data e hora
  \item Conferência do lacre; divergência leva ao estado \textit{CustódiaComprometida}
\end{itemize}

\subsection{Processamento (etapa 8)}
Ações que a Câmara Técnica exige que o sistema registre e que o DES v1.0 não
previa:

\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Registro de novos lacres
  \item Fracionamento do vestígio
  \item Unificação do vestígio
  \item Consumo do vestígio
  \item Exaurimento da amostra
  \item Transferência de custódia
\end{itemize}

\nota{Fracionamento e unificação alteram a cardinalidade do modelo: um vestígio
passa a poder ter pai e filhos. Decidir isso agora evita migração dolorosa
depois. Sugestão: atributo \texttt{vestigio\_origem\_id} auto-referenciado, no
mesmo padrão já adotado em \texttt{LACRE.lacre\_anterior\_id}. Na v4, fracionamento,
unificação, consumo e exaurimento estão fora do MVP e não foram implementados.}

\subsection{Categorias administrativas de material de prova}
Suporte, drogas, anexo digital, padrão de confronto (DNA) e balística.

% =====================================================================
\section{Ciclo de vida do vestígio}
\label{sec:fluxo}

A correspondência entre as dez etapas legais, os requisitos e os gatilhos de
escrita no ledger está na Seção~\ref{sec:requisitos}. Esta seção trata apenas
das transições de estado admitidas.

\subsection{Máquina de estados}

\begin{figure}[htbp]
\centering
\begin{tikzpicture}
  \node[estado] (rec) at (0,0)      {Reconhecido};
  \node[estado] (col) at (3.3,0)    {Coletado};
  \node[estado] (tra) at (6.6,0)    {EmTransporte};
  \node[estado] (reb) at (9.9,0)    {Recebido};
  \node[estado] (cus) at (6.6,-2.0) {Custodia\-Comprometida};
  \node[estado] (per) at (9.9,-2.0) {EmPericia};
  \node[estado] (pcd) at (9.9,-4.2) {Periciado};
  \node[estado] (arm) at (3.3,-4.2) {Armazenado};
  \node[terminal] (des) at (3.3,-6.2) {Descartado};

  \draw[->] (rec) -- (col);
  \draw[->] (col) -- (tra);
  \draw[->] (tra) -- (reb);
  \draw[->] (reb) -- (per);
  \draw[->] (per) -- (pcd);
  \draw[->] (pcd) -- (arm);

  % divergencia de lacre na conferencia do recebimento
  \draw[->] (tra.south) -- (cus.north);
  \node[font=\scriptsize\itshape, align=left, anchor=west] at (6.7,-1.0)
       {divergência \\ de lacre};

  % custodia comprometida segue para guarda
  \draw[->] (cus.south) -- (6.6,-3.3) -- (3.3,-3.3) -- (arm.north);

  % arquivamento direto, contornando pela borda superior
  \draw[->] (reb.north) -- (9.9,1.0) -- node[rot, above]{\itshape arquivamento direto} (1.65,1.0)
            -- (1.65,-4.2) -- (arm.west);

  \draw[->] (arm) -- node[rot, right]{\itshape determinação e execução} (des);
\end{tikzpicture}
\caption{Máquina de estados do vestígio}
\label{fig:estados}
\fonte{Elaborado pelo autor.}
\end{figure}

Não existe transição que remova o vestígio do sistema. O estado
\textit{Descartado} encerra o ciclo do objeto físico, mas o registro digital é
perpétuo, conforme RN11.

A determinação de destinação (D-35) não muda o estado do vestígio: ele só passa de
Armazenado a Descartado quando a Central executa. Enquanto houver determinação
pendente, a destinação antiga não pode ser solicitada, e a revogação devolve o vestígio
ao curso normal.

A figura não desenha as devoluções à Central (D-22): a partir de Recebido,
Periciado e CustodiaComprometida o vestígio pode voltar a EmTransporte, e a recusa
de uma remessa o devolve ao estado anterior (RN19). A divergência de lacre é
detectada na conferência do recebimento, a partir de EmTransporte, e o estado
CustodiaComprometida persiste em qualquer recebimento posterior (D-23); suas
saídas são Armazenado, EmTransporte e, desde a D-49, EmPericia. A perícia parte de
Recebido ou de CustodiaComprometida; no segundo caso o vestígio conserva a marca de
não conformidade e, se recebido de novo, volta a CustodiaComprometida. A figura ainda
não desenha a transição CustodiaComprometida $\rightarrow$ EmPericia.

% =====================================================================
\section{Escopo do MVP}
\label{sec:escopo}

O que está dentro do escopo é definido requisito a requisito pela coluna MVP da
Seção~\ref{sec:requisitos}: 57 dos 64 requisitos funcionais na v4.1 (51 de 58 na v4.0; 56 na v3). Ficam
de fora RF22, RF40, RF46, RF54, RF55, RF56 e RF58. Esta seção registra o que fica
de fora, e por quê.

\subsection{Fora do escopo}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Itens fora do escopo}\label{qua:fora-escopo}
\begin{tabularx}{\textwidth}{|L{0.38\textwidth}|X|}
\hline
\textbf{Item} & \textbf{Motivo} \\ \hline
Assinatura digital ICP-Brasil & Evolução EV-01; a assinatura Ed25519 da wallet cobre o não-repúdio no MVP \\ \hline
Integração com SINIC, e-Proc e CAD & Depende de convênio \\ \hline
Aplicativo móvel nativo & A interface web responsiva atende \\ \hline
Leitura por RFID ou código de barras dedicado & Depende de aquisição de hardware \\ \hline
Relatório em XML (RF22) & Cortado do MVP; o PDF atende como peça processual \\ \hline
Alertas de prazo de guarda (RF40) & Cortado do MVP; o prazo é registrado, sem alerta \\ \hline
Fracionamento, unificação, consumo e exaurimento (RF54 a RF56, RN18) & Cortados do MVP; o modelo preserva a possibilidade \\ \hline
Consulta de nós e altura de bloco na interface (RF58) & Cortada; a altura de bloco é de medição, por linha de comando \\ \hline
\textit{Backup} automatizado (RNF07) & Comando existe como \textit{stub}; evolução \\ \hline
IPFS privado distribuído & Cortado (P-01); o volume local por SHA-256 resolve o MVP \\ \hline
Armazenamento de binários em nuvem & Proposta de evolução (volume de terabytes, objetos imutáveis, URL assinada); ver \texttt{docs/proposta-armazenamento-em-nuvem.md} \\ \hline
Cripto-exclusão (\textit{crypto-shredding}) & Aparece no mockup; é tema de artigo, não de MVP \\ \hline
Monitoramento ambiental de armazenamento & Recomendação do MJSP fora do alcance de um trabalho individual \\ \hline
Guarda para contraprova como tipo de destinação & A semântica não está definida (o vestígio deixa a Central ou permanece guardado e marcado?). A API recusa o tipo (400); exige novo \textit{deploy} do \textit{chaincode} quando for feito \\ \hline
Gatilho da análise destrutiva no laudo & Hoje é um tipo de destinação determinado pelo Magistrado. O ideal, apontado pelo orientador, é o perito encerrar a custódia ao emitir o laudo, com justificativa e lacre vazio; exige nova transição assinada pelo perito \\ \hline
Guarda provisória com prazo de 60 dias e devolução à autoridade requisitante (Resolução 478, arts.~9º e 11) & O sistema supõe que todo vestígio nasce ligado a um procedimento instaurado e não tem cadastro de procedimento, nem alerta de prazo (RF40). A devolução exige que o Coletor ou o Delegado receba remessa, o que muda o \textit{chaincode} \\ \hline
Sigilo, vista dos autos e habilitação concedida pela própria autoridade & Hoje só o administrador concede o vínculo (D-32); os pontos de extensão estão reservados na API \\ \hline
Descrição textual da não conformidade do lacre; local, data e hora do rompimento informados pelo usuário; matrícula na linha do tempo (Resolução 478, art.~6º, §4º, e art.~8º, §§3º e 4º) & Hoje a conferência registra só o resultado (\texttt{lacreConfere}) e o rompimento guarda justificativa, autor e instante da confirmação. Incluir esses campos exige \textit{hash} novo ou \textit{chaincode} \\ \hline
Ícone de \textquotedblleft autorização de descarte\textquotedblright{} na ficha do procedimento & Sugestão do orientador; a T-02 já mostra o selo \textquotedblleft Destinação autorizada\textquotedblright{} por vestígio \\ \hline
Determinação de destinação em lote por procedimento e download da decisão & Fora do escopo; a mesma decisão pode ser reaproveitada por \textit{hash}, sem duplicar o arquivo \\ \hline
Rede de consórcio multi-institucional real & Executada como rede de teste local, com duas organizações e um \textit{orderer}; o \textit{gateway} usa uma única identidade Fabric (Org1MSP) \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

% =====================================================================
\section{Ambiente local}
\label{sec:ambiente}

Alvo: CachyOS (base Arch), execução integralmente em \textit{localhost}.

\subsection{Dependências}

\begin{lstlisting}[language=bash]
# Docker e Compose (o Fabric depende)
sudo pacman -S docker docker-compose
sudo systemctl enable --now docker
sudo usermod -aG docker $USER      # relogar depois

# Node.js 22.13 ou superior (API, wallet, gateway); jq e openssl (scripts da rede)
sudo pacman -S nodejs npm jq openssl

# O MySQL 8.4 sobe em contêiner pelo compose do projeto (nada a instalar)
\end{lstlisting}

\subsection{Ordem de subida}

\begin{enumerate}[leftmargin=1.6em,itemsep=1pt]
  \item \texttt{./custody.sh fabric-reset}, só se existir rede antiga: lista por nome exato o que remove e exige digitar a confirmação
  \item \texttt{./custody.sh fabric-up}: recria a rede (duas organizações, \textit{orderer}, CAs e o canal) com as versões fixadas; recusa se houver resíduo
  \item \texttt{./custody.sh deploy-cc}: implanta ou atualiza o \textit{chaincode} \texttt{custodychain}
  \item \texttt{./custody.sh up}: sobe MySQL, \textit{wallet}, \textit{gateway} (HTTPS) e API, e aplica as migrações
  \item \texttt{./custody.sh seed}: cria o primeiro administrador, de forma interativa
  \item Frontend: \texttt{VITE\_DATA\_MODE=api npm run dev}, em \texttt{http://localhost:5173}; \texttt{npm run dev:demo} abre a demonstração em modo simulado, sem \textit{backend}
\end{enumerate}

Também existem \texttt{status}, \texttt{verificar-trilha}, \texttt{simular-adulteracao},
\texttt{restaurar-adulteracao} e \texttt{stop}. O \texttt{backup} é um \textit{stub}.

\subsection{Pontos de atrito conhecidos}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Pontos de atrito do ambiente local}\label{qua:atrito}
\begin{tabularx}{\textwidth}{|L{0.26\textwidth}|X|}
\hline
\textbf{Ponto} & \textbf{Como tratar} \\ \hline
Certificado do \textit{gateway} & \texttt{./custody.sh up} gera uma CA local e o certificado em \texttt{backend/certs} (chaves 0600); a API recebe a CA em \texttt{GATEWAY\_CA\_CERT}. Sem a CA, o HTTPS falha, e o HTTP puro é recusado. \\ \hline
\texttt{network.sh down} & O \textit{script} de origem apaga contêineres e imagens \texttt{dev-peer*} de todo o Docker por filtro global, e já destruiu um laboratório de outro projeto. Está desativado neste repositório; o \texttt{fabric-reset} remove só por nome exato. \\ \hline
Docker 29 e peer 2.5.9 & O peer 2.5.9 falhou ao construir o \textit{chaincode} pelo socket (\textit{broken pipe}); o peer 3.1.5 construiu (D-19). A causa exata não foi confirmada. \\ \hline
Contexto seguro no navegador & O WebCrypto exige contexto seguro: abrir sempre \texttt{http://localhost:5173}, não o IP da rede. \\ \hline
Latência & Com a rede de teste, cada operação espera o bloco (o \texttt{BatchTimeout} é de 2~s). Na validação, o cenário de dez operações encadeadas levou cerca de 30~s, observação do teste, não medição controlada. Fila assíncrona é requisito, não refinamento. \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Convenção de arquivamento off-chain}
\label{sec:arquivamento}

Padrão derivado do manual de gestão de pastas e arquivos digitais do Tribunal
de Contas da União, adotado por Nascimento (2024) no mesmo domínio:

\begin{itemize}[leftmargin=1.4em,itemsep=1pt]
  \item Sem caracteres especiais, acentos, vírgulas ou parênteses em nomes
  \item Hífen como separador de palavras, não \textit{underscore}: o hífen não
  desaparece quando o nome é exibido como \textit{link} sublinhado
  \item Hierarquia de pastas, com subpastas separadas para o conteúdo original
  e para a cópia de trabalho:

  \begin{quote}\ttfamily\footnotesize
  INDEXADOR-NOMEDOCASO/ \\
  \hspace*{1em} PROVEDOR-OU-ORIGEM/ \\
  \hspace*{2em} INDEXADOR-NOMEDOCASO-DATA/
  \end{quote}
  \item O conteúdo original nunca é aberto nem editado: todo manuseio ocorre
  sobre a cópia, e o hash do original é reconferido a cada acesso
\end{itemize}

Na implementação atual os binários ficam em volume local, indexados por SHA-256,
com o \textit{hash} registrado no ledger; a convenção acima permanece como
referência de nomeação. O armazenamento em nuvem, necessário para volumes de
terabytes, está descrito como proposta de evolução em
\texttt{docs/proposta-armazenamento-em-nuvem.md} e não foi implementado.


% =====================================================================
\section{Processo de desenvolvimento}
\label{sec:processo}

A apresentação do processo de desenvolvimento acompanha o software e a
documentação técnica. Esta seção o registra.

\subsection{Rastro de versões}

O desenvolvimento é versionado em repositório Git independente, criado a partir
do clone de \texttt{leandroloffi/CustodyChain} (etiqueta \texttt{upstream-loffi-2024}
no último \textit{commit} do autor de origem), com o histórico preservado. O
registro tem duas camadas. A primeira é o histórico de \textit{commits}, com
mensagem descritiva por incremento. A segunda é o diretório \texttt{docs/}, com um
documento por fatia (\texttt{fatia-1} a \texttt{fatia-7}), contendo o que foi
entregue, as decisões, os riscos conhecidos e o que foi ou não validado ao vivo. O
arquivo \texttt{claude.md} consolida o contexto e as decisões já tomadas.

O fluxo de trabalho separa arquitetura, implementação e revisão independente, com
aprovação do autor sobre a especificação e o plano antes de implementar.
Distingue decisões de forma --- como implementar algo já previsto --- de decisões
de escopo --- se algo fora do documento deveria existir. O projeto anterior em
ASP.NET (versões v0.1 a v0.15) foi descontinuado e serviu de referência de regras.

\subsection{Política de aderência ao documento}

Toda implementação deve ter base nesta documentação técnica, e qualquer extensão
fora dela exige aprovação explícita \textbf{antes} de ser codificada. A v4 existe
porque a implementação divergiu da v3 em pontos deliberados, listados nas decisões
D-19 a D-44 e nos requisitos com marcação \textbf{A}, e essas divergências
precisam de aprovação formal antes de serem tratadas como definitivas.

A razão é a rastreabilidade: a documentação técnica é o que o avaliador lê, e
divergir dela silenciosamente comprometeria o vínculo entre requisito e código
registrado na Seção~\ref{sec:dados}.

\subsection{Defeitos relevantes encontrados}

\begin{quadroabnt}{qua:defeitos}{Defeitos com consequência de projeto}
\begin{tabularx}{\textwidth}{|L{0.22\textwidth}|X|L{0.24\textwidth}|}
\hline
\textbf{Defeito} & \textbf{Descrição} & \textbf{Correção} \\ \hline
Reformatação de \textit{payload} pelo banco &
O tipo \texttt{json} nativo do MySQL reordena chaves e normaliza espaçamento ao
gravar. O texto recuperado nunca é idêntico, byte a byte, ao que foi serializado
e teve o resumo criptográfico calculado --- o que impede reproduzir o hash e
compromete a verificação independente &
Coluna convertida para \texttt{longtext}; adoção de serialização determinística
(D-17). Registros anteriores à correção permanecem com o \textit{payload} já
reformatado, limitação retroativa documentada (projeto anterior) \\ \hline
Reset da rede deixava uma pasta vazia &
O \texttt{network.sh up} só gera o material criptográfico se
\texttt{organizations/peerOrganizations} não existir. A primeira versão do
\texttt{fabric-reset} apagava o conteúdo e deixava a pasta vazia, então o
\texttt{fabric-up} pulava a geração e peers e \textit{orderer} caíam sem \texttt{msp} &
\texttt{fabric-reset} passou a remover essas pastas quando vazias (\texttt{rmdir}); o
\texttt{fabric-up} recusa se \texttt{peerOrganizations} existir \\ \hline
Peer 2.5.9 não construía o \textit{chaincode} &
Com Docker 29.9.3, o \texttt{deploy-cc} falhava com \textit{broken pipe} no socket &
Fabric 3.1.5 fixado (D-19); causa exata não confirmada \\ \hline
Teste de ponta a ponta reaproveitava o login antigo &
Após a troca obrigatória de senha, o teste usava o objeto do primeiro login, ainda com
\texttt{deveTrocarSenha} verdadeiro &
O teste passou a entrar de novo com a senha nova \\ \hline
Base simulada antiga no navegador &
Dados do modo simulado gravados antes do campo \texttt{localColeta} causavam erro nas
telas de relatório e verificador &
Chave de armazenamento versionada (\texttt{cc.mock.base.v2}) \\ \hline
\end{tabularx}
\end{quadroabnt}

\nota{Este defeito não se manifesta em teste de componente: só aparece quando
existe verificação independente que tenta reconstruir o resumo a partir do que
ficou gravado. É o tipo de achado que justifica a construção do artefato
completo, e não apenas da camada de credenciais.}

% =====================================================================
\section{Estratégia de testes}
\label{sec:testes}

\subsection{Níveis}

\begin{quadroabnt}{qua:niveis-teste}{Níveis de teste}
\begin{tabularx}{\textwidth}{|L{0.19\textwidth}|X|L{0.20\textwidth}|}
\hline
\textbf{Nível} & \textbf{Escopo} & \textbf{Ambiente} \\ \hline
Unitário & Regras de negócio isoladas: transição de etapa, validação de lacre, segregação de funções, restrições de rótulo & Bancos e \textit{ledger} substitutos, sem contêineres \\ \hline
Integração & Caminho entre API, \textit{gateway} e \textit{chaincode}, e SQL contra MySQL descartável & Rede Fabric instanciada; MySQL real em banco de teste \\ \hline
Sistema & Casos de uso completos, do cadastro à destinação final & Ambiente local completo \\ \hline
Aceite & Validação dos fluxos por usuário-chave & Dados sintéticos \\ \hline
\end{tabularx}
\end{quadroabnt}

\subsection{Casos de teste críticos}

Cada caso referencia o requisito ou a regra que verifica. A coluna de situação
registra o estado na data de emissão deste documento.

\begin{quadroabnt}{qua:casos-teste}{Casos de teste críticos}
\begin{tabularx}{\textwidth}{|L{0.07\textwidth}|L{0.28\textwidth}|X|L{0.11\textwidth}|L{0.10\textwidth}|}
\hline
\textbf{ID} & \textbf{Cenário} & \textbf{Resultado esperado} & \textbf{Verifica} & \textbf{Situação} \\ \hline
\endhead
CT-01 & Cadastrar vestígio & Rótulos de evidência e de conjunto gerados e únicos & RF07, RN01 & Aprovado (e2e) \\ \hline
CT-02 & Anexar arquivo digital & Resumo SHA-256 do anexo calculado e conferido & RF36, RN09 & Automatizado \\ \hline
CT-03 & Alterar dado fora do sistema e reconferir & Divergência de integridade apontada & RF37 & Parcial \\ \hline
CT-04 & Receber vestígio com lacre divergente & Estado alterado para custódia comprometida e marca de não conformidade gravada no ledger e no banco (D-49); o número digitado não é guardado & RN21 & Aprovado (e2e); marca automatizada \\ \hline
CT-05 & Recusar remessa & Registro revertido ao estado anterior, sem item em situação indefinida & RN19 & Aprovado (e2e) \\ \hline
CT-06 & Iniciar perícia com perfil não autorizado & Operação negada & RN10 & Automatizado \\ \hline
CT-07 & Devolver vestígio com lacre rompido sem reselar & Remessa e guarda recusadas (\texttt{CC\_LACRE\_ROMPIDO}); reselagem vincula o lacre novo ao anterior & RF35, RN10 & Aprovado (e2e) \\ \hline
CT-08 & Tentar excluir registro por qualquer perfil & Exclusão indisponível na aplicação e negada pelo banco & RN03, RNF11 & Automatizado \\ \hline
CT-09 & Corrigir laudo emitido & Nova versão criada, anterior preservada & RN05 & Automatizado \\ \hline
CT-10 & Determinar e executar a destinação final & O Magistrado ou o Delegado determina com a decisão anexada; a Central executa com documento, local e recibo; vestígio encerrado, registro consultável, \textit{hash} do encerramento conferido pelo verificador & RF41, RF62, RF63, RN11 & Automatizado; ao vivo pendente \\ \hline
CT-19 & Executar a destinação por quem a determinou, ou determinar fora do cargo ou do tipo & Operação negada (RN16 no ledger; 403 \texttt{CARGO\_SEM\_PERMISSAO} na API): Delegado só devolução em inquérito; Ministério Público e Defesa nunca & RN16, RN20, D-34 & Automatizado \\ \hline
CT-20 & Acessar procedimento sem vínculo vigente & 404 idêntico ao de recurso inexistente; listas filtradas; consulta negada registrada na trilha & RN22, RN23 & Automatizado \\ \hline
CT-21 & Alterar no banco o local ou o documento do encerramento & Verificador acusa divergência (\textit{hash} do encerramento) & RF63 & Automatizado \\ \hline
CT-22 & Ministério Público cadastra e encaminha uma FAV; Juiz e Advogado tentam & Aceito para o Ministério Público; 403 para os demais & RF06, D-38 & Automatizado; ao vivo pendente \\ \hline
CT-23 & Perito emite o laudo enviando um PDF e depois uma nova versão com outro PDF; tenta um arquivo que não é PDF e o mesmo PDF duas vezes & Laudo ancorado com o \textit{hash} dos bytes; versão anterior preservada; arquivo não PDF e laudo repetido recusados (422 \texttt{LAUDO\_NAO\_E\_PDF}, 409 \texttt{LAUDO\_REPETIDO}); verificador Íntegro e vestígio sem alteração de \textit{hash} & RF19, RN05, D-43 & Automatizado; ao vivo pendente \\ \hline
CT-24 & Baixar o laudo vigente com e sem vínculo, com o arquivo alterado no disco & Download com vínculo e registro de \texttt{LAUDO\_BAIXADO}; 404 idêntico ao inexistente e consulta negada registrada sem vínculo; 409 se o arquivo foi alterado; Coletor sem acesso & RF19, RN22, RN23, D-43 & Automatizado; ao vivo pendente \\ \hline
CT-25 & Delegado ou Ministério Público tenta enviar o vestígio ao Perito & Recusado (422 \texttt{DESTINO\_INVALIDO} na API; \texttt{CC\_CARGO\_SEM\_PERMISSAO} no \textit{chaincode} do próximo \textit{deploy}); à Central, aceito & D-44 & Automatizado; ao vivo pendente \\ \hline
CT-27 & Pesquisar no Arquivo por \texttt{RE-2026-0016}, \texttt{re-2026-0016} e \texttt{0016}, e por parte do número do procedimento & O mesmo item é encontrado nos três casos; a busca por número acha o procedimento; sujeito a vínculo só vê os vinculados & D-46, RN22 & Automatizado; conferência manual pendente \\ \hline
CT-28 & Listar vestígios e movimentações com 10 mil e 50 mil vestígios & p95 dentro das metas da D-45; nenhuma página com mais itens que o limite & D-45 & Medido em 09/12/2026 (Quadro~\ref{qua:validacao}) \\ \hline
CT-29 & Iniciar a perícia de vestígio em custódia comprometida e depois recebê-lo de volta & Perícia aceita; a marca de não conformidade persiste e o recebimento volta a custódia comprometida; banco sem a marca acusado pelo verificador (\texttt{NAO\_CONFORMIDADE\_OMITIDA}) & D-49, RN21 & Automatizado (\textit{chaincode} em processo); ao vivo pendente \\ \hline
CT-30 & Membro da Defensoria vinculado a um procedimento abre o Painel, o Arquivo e o Verificador & Vê só os vestígios do procedimento vinculado; o quadro \textquotedblleft Seus vínculos\textquotedblright{} mostra o vínculo e a validade; vínculo vencido explica a lista vazia & D-50, RN22 & Automatizado \\ \hline
CT-31 & Cadastrar vestígio com número novo (Agente coletor e Delegado), de novo com o mesmo número, e o Delegado com número existente sem vínculo & Procedimento criado uma vez e reaproveitado (mesmo RC); vínculo de criação para o Delegado; 403 \texttt{PROCEDIMENTO\_SEM\_VINCULO} sem revelar dados, com a consulta negada na trilha; dois envios simultâneos não criam dois procedimentos & D-51, RN22 & Automatizado (inclusive com MySQL descartável); ao vivo pendente \\ \hline
CT-26 & Enviar direto ao \textit{gateway}, sem passar pela API, operação que o cargo não permite, recebimento com lacre divergente vindo de Coletado e operação antiga de destinação & \texttt{CC\_CARGO\_SEM\_PERMISSAO}, \texttt{CC\_LACRE\_DIVERGENTE\_NA\_ENTRADA} e \texttt{CC\_OPERACAO\_DESCONHECIDA} & D-40, D-41 & Automatizado em processo; ao vivo pendente (ambiente novo) \\ \hline
CT-11 & Aprovar ato que o próprio ator criou & Operação negada & RN16 & Automatizado \\ \hline
CT-12 & Agir com credencial expirada ou revogada & Ação bloqueada mesmo com sessão autenticada & RN17 & Automatizado \\ \hline
CT-13 & Fracionar e unificar amostra & Novos rótulos sob o mesmo rótulo de conjunto & RN18 & Fora do MVP \\ \hline
CT-14 & Consultar linha do tempo de um vestígio & Histórico completo e ordenado & RF15 & Aprovado (e2e) \\ \hline
CT-15 & Verificar integridade sem autenticação & Conferência por terceiro, sem acesso ao sistema, lendo o ledger pelo peer da Org2 & RF52, RNF16 & Aprovado \\ \hline
CT-16 & Emitir operação em rede instanciada & Transação confirmada, identificador e bloco registrados & RF51 & Parcial \\ \hline
CT-17 & Interromper a aplicação entre gravação e confirmação & Retentativa não duplica registro & Idempotência & Pendente \\ \hline
CT-18 & Operar com a rede indisponível & Registros enfileirados, estado pendente exibido, ancoragem concluída ao restabelecer & RNF20 & Pendente \\ \hline
\end{tabularx}
\end{quadroabnt}

\nota{Situação dos casos, em 08/11/2026. \textbf{Aprovado (e2e)}: exercitado ao vivo
pelo teste de ponta a ponta contra Fabric, \textit{wallet}, \textit{gateway} e MySQL reais.
\textbf{Automatizado}: coberto pela suíte automatizada (297 de 299 testes passam com
MySQL real, 2 ignorados), sem ser percorrido no ledger real; a rastreabilidade caso a
caso será conferida antes da versão final. \textbf{Parcial}: CT-03, porque a adulteração
foi coberta por testes, mas o comando de adulteração controlada não foi executado ao
vivo; CT-16, porque o identificador da transação foi conferido pelo verificador externo,
mas o número do bloco não foi conferido. \textbf{Pendente}: CT-17 e CT-18 não foram
testados com a rede ou a aplicação interrompidas.}

\subsection{Critérios de aceitação do produto}

\begin{alineas}
  \item cobertura das dez etapas do art.~158-B, incluídas armazenamento e destinação final;
  \item impossibilidade demonstrada de alteração ou exclusão de registro por qualquer perfil;
  \item detecção de adulteração em todos os casos submetidos;
  \item reconstituição da cadeia por terceiro, sem acesso ao sistema;
  \item ausência de perda de registro sob indisponibilidade da rede.
\end{alineas}

\nota{Situação dos critérios na v4: (a) as dez etapas estão implementadas, mas a
a destinação final em três atos (D-35) está implantada no ledger real desde 26/11/2026, mas ainda não foi percorrida ao vivo; (b)
a imutabilidade é coberta por testes, inclusive no MySQL real; (c) a taxa de detecção
de adulteração não foi medida; (d) a reconstituição por terceiro foi verificada em um
vestígio, pelo verificador externo; (e) a ausência de perda sob indisponibilidade da
rede não foi testada.}

% =====================================================================
\section{Situação de validação}
\label{sec:validacao}

Esta seção separa o que foi exercitado de verdade do que apenas existe no código.
Nenhum número de desempenho é apresentado: a ferramenta de medição não foi construída.

\begin{quadroabnt}{qua:validacao}{Situação de validação por funcionalidade, em 08/11/2026, 25/11/2026, 26/11/2026, 27/11/2026 e 09/12/2026}
\begin{tabularx}{\textwidth}{|L{0.30\textwidth}|X|L{0.22\textwidth}|}
\hline
\textbf{Funcionalidade} & \textbf{Evidência} & \textbf{Situação} \\ \hline
\endhead
Rede Fabric 3.1.5 recriada e \textit{chaincode} implantado & \texttt{fabric-up}, \texttt{deploy-cc}: canal com duas organizações; definição aprovada por Org1MSP e Org2MSP & Validado ao vivo \\ \hline
HTTPS do \textit{gateway} & Com a CA local responde conectado; HTTP puro e HTTPS sem a CA falham & Validado ao vivo \\ \hline
Suíte da API com MySQL real & 299 testes, 297 passam, 0 falham, 2 ignorados & Validado \\ \hline
Ciclo de custódia completo & Teste de ponta a ponta, 6 de 6: lacre errado leva a custódia comprometida; perícia, laudo, reselagem, devolução e Armazenado, com verificador Íntegro a cada passo; recusa volta a Coletado; nenhum texto de caso no ledger (RN15) & Validado ao vivo \\ \hline
Cadastro de vestígio com anexo & Teste de ponta a ponta, 5 de 5, em 08/11/2026: 202 e estado só muda após o ledger, depois Coletado/ANCORADO; verificador Íntegro; ledger só com identificadores e hashes (RN15); reenvio da mesma operação idempotente, sem duplicar o histórico & Validado ao vivo \\ \hline
Identidade, usuários e troca obrigatória de senha & Passo inicial do teste de ponta a ponta (criação, login, troca e novo login) & Validado ao vivo \\ \hline
Verificador externo (Org2) & Pacote íntegro: íntegro (saída 0); descrição alterada: divergente (saída 1); ativo inexistente: divergente (saída 1); arquivo ausente: saída 2 & Validado ao vivo \\ \hline
Trilha de auditoria local & \texttt{verificar-trilha}: 188 registros, cadeia e cabeça conferem & Validado ao vivo \\ \hline
Roteiro pelas telas, modo api & Percorrido pelo autor sem erro nos registros da API, da \textit{wallet} e do \textit{gateway}; a \textit{outbox} publicou todas as operações sem falha & Validado ao vivo; resultado visual não registrado \\ \hline
Destinação final em duas etapas (T-07, fluxo da D-27) & Percorrida em 25/11/2026 no ledger real: a Central solicita, o administrador e o externo com cargo Advogado não veem aprovar nem recusar, e o externo com cargo Juiz aprova. Fluxo substituído pela D-35 & Validado ao vivo (fluxo substituído) \\ \hline
Destinação final em três atos, vínculo ao procedimento, papéis jurídicos, atributos por tipo, recusa com motivos e Ministério Público cadastrando FAV (D-31 a D-38) & Migrações 011 a 014 aplicadas no banco real e \textit{chaincode} em sequência 3 implantado em 26/11/2026, com Org1MSP e Org2MSP aprovando; migração 014 aplicada também em um MySQL 8.4 descartável pela revisão, com os testes de integração do banco; \textit{outbox} sem falha e trilha íntegra (114 registros) após o reinício. O roteiro pelas telas (determinar, executar, revogar, 404 fora do vínculo, Delegado, Ministério Público) ainda não foi percorrido & Implantado; validação ao vivo pendente \\ \hline
Cargo do externo, conferência prévia do lacre e dados de transporte & Roteiro pelas telas em 25/11/2026 sobre a rede e o banco recriados (migrações 001 a 010), com a outbox sem falha e a trilha local íntegra & Validado ao vivo \\ \hline
Arquivo (T-06) & Coberto por testes automatizados & Não percorrido no ledger real \\ \hline
Suítes automatizadas em 27/11/2026 & API 364 testes (362 passam, 2 ignorados sem MySQL), \textit{chaincode} 121, frontend 164, \textit{gateway} 28, \textit{wallet} 28, verificador externo 17, módulo compartilhado 15 e ferramenta de medição 24; \textit{build} do frontend. Com o banco MySQL descartável, a API passou 426 testes (424 passam, 2 ignorados). A suíte da API teve uma falha intermitente em uma de quatro execuções, sem causa identificada & Validado \\ \hline
Revisão do coorientador de 09/12/2026 (D-45 a D-50) & API 435 testes (433 passam, 2 ignorados), frontend 219, \textit{chaincode} 130; com MySQL 8.4 descartável, 508 testes da API (506 passam, 2 ignorados), com a migração 015 aplicada inclusive sobre banco povoado. Teste de carga de leitura com 10 mil e 50 mil vestígios: todos os cenários dentro da meta; pior p95 com um cliente de 57,6~ms (10 mil) e 202,6~ms (50 mil), nas movimentações; com 10 clientes, 572~ms (50 mil). Dados em memória (tmpfs), num notebook; a repetir no servidor & Validado em processo e em banco descartável; telas sem conferência ao vivo; \textit{chaincode} não implantado \\ \hline
Laudo por arquivo PDF (D-43) & Emissão, versões, recusas, verificador, download e regressão do anexo do cadastro cobertos por testes, inclusive o contrato SQL em banco descartável & Validado em processo; telas T-08 e T-09 sem conferência ao vivo \\ \hline
\textit{Chaincode} com cargo, fluxo antigo fechado, guarda e destino único (D-40 a D-42 e D-44) & 121 testes do \textit{chaincode} em processo, com 19 casos das regras de cargo e os espelhos conferidos contra o contrato \texttt{regras-de-cargo.json} & Validado só em processo; \textbf{não implantado} \\ \hline
Ferramenta de medição com Caliper & 24 testes offline, contra o \textit{chaincode} em processo; nenhuma medição executada & Implementada; \textbf{não executada} \\ \hline
Simulação de adulteração do banco & Comando existe e é coberto por testes & Não executado ao vivo \\ \hline
Impressão em PDF (T-08) e conferência visual das telas & Somente construção e roteiro & Não registrado \\ \hline
Resiliência: \textit{gateway} derrubado no meio de uma operação & Planejado & Não testado (CT-17, CT-18) \\ \hline
Concorrência da \textit{outbox} (\texttt{OUTBOX\_CONCORRENCIA}) sob carga & Testes automatizados de ordem e duplicidade & Sem carga real \\ \hline
Medição própria: latência, vazão, conflitos de versão (MVCC), detecção de adulteração, crescimento do ledger & Ferramenta ainda não construída & Não medido \\ \hline
\end{tabularx}
\end{quadroabnt}

% =====================================================================
\section{Situação do desenvolvimento}
\label{sec:sprints}

\begin{quadroabnt}{qua:situacao}{Situação por incremento}
\begin{tabularx}{\textwidth}{|L{0.08\textwidth}|L{0.26\textwidth}|X|L{0.12\textwidth}|}
\hline
\textbf{Versão} & \textbf{Entrega} & \textbf{Conteúdo} & \textbf{Situação} \\ \hline
\endhead
v0.1--v0.15 & Projeto anterior (ASP.NET) & Modelo, onze telas, regras de negócio, \textit{outbox} e verificador sobre MySQL, com \textit{ledger} real parcial & Descontinuado, usado como referência \\ \hline
Incr. 0 & Demonstração simulada & Svelte, dados em \texttt{localStorage}, onze telas, regras RN16, RN19 e RN21, \textit{hash} real & Concluído \\ \hline
Fatia 1 & Identidade e \textit{wallet} & \textit{Wallet} custodial, DID, credencial de permissão, login e sessão & Concluída \\ \hline
Fatia 2 & Usuários & Gestão de usuários, \textit{outbox}, troca obrigatória de senha e rotação de chave & Concluída \\ \hline
Fatia 3 & Cadastro e verificador & \texttt{COLETA\_REGISTRAR}, verificador MySQL contra ledger, linha do tempo & Concluída \\ \hline
Fatia 4 & Ciclo de custódia & Remessa, recebimento, recusa, perícia, laudo e guarda & Concluída \\ \hline
Fatia 5a & Destinação e endurecimento & Destinação em duas etapas, Arquivo, HTTPS do \textit{gateway}, limite de tentativas de login & Concluída \\ \hline
Fatia 6 & Perícia, relatórios e verificador externo & T-09, reselagem, T-08, \texttt{txId} e bloco, \texttt{verificar-trilha}, verificador externo & Concluída \\ \hline
Fatia 7 & Ambiente Fabric & \texttt{fabric-up}, \texttt{fabric-reset}, versões fixadas & Concluída \\ \hline
Ajustes de 25/11 & Entrega do protótipo & Administrador sem autorizar destinação, cargo do externo, dados de transporte, conferência prévia do lacre, ferramenta de medição de latência (D-28 a D-30) & Entregue \\ \hline
Etapa 1 & Perfis jurídicos e vínculo & Delegado, Magistrado, Ministério Público e Defesa; vínculo ao procedimento com documento; consulta registrada; tipo do procedimento; recusa com motivos; atributos por tipo (D-31 a D-34, D-36, D-37; migrações 011 a 013) & Implantada; validação ao vivo pendente \\ \hline
Etapa 2 & Destinação em três atos e MP & Determinar, executar e revogar; \textit{hash} do encerramento; Ministério Público cadastrando FAV; PIC e notícia de fato (D-35, D-38; migração 014; \textit{chaincode} sequência 3) & Implantada; validação ao vivo pendente \\ \hline
Etapa 3 & Laudo em PDF, cargo no ledger e medição & Laudo por arquivo PDF; \textit{chaincode} com cargo na credencial, fluxo antigo fechado, guarda e destino único; ferramenta de medição com Caliper (D-40 a D-44) & Código pronto e revisado; \textit{chaincode} e medição ainda não implantados nem executados \\ \hline
Revisão de 09/12 & Escala e revisão do coorientador & Busca, paginação e ordenação no servidor; procedimento pelo número; rótulo como atalho ao Verificador; perícia a partir da custódia comprometida com marca de não conformidade; \textquotedblleft Seus vínculos\textquotedblright; cópia de segurança (D-45 a D-50; migração 015) & Código pronto e revisado; teste de carga executado; não implantado \\ \hline
--- & Medição & Vazão, latência, conflitos, detecção de adulteração, crescimento do \textit{ledger} & Pendente \\ \hline
--- & Armazenamento em nuvem & Proposta documentada; não implementada & Evolução \\ \hline
\end{tabularx}
\end{quadroabnt}

As onze telas previstas, mais a troca obrigatória de senha, estão implementadas, e a
camada de \textit{ledger} está em operação: o \textit{chaincode} \texttt{custodychain}
foi implantado na rede Fabric 3.1.5 e o ciclo de custódia foi exercitado ao vivo
(Quadro~\ref{qua:validacao}). O que permanece pendente é a medição de desempenho e
de detecção de adulteração, a validação de resiliência e a conferência visual final.
Por decisão do grupo em 24/11/2026, o protótipo foi entregue em 25/11, o único teste
quantitativo exigido é o de latência, a aceitação com usuários (TAM) fica registrada só
como planejamento metodológico e o texto de qualificação e a documentação ficam prontos
em 30/11.

% =====================================================================
\section{Riscos e pontos de atenção}
\label{sec:riscos}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Riscos e mitigações}\label{qua:riscos}
\begin{tabularx}{\textwidth}{|L{0.06\textwidth}|L{0.30\textwidth}|X|}
\hline
\textbf{\#} & \textbf{Risco} & \textbf{Mitigação} \\ \hline
R-01 & Números gerados por IA incorporados ao documento final. Material auxiliar produzido por ferramenta generativa afirma vazão de 845 transações por segundo e latência de 55~ms, valores ausentes da tese, cujas medições indicam cerca de 2,3~s por operação de credencial. &
Todo número no trabalho deve ter fonte citada ou medição própria. Nenhum valor gerado por IA entra sem verificação. \\ \hline
R-02 & Acusação de que o trabalho é apenas interface sobre código de terceiro &
Citar formalmente Loffi (2025), Petroni et al.\ (2020), Santamaría et al.\ (2023) e Lone e Mir (2019); posicionar o \texttt{did:legal:custodian} e as etapas 9 e 10 como contribuição própria \\ \hline
R-03 & Esforço de implementar \textit{chaincode}, \textit{gateway} e \textit{wallet} subestimado &
São três componentes além da aplicação. A mitigação é a ordem de construção da Seção~\ref{sec:componentes}, com critério de pronto por etapa, e o desenvolvimento das telas em paralelo sobre a implementação substituta \\ \hline
R-10 & Registro no INPI fora do prazo. O registro continua sendo uma das entregas do trabalho (a norma aplicável ao artigo está por confirmar) &
Corrigir autoria em registro concedido é mais oneroso que preencher na origem. Abrir o atendimento no núcleo de inovação antes do protocolo (pendência P-03) \\ \hline
R-04 & Rede Fabric não subir no ambiente local e travar o cronograma &
Materializado e mitigado: o peer 2.5.9 falhou ao construir o \textit{chaincode} com Docker 29. A rede foi recriada com versões fixadas (D-19) e validada em 08/11/2026; o \texttt{fabric-reset} evita o apagamento global de contêineres do \texttt{network.sh} \\ \hline
R-05 & Escopo voltar a inchar até os 46 requisitos do DES v1.0 &
A Seção~\ref{sec:escopo} é a fronteira. Item novo entra como evolução, não no MVP \\ \hline
R-06 & Fracionamento e unificação descobertos tarde &
Retirados do MVP (RF54 a RF56); o modelo preserva a possibilidade, e a decisão está declarada na Seção~\ref{sec:escopo} \\ \hline
R-07 & Perda da senha do usuário inviabiliza a chave dele na \textit{wallet} &
Como a identidade é custodiada (D-20), o administrador redefine a senha (RF02), mas a chave cifrada pela senha antiga fica inacessível, e a rotação gera uma chave nova. A recuperação de chave pelo administrador existe no \textit{chaincode} e não tem lado de \textit{wallet}. Documentar como limitação conhecida \\ \hline
R-08 & Citar implementações de terceiros como reproduzíveis sem verificar &
A rede de teste Polygon Mumbai, usada por Rana \textit{et al.} (2023), foi descontinuada em 2024. Citar o modelo e os resultados, nunca a implementação como replicável \\ \hline
R-09 & Tensão entre LGPD e imutabilidade levantada na banca sem resposta preparada &
Seção~\ref{sec:lgpd} declara a mitigação adotada e o que fica fora do escopo. Melhor declarar a limitação do que ser confrontado com ela \\ \hline
R-11 & \textit{Wallet} custodial amplia a superfície de confiança: a senha passa da API à \textit{wallet} e a chave do usuário vive no servidor &
Quem controla o servidor e captura a senha do usuário pode assinar por ele. O não-repúdio é custodiado, não absoluto. Mitigação parcial: chave cifrada por derivação da senha, sem rota de exportação, sessões curtas, \textit{wallet} só em \textit{loopback}. Declarar como limitação \\ \hline
R-12 & O \textit{gateway} usa uma única identidade Fabric (Org1MSP) e a rede tem um só \textit{orderer} &
Sem independência real entre organizações; o verificador externo lê pelo peer da Org2, mas as escritas passam pela Org1. Declarar como limitação do ambiente de teste \\ \hline
R-13 & Ausência de medição própria de latência &
Não afirmar desempenho, taxa de detecção ou conflitos sem medição. A ferramenta de latência (\texttt{npm run medir:latencia}) existe, mas ainda não foi executada; vazão, conflitos de versão e escalabilidade ficam como trabalho futuro (R-01) \\ \hline
R-14 & Dependência da versão do Docker e das imagens Fabric &
Versões fixadas em \texttt{versoes.env}; a imagem \texttt{fabric-nodeenv} usada na construção do \textit{chaincode} é de tag móvel. Registrar as versões no ambiente de cada medição \\ \hline
R-15 & Armazenamento de provas em volume local não escala a terabytes &
Proposta de armazenamento de objetos em nuvem, com imutabilidade e URL assinada, documentada como evolução; depende de decisão sobre sigilo, LGPD e redundância \\ \hline
R-16 & A conferência prévia do lacre responde ao destinatário da remessa se o número informado confere, o que permite tentativa e erro, e o \textit{hash} de transporte cobre campos de pouca variação (placa, motorista) &
O acesso é limitado a quem recebe a remessa e tem o lacre em mãos; o \textit{hash} só identifica quem já conhece os dados. Não há limite de tentativas específico: declarar como risco residual \\ \hline
R-17 & \textbf{Parcialmente mitigado no código} (D-40): o \textit{chaincode} do próximo \textit{deploy} impõe o cargo, mas continuam só na API o tipo do procedimento e o vínculo. Enquanto não for implantado, o ledger atual (sequência 3) segue permissivo: o cargo (Juiz, Delegado, Ministério Público, Advogado) é imposto na API, e o \textit{chaincode} só conhece o perfil da credencial: quem chamar o \textit{chaincode} direto com uma credencial de Externo ou de Coletor não é barrado pelo cargo, e agora o perfil Externo também cadastra e encaminha vestígio (D-31, D-38) &
A API é a única porta de escrita da aplicação e o \textit{gateway} só escuta em \textit{loopback}. Declarar como limitação; evolução: credencial de permissão por cargo (subgrupo \texttt{did:legal} correspondente) \\ \hline
R-18 & A revogação de uma determinação de destinação ainda não executada segue a hierarquia decidida em 26/11/2026 (P-05, D-35): o Magistrado revoga qualquer determinação e o Delegado só a que ele mesmo determinou. \textbf{Mitigado no ledger no código do próximo \textit{deploy}} (D-40): a regra é aplicada pela API e, depois, também pelo \textit{chaincode}; na sequência 3 o ledger não a conhece, no mesmo limite do R-17 &
Cada revogação é assinada, vai ao ledger e exige vínculo vigente e justificativa. Declarar como limitação; evolução: levar a regra do cargo ao \textit{chaincode} junto com a credencial por cargo \\ \hline
R-19 & O \textit{chaincode} não tem \textit{rollback}: a sequência 3 já está implantada e só pode ser corrigida por nova sequência. O código novo (D-40 a D-42, D-44 e D-49) deve ir em um único \textit{deploy}, em ambiente novo e descartável (sequência 1), e não na rede da demonstração (D-2 de 27/11/2026) & Roteiro ao vivo antes da demonstração; mudanças de \textit{chaincode} previstas (guarda para contraprova, devolução à autoridade requisitante) agrupadas em um único novo \textit{deploy} \\ \hline
R-20 & O arquivo PDF do laudo não é saneado nem tem a assinatura digital (PAdES, ICP-Brasil) validada: a conferência é só do prefixo \texttt{\%PDF-} e do \textit{hash}; um PDF malicioso ou malformado é aceito e a leitura do arquivo no download usa a memória do servidor (até 25 MB) &
O arquivo é servido só como anexo, com tipo \texttt{application/pdf}, \texttt{nosniff} e política \texttt{sandbox}, e só depois de recalcular o \textit{hash}; declarar como limitação; evolução: validação de assinatura PAdES e entrega em fluxo contínuo \\ \hline
R-21 & Credenciais emitidas antes da D-40 não têm a \textit{claim} \texttt{cargo}: numa atualização do \textit{chaincode} sobre a rede existente, a credencial de Externo nega tudo que depende de cargo, e a do Delegado fica indistinguível da do Agente coletor; uma solicitação pendente do fluxo antigo (D-41) ficaria presa &
Fazer o \textit{deploy} em ambiente novo, onde os usuários são criados já com o cargo (sem reemissão); só atualizar a rede da demonstração depois da defesa, com reemissão das credenciais e a conferência de que não há solicitação pendente \\ \hline
R-22 & A paginação por deslocamento (OFFSET) cresce com o tamanho da lista: com 50 mil vestígios a última página das movimentações já leva cerca de 200~ms, e acima da meta da D-45 seria preciso paginação por cursor; a medição foi feita em memória, e o disco do servidor pode aumentar os tempos &
Repetir a medição no servidor depois da implantação; paginação por cursor como evolução \\ \hline
R-23 & Número de procedimento digitado errado fica permanente (o número é imutável e nada se apaga, RN03); a mesma investigação pode ser registrada com grafias diferentes fora do padrão CNJ; quem cria um número passa a ter acesso ao que outros cadastrarem nele depois &
Normalização e forma do CNJ, aviso de dígito verificador, sugestões dos números existentes, criação só no envio, trilha da criação e vínculo de criação revogável pelo administrador \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

% =====================================================================
\section{Referências}

\subsection*{Normativas}
\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item BRASIL. \textbf{Lei nº 13.964, de 24 de dezembro de 2019}. Arts. 158-A a 158-F do Código de Processo Penal.
  \item BRASIL. Ministério da Justiça e Segurança Pública. \textbf{Câmaras Técnicas de Cadeia de Custódia: discussão, diagnóstico e recomendações pós-Lei nº 13.964/2019}. Brasília: MJSP, 2023. Portaria SENASP/MJSP nº 282, de 21 de maio de 2021. Ver especialmente os relatórios finais da Câmara Técnica de Sistema Informatizado de Gestão de Vestígios e da Câmara Técnica de Estruturação das Centrais de Custódia.
  \item ISO/IEC 27037. Diretrizes para identificação, coleta, aquisição e preservação de evidência digital.
  \item FIPS 180-4. \textit{Secure Hash Standard} (SHA-256).
  \item W3C. \textit{Decentralized Identifiers (DIDs) Core} e \textit{Verifiable Credentials Data Model}.
\end{itemize}

\subsection*{Base direta}
\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item LOFFI, Leandro. \textbf{Arquitetura de gerenciamento da cadeia de custódia de evidências digitais utilizando Identidades Autossoberanas e Blockchain}. Tese (Doutorado em Ciência da Computação) --- Universidade Federal de Santa Catarina, Florianópolis, 2025.
  \item SILVA, Fabian Andrade. \textbf{Modelo computacional para cadeia de custódia digital: identificação e coleta com base em tecnologia blockchain}. Dissertação (Mestrado em Computação Aplicada) --- Universidade Tecnológica Federal do Paraná, Curitiba, 2024.
  \item NASCIMENTO, Paulo Vitor Braga do. \textbf{Aprimoramento da coleta, gestão e cadeia de custódia de dados telemáticos em investigações policiais: uma abordagem baseada em blockchain}. Dissertação (Mestrado em Ciência da Informação) --- Universidade Federal de Santa Catarina, Florianópolis, 2024.
  \item RANA, S. K. \textit{et al.} Decentralized Model to Protect Digital Evidence via Smart Contracts Using Layer 2 Polygon Blockchain. \textbf{IEEE Access}, v. 11, p. 83289--83300, 2023.
\end{itemize}

\subsection*{Apoio}
\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item BELOTTI, M. \textit{et al.} A Vademecum on Blockchain Technologies: When, Which, and How. \textbf{IEEE Communications Surveys \& Tutorials}, 2019. Critério de decisão sobre uso e tipo de rede.
  \item ĆOSIĆ, J.; BAČA, M. (Im)proving chain of custody and digital evidence integrity with time stamp. Referência em integridade e identificação unívoca de evidência.
  \item BRASIL. Tribunal de Contas da União. \textbf{Manual de boas práticas para gestão de pastas e arquivos digitais}. Serviço de Gestão do Conhecimento, 2019.
  \item REDE BLOCKCHAIN BRASIL. Acordo de cooperação técnica BNDES--TCU, 2022. Rede público-permissionada nacional para aplicações de interesse público.
  \item PETRONI, B. C. A. \textit{et al.} Smart contracts applied to a functional architecture for storage and maintenance of digital chain of custody using blockchain. \textbf{Forensic Science International: Digital Investigation}, v. 34, 2020. Ethereum e Solidity, método \textit{Design Science Research}, modelo AS-IS e TO-BE.
  \item SANTAMARÍA, P. \textit{et al.} Smart Contracts for Managing the Chain-of-Custody of Digital Evidence: A Practical Case of Study. \textbf{Smart Cities}, v. 6, p. 709--727, 2023. Quorum e provas de conhecimento zero; três arquiteturas e o princípio de separar registro e evidência.
  \item BONOMI, S.; CASINI, M.; CICCOTELLI, C. \textbf{B-CoC: A Blockchain-based Chain of Custody for Evidences Management in Digital Forensics}. arXiv:1807.10359, 2018.
  \item LONE, A. H.; MIR, R. N. Forensic-chain: Blockchain based digital forensics chain of custody with PoC in Hyperledger Composer. \textbf{Digital Investigation}, v. 28, 2019. Referência bibliográfica apenas; o Composer está arquivado desde 2019.
  \item LI, M. \textit{et al.} LEChain: A blockchain-based lawful evidence management scheme for digital forensics. \textbf{Future Generation Computer Systems}, v. 115, 2021.
\end{itemize}

\end{document}
