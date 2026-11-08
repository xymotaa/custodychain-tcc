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
\fancyfoot[L]{\footnotesize Versão 3.0}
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
{\large Trabalho de Conclusão de Curso --- modalidade Produto de Software\par}

\vspace{2.5cm}

\begin{tabular}{@{}ll@{}}
\toprule
\textbf{Tipo de documento} & Documentação técnica de produto de software \\
\textbf{Versão} & 3.0 \\
\textbf{Modalidade de TCC} & Produto de Software \\
\textbf{Base regimental} & Portaria FACSI nº 004/2025, art. 11, §5º \\
\textbf{Critério de avaliação} & Art. 16, §2º --- documentação técnica (6,0) \\
                              & e apresentação funcional (4,0) \\
\textbf{Autor} & Lucas Barros Mota \\
\textbf{Instituição} & Unifesspa --- FACSI \\
\textbf{Situação do produto} & Em desenvolvimento \\
\textbf{Data de emissão} & 23/09/2026 \\
\bottomrule
\end{tabular}

\vfill
{\large 23 de setembro de 2026\par}
\end{titlepage}

% =====================================================================
\listoffigures
\newpage

\listofquadro
\newpage

\tableofcontents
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
\textbf{Os seis do \texttt{did:legal} mais \texttt{custodian}} &
\textbf{Sistema operacional, medição própria} \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\subsection{Aporte de cada um a este projeto}

\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item \textbf{Loffi}: a arquitetura de referência --- funções do \textit{chaincode}, contrato REST do \textit{gateway}, esquema de cifragem da \textit{wallet} e o método \texttt{did:legal}. É a especificação implementada neste trabalho, sem reuso de código (Seção~\ref{sec:componentes}).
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
D-01 & Padrão MVC com implementação de blockchain & Definido na reunião de 08/09 \\ \hline
D-02 & Reaproveitar a rede Fabric e a base de \textit{chaincode} de Loffi (2025), com autorização expressa, e estendê-las & Autorização concedida pelo autor em 23/09/2026, tendo como única condição a referência ao trabalho. A rede de teste configurada elimina o risco R-04; o \textit{chaincode} público, porém, não corresponde à arquitetura descrita na tese e serve como ponto de partida, não como solução. Ver Seção~\ref{sec:componentes} \\ \hline
D-03 & ASP.NET Core MVC, .NET 10 & Stack de domínio do desenvolvedor \\ \hline
D-04 & MySQL como banco relacional & Idem, e roda em contêiner sem atrito no Linux \\ \hline
D-05 & Ambiente totalmente local, isolado, sem nuvem & Dados de investigação; e o MVP não precisa de infraestrutura externa \\ \hline
D-06 & Automatizar a emissão de credencial de evidência & Etapa manual na tese original; é requisito RF49 \\ \hline
D-07 & Relatórios visuais, com exportação em PDF e XML & O usuário final não é técnico e o relatório precisa servir de peça processual \\ \hline
D-08 & Integração via REST: o MVC consome o \textit{gateway} por \texttt{HttpClient} sobre TLS & O \textit{gateway} é camada de abstração entre a aplicação e o \textit{chaincode}, de modo que a aplicação nunca fale com o ledger diretamente. O contrato REST é o mesmo descrito por Loffi (2025); a implementação é própria \\ \hline
D-09 & Modelo híbrido on-chain e off-chain & O chaincode gerencia DIDs e credenciais verificáveis, não um ledger genérico de vestígios. Ver Seção~\ref{sec:ledger} \\ \hline
D-10 & Chamadas ao ledger de forma assíncrona, com estado intermediário na interface & Latências medidas na tese: 2.364~ms para emissão, 2.381~ms para atualização, 1.070~ms para verificação. Bloquear a requisição HTTP nesses tempos inviabiliza a usabilidade \\ \hline
D-11 & Descartar o Hyperledger Composer como base de código & Projeto descontinuado e arquivado desde 2019. Permanece apenas como referência bibliográfica \\ \hline
D-12 & Implementar a extensão \texttt{did:legal:custodian} especificada no framework BaF-CoC & O \texttt{did:legal} define seis subgrupos e nenhum cobre o custodiante da central. A extensão é proposta na dissertação de Oscar (2027); a este trabalho cabe implementá-la e validá-la. Ver Seção~\ref{sec:perfis} \\ \hline
D-13 & Adotar o \textit{Lacre Digital} de Silva (2024) como conteúdo mínimo da credencial de custódia & Sete campos publicados e citáveis, incluindo os rótulos que resolvem fracionamento e unificação. Ver Seção~\ref{sec:fav} \\ \hline
D-14 & Separar criação de aprovação, com segregação de funções & Padrão de Rana \textit{et al.} (2023): quem cria um registro não o aprova. Aplica-se à remessa, ao recebimento e à destinação final \\ \hline
D-15 & Escrever as funções de identidade e credencial do \textit{chaincode}, estendendo a base autorizada & O repositório público implementa registro de ativo 5W2H, sem DIDs, credenciais verificáveis ou controle de acesso. As cinco operações que a \texttt{IServicoLedger} exige não existem lá e precisam ser escritas \\ \hline
D-16 & \textit{Revogada.} Substituída pela D-02 após a autorização de 23/09/2026 & A restrição de não consultar o repositório existia enquanto não havia licença. Com autorização expressa, o reuso é lícito e a atribuição é a condição \\ \hline
D-17 & Adotar serialização determinística com ordenação recursiva de chaves antes de toda gravação de estado & Padrão já empregado por Loffi (2025). Converge com defeito identificado nesta implementação, em que o tipo \texttt{json} do MySQL reordenava chaves e inviabilizava reproduzir o resumo criptográfico \\ \hline
D-18 & Modalidade de TCC: Produto de Software & Portaria FACSI nº 004/2025, art. 11, §5º. Exige documentação técnica, demonstração funcional e registro no INPI \\ \hline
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
P-01 & Destino dos binários grandes: IPFS privado ou sistema de arquivos local. A convenção de nomeação já está definida (Seção~\ref{sec:arquivamento}). & Sprint 3 \\ \hline
P-02 & Se a assinatura do laudo usa a chave Ed25519 da wallet ou fica como evolução (ICP-Brasil) & Sprint 4 \\ \hline
P-03 & Registro no INPI: autor (pessoa física) e titular (instituições). Requisito da modalidade, não item acessório & \textbf{Caminho crítico} \\ \hline
P-04 & Se o MVP sobe Fabric real ou usa \textit{mock} do gateway na fase inicial & Sprint 1 \\ \hline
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
    {\textbf{Navegador} \\[1pt] {\footnotesize Razor Views $\cdot$ CSS $\cdot$ JS}};
  \node[larga] (app) at (0,-2.1)
    {\textbf{Aplicação --- ASP.NET Core MVC (.NET 10)} \\[2pt]
     {\footnotesize Controllers $\rightarrow$ Services $\rightarrow$ Repositories} \\[2pt]
     {\footnotesize ServicoVestigio $\cdot$ ServicoLacre $\cdot$ ServicoCustodia
      $\cdot$ ServicoPericia $\cdot$ ServicoIntegridade $\cdot$ \textbf{ServicoLedger}}};
  \node[meia] (db) at (-3.9,-4.9)
    {\textbf{MySQL} \\[1pt] {\footnotesize Estado operacional \\ dezesseis entidades}};
  \node[meia] (gw) at (3.9,-4.9)
    {\textbf{Gateway e Wallet} \\[1pt] {\footnotesize Node.js $\cdot$ SQLite cifrado}};
  \node[meia] (fab) at (3.9,-7.1)
    {\textbf{Hyperledger Fabric} \\[1pt] {\footnotesize chaincode CustodyChain \\ DIDs e credenciais}};

  \draw[<->] (nav) -- node[rot, right]{HTTPS} (app);
  \draw[<->] ($(app.south)+(-3.9,0)$) -- node[rot, left]{EF Core} (db.north);
  \draw[<->] ($(app.south)+(3.9,0)$) -- node[rot, left]{HttpClient (REST/TLS)} (gw.north);
  \draw[<->] (gw) -- node[rot, right]{Fabric SDK} (fab);
\end{tikzpicture}
\caption{Arquitetura em camadas}
\label{fig:arquitetura}
\fonte{Elaborado pelo autor.}
\end{figure}

O \texttt{ServicoLedger} é o único ponto do código C\# que conhece o
\textit{gateway}; todo o restante da aplicação conversa com ele por
interface. Isso permite desenvolver as telas com uma implementação substituta
enquanto a rede Fabric não sobe, trocar a rede sem alterar nenhum
\textit{controller} e escrever testes unitários das regras de negócio sem
depender de contêineres.

\noindent
\begin{minipage}{\textwidth}
\begin{lstlisting}[language=Java]
public interface IServicoLedger
{
    Task<string> GerarDidAsync(TipoAtor tipo);
    Task AtivarDidAsync(string did, string didEmissor, string senhaEmissor);
    Task<DidDocument> ResolverDidAsync(string did);
    Task<string> EmitirCredencialPermissaoAsync(CredencialPermissaoDto dto);
    Task<string> EmitirCredencialCoCAsync(CredencialCoCDto dto);
    Task<ResultadoVerificacao> VerificarCredencialAsync(string credencialJson);
    Task<IReadOnlyList<EstadoRegistro>> HistoricoRegistroAsync(string assetId);
}
\end{lstlisting}
\end{minipage}

\subsection{Endpoints do gateway consumidos pela aplicação}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Endpoints do gateway consumidos pela aplicação}\label{qua:endpoints}
\begin{tabularx}{\textwidth}{|L{0.07\textwidth}|L{0.42\textwidth}|X|}
\hline
\textbf{Método} & \textbf{Rota} & \textbf{Uso no sistema} \\ \hline
POST & \texttt{/did/generate/:subject} & Cadastro de usuário pelo administrador \\ \hline
POST & \texttt{/did/activate} & Ativação do usuário, exige DID emissor e senha \\ \hline
GET & \texttt{/did/resolve/:did} & Exibir dados do ator em uma movimentação \\ \hline
POST & \texttt{/credential/permission/register} & Vincular usuário a um processo ou perícia \\ \hline
POST & \texttt{/credential/permission/update} & Revogar ou redirecionar designação \\ \hline
POST & \texttt{/credential/CoC/register} & Gatilho principal: cada etapa do vestígio \\ \hline
POST & \texttt{/credential/CoC/update} & Atualizar metadados forenses ou validade \\ \hline
POST & \texttt{/credential/verify} & Tela de verificação de integridade \\ \hline
GET & \texttt{/AllDIDs} & Auditoria: atores da rede \\ \hline
GET & \texttt{/AllCredentials/permission} & Auditoria: permissões ativas e revogadas \\ \hline
GET & \texttt{/AllCredentials/coc} & Auditoria: cadeia de custódia \\ \hline
GET & \texttt{/StateRegister/:id} & Linha do tempo do vestígio \\ \hline
GET & \texttt{/AllRegister} & Consulta geral \\ \hline
GET & \texttt{/id/:assetId} & Consulta de registro específico \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
O contrato REST acima é o mesmo publicado por Loffi (2025). Mantê-lo idêntico é
deliberado: preserva a comparabilidade entre esta implementação e a original, e
permite que o artefato seja substituído por aquele, ou vice-versa, sem alterar a
aplicação. A especificação de cada componente está na
Seção~\ref{sec:componentes}.


% =====================================================================
\section{Componentes a implementar}
\label{sec:componentes}

A aplicação em ASP.NET Core é apenas a camada superior. Abaixo dela existem três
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
Rede Fabric de teste & Loffi (2025) & Canal, organizações, material criptográfico e \textit{scripts} de subida, reaproveitados sem alteração \\ \hline
Estrutura do \textit{chaincode} & Loffi (2025) & Contrato em JavaScript, ponto de partida para a extensão \\ \hline
Registro de ativo 5W2H & Loffi (2025) & Modelo que corresponde ao conteúdo da credencial de custódia \\ \hline
Serialização determinística & Loffi (2025) & Ordenação recursiva de chaves antes de gravar estado (D-17) \\ \hline
Funções de identidade e credencial do \textit{chaincode} & Autoria própria & Não existem no repositório de origem \\ \hline
Extensão \texttt{did:legal:custodian} & Autoria própria & Especificada na dissertação de Oscar (2027) \\ \hline
\textit{Gateway} e \textit{wallet} & Autoria própria & O \textit{gateway} público expõe quatro rotas de ativo; a \textit{wallet} não existe \\ \hline
Aplicação web completa & Autoria própria & Dezesseis entidades, onze telas, regras de negócio, relatórios e integração com repositório distribuído \\ \hline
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
descentralizados e credenciais verificáveis; não armazena vestígios.

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Funções do chaincode e requisitos atendidos}\label{qua:chaincode}
\begin{tabularx}{\textwidth}{|L{0.38\textwidth}|X|L{0.115\textwidth}|}
\hline
\textbf{Função} & \textbf{Responsabilidade} & \textbf{Requisito} \\ \hline
\texttt{GenerateAndRegisterDID} & Gera par de chaves Ed25519, monta o documento DID e o grava no estado com situação inicial & RF03, RF47 \\ \hline
\texttt{ActivateDID} & Ativa um DID registrado, exigindo assinatura de emissor autorizado & RF03 \\ \hline
\texttt{ResolveDID} & Devolve o documento DID em JSON-LD & RF48 \\ \hline
\texttt{RegisterPermissionCredential} & Emite credencial de permissão vinculando titular, processo e prazo & RF49 \\ \hline
\texttt{UpdatePermissionCredential} & Revoga a credencial anterior do mesmo titular e processo, e emite a substituta & RF50, RN17 \\ \hline
\texttt{RegisterCredentialCoC} & Emite credencial de cadeia de custódia com o \textit{Lacre Digital} do evento & RF51 \\ \hline
\texttt{UpdateCredentialCoC} & Atualiza metadados forenses ou validade, preservando a versão anterior & RF51 \\ \hline
\texttt{VerifyCredential} & Confere assinatura, vigência e situação de revogação & RF52 \\ \hline
\texttt{GetAllDIDs} & Lista os identificadores registrados & RF58 \\ \hline
\texttt{GetAllCredentials} & Lista credenciais por tipo & RF25 \\ \hline
\texttt{GetStateHistory} & Devolve o histórico de estados de um ativo & RF15 \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
Três invariantes valem para todas as funções de escrita: nenhuma apaga estado;
toda emissão verifica antes a credencial de permissão do emissor (RN17); e
nenhum dado pessoal ou conteúdo de caso é gravado, apenas identificadores,
resumos criptográficos e credenciais (RN15).

\subsection{Gateway}

Serviço Node.js que expõe sobre TLS o contrato REST da
Seção~\ref{sec:arquitetura} e traduz cada rota em invocação ao
\textit{chaincode} pelo Fabric Gateway SDK. Concentra quatro responsabilidades:

\begin{alineas}
  \item validação prévia dos parâmetros, de modo que o \textit{chaincode} não
  seja onerado com verificações triviais;
  \item tradução entre o vocabulário REST da aplicação e a interface de
  transação do Fabric;
  \item terminação TLS, com certificado autoassinado em desenvolvimento;
  \item tratamento estruturado de erro, distinguindo falha de validação, falha
  de autorização e falha de rede --- distinção que o serviço de ancoragem
  consome para decidir entre falhar e retentar.
\end{alineas}

\subsection{Wallet}

Serviço Node.js sobre SQLite que custodia as credenciais do titular no
dispositivo dele. A chave privada nunca trafega (RNF18).

\begin{alineas}
  \item chave de cifragem derivada da senha pessoal por \texttt{scrypt};
  \item cifragem com Ed25519 e armazenamento em Base58;
  \item credencial de permissão cifrada com a senha pessoal do titular;
  \item credencial de cadeia de custódia cifrada com o identificador do
  processo, de modo que qualquer pessoa com acesso ao processo possa auditar a
  cadeia inteira;
  \item endpoints de armazenamento, recuperação e listagem, por tipo de
  credencial.
\end{alineas}

\nota{A cifragem da credencial de custódia pelo identificador do processo, e não
pela senha do titular, é decisão de projeto de Loffi (2025) e é o que viabiliza
a auditoria independente descrita na Seção~\ref{sec:telas}. Sem ela, só o
emissor conseguiria ler a própria credencial, e a paridade de armas se perderia.}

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
5 & \textit{Gateway} & As catorze rotas respondendo sobre TLS, com erro estruturado \\ \hline
6 & \texttt{IServicoLedger} real & A implementação substituta trocada pela real sem alterar \textit{controller} \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
As etapas 2 a 5 são pré-requisito da Sprint 3 e podem ser desenvolvidas em
paralelo às telas, já que a aplicação consome a implementação substituta da
interface até a etapa 6.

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
Vestígio: descrição, tipo, etapa, estado & MySQL & Muda com frequência; consulta e filtro dependem de SQL \\ \hline
Lacre: número, abertura, reselagem & MySQL, com hash na VC & O número é operacional; a prova de existência é on-chain \\ \hline
Movimentação e transferência de custódia & MySQL, com VC por transição & Gatilho principal de registro no ledger \\ \hline
Anexo digital: foto, \textit{dump}, laudo & Arquivo ou IPFS, com SHA-256 na VC & Binário nunca vai ao ledger (\textit{blockchain bloat}) \\ \hline
Laudo: conteúdo & MySQL & Texto longo e versionado \\ \hline
Laudo: hash e vínculo ao vestígio & Fabric & RN13: laudo amarrado ao hash dos vestígios \\ \hline
Trilha de auditoria de interface & MySQL, encadeada por hash & Volume alto demais para o ledger; mantém o mecanismo do DES v1.0 \\ \hline
Descarte e destinação final & MySQL, com VC final & Encerra a cadeia \\ \hline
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
Perito & Perito & Perito A e Perito B & \texttt{expert} \\ \hline
Órgão externo & Auditor & Juiz, delegado, advogado & \texttt{judge}, \texttt{prosecutor}, \texttt{lawyer} \\ \hline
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
Gerar e ativar DID & \sims & \naos & \naos & \naos & \naos \\ \hline
Emitir credencial de permissão & \sims & \sims & \naos & \naos & \naos \\ \hline
Cadastrar vestígio (FAV) & \naos & \sims & \sims & \naos & \naos \\ \hline
Receber ou recusar vestígio & \naos & \sims & \naos & \sims & \naos \\ \hline
Movimentar (remessa) & \naos & \sims & \sims & \naos & \naos \\ \hline
Romper lacre & \naos & \naos & \naos & \sims & \naos \\ \hline
Reselar & \naos & \naos & \naos & \sims & \naos \\ \hline
Emitir laudo & \naos & \naos & \naos & \sims & \naos \\ \hline
Arquivar & \naos & \sims & \naos & \naos & \naos \\ \hline
Autorizar destinação final & \sims & \naos & \naos & \naos & \sims \\ \hline
Consultar trilha e auditar & \sims & \naos & \naos & \naos & \sims \\ \hline
Alterar ou excluir registro & \nunca & \nunca & \nunca & \nunca & \nunca \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
Nenhum perfil apaga registro, inclusive o administrador. Isso decorre de RN03 e
RNF11 do DES v1.0 e é regra de negócio, não detalhe de implementação.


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
RF01 & Autenticar usuário por credencial DID e senha da wallet, sem senha centralizada & A & $\bullet$ & W3C DID Core \\ \hline
RF02 & Recuperação de senha & R & $\circ$ & --- \\ \hline
RF03 & Cadastrar interveniente: gerar DID e ativá-lo com assinatura do emissor & A & $\bullet$ & Art. 158-C \\ \hline
RF04 & Gerenciar perfis e permissões por emissão e revogação de credencial verificável & A & $\bullet$ & --- \\ \hline
RF47 & Gerar par de chaves Ed25519 e armazenar na wallet local cifrada & N & $\bullet$ & W3C VC \\ \hline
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
RF13 & Registrar transferências de custódia, emitindo credencial a cada transição & A & $\bullet$ & Art. 158-B, VI \\ \hline
RF14 & Registrar os DIDs de origem e destino de cada transferência & A & $\bullet$ & Art. 158-B \\ \hline
RF16 & Registrar recebimento ou recusa, com justificativa obrigatória na recusa e reversão ao estado anterior & A & $\bullet$ & Art. 158-B, VII \\ \hline
RF39 & Registrar entrada e saída de vestígios na central de custódia & M & $\bullet$ & Art. 158-E \\ \hline
RF40 & Controlar prazos de guarda na central, com alertas de vencimento & M & $\bullet$ & Art. 158-E \\ \hline
RF41 & Registrar descarte ou restituição do vestígio físico sem excluir o registro digital & M & $\bullet$ & Art. 158-B, X \\ \hline
RF42 & Classificar cada movimentação por fase e etapa legal & M & $\bullet$ & Art. 158-B, I a X \\ \hline
RF57 & Exigir que a aprovação de um registro seja feita por ator distinto de quem o criou & N & $\bullet$ & D-14 \\ \hline
\multicolumn{5}{|l|}{\textit{Processamento pericial}} \\ \hline
RF17 & Registrar solicitações de perícia & M & $\bullet$ & Art. 158-B, VIII \\ \hline
RF18 & Registrar resultados periciais & M & $\bullet$ & Art. 158-B, VIII \\ \hline
RF19 & Emitir laudos & M & $\bullet$ & Art. 158-C \\ \hline
RF30 & Assinar laudo com a chave Ed25519 da wallet do perito & A & $\bullet$ & Art. 158-C \\ \hline
RF54 & Registrar fracionamento de vestígio, gerando novos rótulos de evidência sob o mesmo rótulo de conjunto & N & $\bullet$ & MJSP, 2023 \\ \hline
RF55 & Registrar unificação de vestígios pertencentes ao mesmo conjunto & N & $\bullet$ & MJSP, 2023 \\ \hline
RF56 & Registrar consumo do vestígio e exaurimento da amostra & N & $\bullet$ & MJSP, 2023 \\ \hline
\multicolumn{5}{|l|}{\textit{Integridade e ledger}} \\ \hline
RF36 & Calcular e armazenar hash SHA-256 de todo vestígio digital na anexação & M & $\bullet$ & Integridade probatória \\ \hline
RF37 & Verificar integridade comparando o hash atual ao registrado no ledger & A & $\bullet$ & Integridade probatória \\ \hline
RF38 & Registrar carimbo de data e hora em UTC e o timestamp do bloco em cada evento & A & $\bullet$ & Art. 158-B \\ \hline
RF51 & Emitir credencial de cadeia de custódia a cada gatilho de etapa & N & $\bullet$ & Art. 158-B \\ \hline
RF52 & Verificar credencial de forma independente, a partir de arquivo submetido pelo usuário & N & $\bullet$ & Auditabilidade \\ \hline
RF53 & Exibir o estado de ancoragem do registro: pendente, ancorado ou falho & N & $\bullet$ & D-10 \\ \hline
RF58 & Consultar os nós do consórcio e a altura de bloco de cada um & N & $\bullet$ & Transparência \\ \hline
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
RF22 & Exportar relatórios em XML & A & $\bullet$ & --- \\ \hline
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
RF02 & Em identidade autossoberana não existe recuperação de senha: o titular da chave privada é o titular da identidade, e não há custodiante central capaz de restaurar acesso. A perda da chave inviabiliza a conta. O requisito é removido e a consequência é registrada como limitação conhecida no risco R-07. \\ \hline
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
RNF03 & Utilizar HTTPS em toda comunicação, inclusive entre aplicação e gateway & M & $\bullet$ \\ \hline
RNF04 & Armazenar senhas de forma criptografada & R & $\circ$ \\ \hline
RNF05 & Controlar acesso por credencial verificável em vez de tabela de perfis & A & $\bullet$ \\ \hline
RNF06 & Manter logs de auditoria & M & $\bullet$ \\ \hline
RNF07 & Realizar backup periódico, incluindo os volumes de dados e a wallet & A & $\bullet$ \\ \hline
RNF08 & Suportar múltiplos usuários simultaneamente & M & $\bullet$ \\ \hline
RNF09 & Responder em menos de três segundos nas operações locais; operações de ledger são assíncronas e não se submetem a esse limite & A & $\bullet$ \\ \hline
RNF10 & Seguir boas práticas de segurança da informação & M & $\bullet$ \\ \hline
RNF11 & Manter registros imutáveis, somente por acréscimo; correções por versionamento & M & $\bullet$ \\ \hline
RNF12 & Garantir integridade por hash SHA-256 ou superior & M & $\bullet$ \\ \hline
RNF13 & Usar fonte de tempo confiável e fuso padronizado em UTC & M & $\bullet$ \\ \hline
RNF14 & Manter trilha de auditoria local resistente a adulteração, por encadeamento de hash & M & $\bullet$ \\ \hline
RNF15 & Garantir não-repúdio em ações críticas por assinatura Ed25519 do ator & A & $\bullet$ \\ \hline
RNF16 & Permitir verificação da trilha por ferramenta externa, independente do sistema, a partir de qualquer nó do consórcio & A & $\bullet$ \\ \hline
RNF17 & Não gravar no ledger nenhum dado pessoal ou conteúdo de caso: apenas identificadores, hashes e credenciais & A & $\bullet$ \\ \hline
RNF18 & Custodiar a chave privada localmente, cifrada por derivação de chave, sem jamais trafegá-la & N & $\bullet$ \\ \hline
RNF19 & Prover ambiente de execução reproduzível por contêineres, com uma única instrução de subida & N & $\bullet$ \\ \hline
RNF20 & Operar com o ledger indisponível, enfileirando registros e sinalizando o estado pendente, sem perda de dado & N & $\bullet$ \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
\noindent
\textbf{RNF04} é removido porque o sistema deixa de armazenar senha de usuário. A
senha existente é local, protege a wallet no dispositivo do titular e nunca
chega ao servidor. A proteção equivalente passa a ser o RNF18.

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
RN10 & O lacre só pode ser aberto por perito portador de credencial de permissão válida e não revogada para aquele vestígio, com registro de abertura e reselagem & A \\ \hline
RN11 & O descarte refere-se ao vestígio físico; o registro digital é perpétuo e jamais excluído & M \\ \hline
RN12 & Toda transição entre etapas exige responsável, data e hora e, quando aplicável, conferência de integridade & M \\ \hline
RN13 & Todo laudo vincula-se ao hash dos vestígios que fundamentaram a análise & M \\ \hline
RN14 & Nenhum registro da trilha local é gravado sem encadeamento ao registro imediatamente anterior & M \\ \hline
RN15 & Nenhum dado pessoal ou conteúdo de caso é gravado no ledger & A \\ \hline
RN16 & Quem cria um registro não pode aprová-lo: criação e aprovação são atos de atores distintos & N \\ \hline
RN17 & Credencial de permissão expirada ou revogada bloqueia a ação, ainda que o ator esteja autenticado & N \\ \hline
RN18 & O fracionamento preserva o rótulo de conjunto de origem; a unificação exige que todos os itens compartilhem o mesmo rótulo de conjunto & N \\ \hline
RN19 & A recusa de um vestígio reverte o registro ao estado anterior e remove o solicitante, sem deixar o item em estado indefinido & N \\ \hline
RN20 & A destinação final exige autorização judicial anexada e ator portador de credencial de magistrado & N \\ \hline
RN21 & Divergência na conferência do lacre no recebimento leva o vestígio ao estado de custódia comprometida, que é registrado e não pode ser revertido silenciosamente & N \\ \hline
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
4. Coleta & Externa & RF06--RF10, RF36, RF51 & Credencial \#1 --- criação \\ \hline
5. Acondicionamento & Externa & RF12, RF34, RF35 & incluído na \#1 \\ \hline
6. Transporte & Externa & RF13, RF14, RF49, RF50 & Credencial \#2 --- transferência \\ \hline
7. Recebimento & Externa & RF16, RF37, RF57 & Credencial \#3 --- posse \\ \hline
8. Processamento & Interna & RF17--RF19, RF30, RF54--RF56 & Credenciais \#4 e \#5 --- rompimento e laudo \\ \hline
9. Armazenamento & Interna & RF39, RF40 & Credencial \#6 \\ \hline
10. Descarte & Interna & RF41, RN11, RN20 & Credencial \#7 --- encerramento \\ \hline
Transversal & --- & RF15, RF23--RF25, RF42, RF48, RF52, RF53, RF58 & consulta, sem escrita \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}


% =====================================================================
\section{Modelo de dados}
\label{sec:dados}

O modelo do DES v1.0 tinha treze entidades e um dicionário de dados marcado
como pendente. Esta seção o completa e o revisa sob a arquitetura de ledger.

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
OPERACAO\_AMOSTRA & Fracionamento, unificação, consumo e exaurimento & Nova \\ \hline
LAUDO & Laudo versionado, assinado e vinculado ao hash dos vestígios & Mantida \\ \hline
ARMAZENAMENTO & Guarda na central de custódia, com prazo e vencimento & Mantida \\ \hline
DESCARTE & Registro de descarte ou restituição do vestígio físico & Mantida \\ \hline
CREDENCIAL & Espelho local das credenciais verificáveis emitidas no ledger & Nova \\ \hline
REGISTRO\_LEDGER & Fila e comprovante de ancoragem de cada evento & Nova \\ \hline
LOG\_AUDITORIA & Trilha local encadeada por hash & Mantida \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
São dezesseis entidades: doze herdadas, quatro novas e uma removida. A entidade
PERMISSAO, com sua tabela associativa PERFIL\_PERMISSAO, deixa de existir: o
controle de acesso passa a ser exercido por credencial verificável emitida no
ledger, não por tabela local de permissões (RNF05).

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
\texttt{did} & VARCHAR(200) & UNIQUE, NOT NULL. Identificador no ledger \\ \hline
\texttt{perfil\_id} & TINYINT & FK $\rightarrow$ PERFIL, NOT NULL \\ \hline
\texttt{nome} & VARCHAR(120) & NOT NULL \\ \hline
\texttt{matricula} & VARCHAR(30) & \\ \hline
\texttt{orgao} & VARCHAR(80) & \\ \hline
\texttt{lotacao} & VARCHAR(80) & \\ \hline
\texttt{situacao} & ENUM & GERADO, ATIVO, REVOGADO \\ \hline
\texttt{did\_emissor} & VARCHAR(200) & DID de quem ativou o cadastro \\ \hline
\texttt{criado\_em} & DATETIME(6) & NOT NULL \\ \hline
\texttt{ativado\_em} & DATETIME(6) & NULL até a ativação \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\nota{Não existe coluna de senha. A senha que o usuário digita protege a wallet
no dispositivo dele e nunca chega ao servidor. É a consequência direta da
remoção do RNF04 e do RF02.}

\subsubsection*{Processo e vestígio}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Dicionário de dados: PROCESSO}\label{qua:dd-processo}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{numero} & VARCHAR(40) & UNIQUE, NOT NULL \\ \hline
\texttt{nome\_operacao} & VARCHAR(120) & \\ \hline
\texttt{orgao\_origem} & VARCHAR(80) & \\ \hline
\texttt{data\_abertura} & DATE & \\ \hline
\texttt{situacao} & ENUM & ATIVO, SUSPENSO, ENCERRADO \\ \hline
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
\texttt{local\_coleta} & VARCHAR(200) & \\ \hline
\texttt{data\_hora\_coleta} & DATETIME(6) & UTC \\ \hline
\texttt{metodo\_coleta} & TEXT & \\ \hline
\texttt{houve\_intercorrencia} & BOOLEAN & \\ \hline
\texttt{descricao\_intercorrencia} & TEXT & \\ \hline
\texttt{etapa\_atual} & TINYINT & 1 a 10, conforme art. 158-B \\ \hline
\texttt{fase\_atual} & ENUM & EXTERNA, INTERNA \\ \hline
\texttt{estado} & ENUM & Os nove estados da Figura~\ref{fig:estados} \\ \hline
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
\texttt{tipo} & ENUM & FOTOGRAFIA, DOCUMENTO, IMAGEM\_FORENSE, LAUDO, AUTORIZACAO, OUTRO \\ \hline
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
\captionof{quadro}{Dicionário de dados: OPERACAO\_AMOSTRA}\label{qua:dd-opamostra}
\begin{tabularx}{\textwidth}{|L{0.335\textwidth}|L{0.185\textwidth}|X|}
\hline
\texttt{id} & BIGINT & PK \\ \hline
\texttt{pericia\_id} & BIGINT & FK $\rightarrow$ PERICIA, NOT NULL \\ \hline
\texttt{tipo} & ENUM & FRACIONAMENTO, UNIFICACAO, CONSUMO, EXAURIMENTO \\ \hline
\texttt{vestigio\_origem\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NOT NULL \\ \hline
\texttt{vestigio\_resultante\_id} & BIGINT & FK $\rightarrow$ VESTIGIO, NULL no consumo e no exaurimento \\ \hline
\texttt{quantidade\_descrita} & VARCHAR(80) & \\ \hline
\texttt{justificativa} & TEXT & NOT NULL \\ \hline
\texttt{executado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{executado\_em} & DATETIME(6) & NOT NULL \\ \hline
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
\texttt{conteudo} & LONGTEXT & \\ \hline
\texttt{hash\_vestigios} & CHAR(64) & NOT NULL. Vínculo exigido pela RN13 \\ \hline
\texttt{hash\_laudo} & CHAR(64) & NOT NULL \\ \hline
\texttt{assinatura\_ed25519} & VARCHAR(128) & \\ \hline
\texttt{assinado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{assinado\_em} & DATETIME(6) & \\ \hline
\texttt{anexo\_pdf\_id} & BIGINT & FK $\rightarrow$ ANEXO, NULL \\ \hline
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
\texttt{tipo} & ENUM & DESCARTE, RESTITUICAO \\ \hline
\texttt{autorizacao\_anexo\_id} & BIGINT & FK $\rightarrow$ ANEXO, NOT NULL. Mandado judicial (RN20) \\ \hline
\texttt{did\_magistrado} & VARCHAR(200) & NOT NULL \\ \hline
\texttt{solicitado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE \\ \hline
\texttt{aprovado\_por\_id} & BIGINT & FK $\rightarrow$ INTERVENIENTE. Deve diferir do solicitante (RN16) \\ \hline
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
\texttt{entidade\_origem} & VARCHAR(30) & VESTIGIO, MOVIMENTACAO, LACRE, LAUDO, ARMAZENAMENTO, DESCARTE \\ \hline
\texttt{registro\_origem\_id} & BIGINT & NOT NULL \\ \hline
\texttt{vestigio\_id} & BIGINT & FK $\rightarrow$ VESTIGIO. Desnormalizado para a linha do tempo \\ \hline
\texttt{evento} & VARCHAR(40) & COLETA, REMESSA, RECEBIMENTO, ROMPIMENTO, LAUDO, GUARDA, ENCERRAMENTO \\ \hline
\texttt{payload\_json} & JSON & O \textit{Lacre Digital} submetido ao gateway \\ \hline
\texttt{estado} & ENUM & PENDENTE, ANCORADO, FALHA \\ \hline
\texttt{tentativas} & TINYINT & Padrão 0 \\ \hline
\texttt{tx\_hash} & VARCHAR(128) & NULL até a confirmação \\ \hline
\texttt{bloco} & BIGINT & NULL até a confirmação \\ \hline
\texttt{erro} & TEXT & Mensagem da última falha \\ \hline
\texttt{criado\_em} & DATETIME(6) & NOT NULL \\ \hline
\texttt{ancorado\_em} & DATETIME(6) & NULL \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
Dois índices são obrigatórios nesta tabela. Um índice composto sobre
\texttt{(estado, criado\_em)} sustenta a fila de reprocessamento assíncrono
(D-10). Uma restrição de unicidade sobre
\texttt{(entidade\_origem, registro\_origem\_id, evento)} garante idempotência: se
a aplicação cair entre gravar no banco e confirmar no ledger, a retentativa não
produz registro duplicado.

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
  \node[central] (ves) at (0,0)      {VESTIGIO};
  \node[ent]     (lac) at (5.0,0)    {LACRE};
  \node[ent]     (tip) at (-5.0,-2.4){TIPO\_VESTIGIO};
  \node[ent]     (per) at (0,-2.4)   {PERICIA};
  \node[ent]     (mov) at (5.0,-2.4) {MOVIMENTACAO};
  \node[ent]     (arm) at (-5.0,-4.9){ARMAZENAMENTO};
  \node[ent]     (lau) at (0,-4.9)   {LAUDO};
  \node[ent]     (des) at (5.0,-4.9) {DESCARTE};
  \node[ent]     (ope) at (0,-7.3)   {OPERACAO\_ \\ AMOSTRA};

  \draw (led) -- (cre);
  \draw (cre) -- (ves);
  \draw (pro) -- (ves);
  \draw (anx) -- (ves);
  \draw (itv) -- (ves);
  \draw (lac) -- (ves);
  \draw (tip) -- (ves);
  \draw (mov) -- (ves);
  \draw (per) -- (ves);
  \draw (lau) -- (per);
  \draw (arm.east) -- (-2.4,-4.9) -- (-2.4,-1.0) -- (ves.south west);
  \draw (des.west) -- (2.9,-4.9) -- (2.9,-1.0) -- (ves.south east);
  \draw (ope.east) -- (1.9,-7.3) -- (1.9,-2.4) -- (per.east);
  \draw (lac.north east) to[out=40,in=-40,looseness=5] (lac.south east);
\end{tikzpicture}
\caption{Diagrama entidade-relacionamento}
\label{fig:der}
\fonte{Elaborado pelo autor.}
\end{figure}

Todas as relações do diagrama são de um para muitos, exceto CREDENCIAL e
REGISTRO\_LEDGER, que são de um para um. O laço em LACRE representa a
auto-referência das reselagens. As entidades PERFIL e LOG\_AUDITORIA foram
omitidas do desenho: a primeira é tabela de domínio de INTERVENIENTE e a segunda
não mantém chave estrangeira para o domínio.

\subsection{Decisões de modelagem}

\begin{enumerate}[leftmargin=1.6em,itemsep=3pt]
  \item \textbf{Identificação por rótulos, não por hierarquia.} O fracionamento
  gera novos \texttt{rotulo\_evidencia} sob o mesmo \texttt{rotulo\_conjunto}, e a
  unificação exige conjunto comum (RN18). A linhagem específica de cada operação
  fica em OPERACAO\_AMOSTRA, que preserva origem e resultado sem obrigar o
  VESTIGIO a carregar auto-referência.

  \item \textbf{Chave estrangeira polimórfica em REGISTRO\_LEDGER.} O par
  \texttt{entidade\_origem} e \texttt{registro\_origem\_id} aponta para tabelas
  diferentes e, por isso, não pode ser declarado como FK no MySQL. É uma
  concessão consciente: a alternativa seria uma coluna anulável por entidade de
  origem, o que engessaria o modelo a cada novo tipo de evento. A integridade
  passa a ser responsabilidade da aplicação, e a restrição de unicidade sobre a
  tripla cobre o caso que realmente importa, que é a duplicidade.

  \item \textbf{Nenhuma exclusão em cascata.} Nenhum relacionamento usa
  \texttt{ON DELETE CASCADE}, porque nenhum registro é excluído (RN03, RN11). Na
  configuração do EF Core, todo relacionamento é declarado com
  \texttt{DeleteBehavior.Restrict}.

  \item \textbf{A proibição de exclusão é reforçada no banco.} O usuário de
  aplicação do MySQL recebe apenas \texttt{SELECT}, \texttt{INSERT} e
  \texttt{UPDATE}. Sem \texttt{DELETE} e sem \texttt{DROP}. Um erro de código
  deixa de ser capaz de violar a RN03.

  \item \textbf{Estado no VESTIGIO, eventos nas tabelas filhas.} O vestígio
  carrega o estado corrente para permitir consulta e filtro em SQL; o histórico
  que produziu esse estado vive em MOVIMENTACAO, LACRE, PERICIA e
  REGISTRO\_LEDGER. É desnormalização deliberada, em favor da consulta.

  \item \textbf{Segregação de funções no esquema.} As colunas
  \texttt{criado\_por\_id} e \texttt{aprovado\_por\_id} existem em MOVIMENTACAO e
  DESCARTE justamente para que a RN16 seja verificável sobre o dado, e não apenas
  no código.

  \item \textbf{Ancoragem é estado, não efeito colateral.} O campo
  \texttt{estado} de REGISTRO\_LEDGER é o que a interface lê para mostrar
  pendente, ancorado ou falho (RF53). Sem essa coluna, uma falha de rede no
  gateway seria indistinguível de um registro nunca tentado.
\end{enumerate}

\subsection{Notas de implementação}

\begin{itemize}[leftmargin=1.4em,itemsep=2pt]
  \item Provedor \texttt{Pomelo.EntityFrameworkCore.MySql}; o provedor oficial da Oracle está mais atrasado.
  \item Charset \texttt{utf8mb4} em todo o esquema, para aceitar acentuação e caracteres fora do plano básico.
  \item \texttt{DATETIME(6)} em vez de \texttt{TIMESTAMP}: a faixa de \texttt{TIMESTAMP} termina em 2038 e o registro digital é perpétuo (RN11).
  \item Colunas de hash como \texttt{CHAR(64)}, não \texttt{VARCHAR}: o comprimento de um SHA-256 em hexadecimal é fixo.
  \item As \texttt{ENUM} de valores fechados por lei --- fase e etapa --- ficam no esquema. As listas que mudam com a prática, como tipo de vestígio, ficam em tabela de domínio.
  \item As migrações são versionadas no repositório desde a primeira, e o \textit{seed} cria os perfis, os tipos de vestígio e os cinco usuários de teste.
\end{itemize}

\subsection{Rastreabilidade entre requisitos e entidades}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Rastreabilidade entre entidades e requisitos}\label{qua:rastr-entidades}
\begin{tabularx}{\textwidth}{|L{0.26\textwidth}|X|}
\hline
\textbf{Entidade} & \textbf{Requisitos atendidos} \\ \hline
INTERVENIENTE, PERFIL & RF01, RF03, RF04, RF47, RF48, RN07 \\ \hline
PROCESSO & RF05, RF27 \\ \hline
TIPO\_VESTIGIO & RF26, RF42 \\ \hline
VESTIGIO & RF06--RF10, RF31--RF33, RF42, RN01, RN12 \\ \hline
ANEXO & RF11, RF29, RF36, RF37, RN09 \\ \hline
LACRE & RF12, RF34, RF35, RN10, RN21 \\ \hline
MOVIMENTACAO & RF13, RF14, RF16, RF57, RN02, RN16, RN19 \\ \hline
PERICIA & RF17, RF18 \\ \hline
OPERACAO\_AMOSTRA & RF54--RF56, RN18 \\ \hline
LAUDO & RF19, RF30, RN05, RN13 \\ \hline
ARMAZENAMENTO & RF39, RF40 \\ \hline
DESCARTE & RF41, RN11, RN20 \\ \hline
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
telas.

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Telas do produto mínimo viável}\label{qua:telas}
\begin{tabularx}{\textwidth}{|L{0.07\textwidth}|L{0.26\textwidth}|X|}
\hline
\textbf{\#} & \textbf{Tela} & \textbf{Conteúdo} \\ \hline
\multicolumn{3}{|l|}{\textit{Bloco comum}} \\ \hline
T-01 & Login & Seleção de credencial DID e senha da wallet. Sem senha centralizada. \\ \hline
T-02 & Dashboard & Barra lateral retrátil, barra de navegação superior e área central. Conteúdo varia por perfil. \\ \hline
\multicolumn{3}{|l|}{\textit{Central de Custódia}} \\ \hline
T-03 & Cadastro de vestígio (FAV) & Formulário completo. Gera hash do invólucro e a primeira credencial de cadeia de custódia. \\ \hline
T-04 & Recebimento & Lista de itens em trânsito. Ratificar conformes e recusar não conformes com justificativa. \\ \hline
T-05 & Movimentações & Remessa para perícia ou arquivamento, com origem, destino e assinatura da transferência. \\ \hline
T-06 & Arquivo & Inventário do que está guardado. Busca por hash, processo ou responsável, com alerta de prazo de guarda. \\ \hline
T-07 & Destinação final & Descarte ou devolução, com autorização judicial anexada. Encerra a cadeia. \\ \hline
T-08 & Relatórios & Apresentação visual e exportação em PDF e XML. \\ \hline
\multicolumn{3}{|l|}{\textit{Perito}} \\ \hline
T-09 & Processamento & Passo a passo: recebimento, rompimento de lacre com justificativa, exame, laudo e novo lacre. \\ \hline
\multicolumn{3}{|l|}{\textit{Administração}} \\ \hline
T-10 & Gestão de perfis & Criar usuário, gerar e ativar DID, emitir credencial de permissão. \\ \hline
T-11 & Auditoria e verificador & Linha do tempo imutável por vestígio e verificador independente que confere o hash de um arquivo contra o ledger. \\ \hline
\end{tabularx}
\endgroup
\fonte{Elaborado pelo autor.}

\medskip
A busca da tela T-06 usa os filtros por categoria previstos nos mockups:
balístico, veículos, material genérico e anexo digital.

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
mesmo padrão já adotado em \texttt{LACRE.lacre\_anterior\_id}.}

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

  % recusa / divergencia de lacre
  \draw[->] (reb.south west) -- (cus.north east);
  \node[font=\scriptsize\itshape, align=right, anchor=east] at (8.25,-0.85)
       {divergência \\ de lacre};

  % custodia comprometida segue para guarda
  \draw[->] (cus.south) -- (6.6,-3.3) -- (3.3,-3.3) -- (arm.north);

  % arquivamento direto, contornando pela borda superior
  \draw[->] (reb.north) -- (9.9,1.0) -- node[rot, above]{\itshape arquivamento direto} (1.65,1.0)
            -- (1.65,-4.2) -- (arm.west);

  \draw[->] (arm) -- node[rot, right]{\itshape autorização judicial} (des);
\end{tikzpicture}
\caption{Máquina de estados do vestígio}
\label{fig:estados}
\fonte{Elaborado pelo autor.}
\end{figure}

Não existe transição que remova o vestígio do sistema. O estado
\textit{Descartado} encerra o ciclo do objeto físico, mas o registro digital é
perpétuo, conforme RN11.

% =====================================================================
\section{Escopo do MVP}
\label{sec:escopo}

O que está dentro do escopo é definido requisito a requisito pela coluna MVP da
Seção~\ref{sec:requisitos}: 56 dos 58 requisitos funcionais. Esta seção registra
apenas o que fica de fora, e por quê.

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
IPFS privado distribuído & Avaliar na pendência P-01; o sistema de arquivos local resolve o MVP \\ \hline
Cripto-exclusão (\textit{crypto-shredding}) & Aparece no mockup; é tema de artigo, não de MVP \\ \hline
Monitoramento ambiental de armazenamento & Recomendação do MJSP fora do alcance de um TCC individual \\ \hline
Rede de consórcio multi-institucional real & Executada como rede de teste local com nós simulados \\ \hline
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

# Node.js LTS (gateway e wallet)
sudo pacman -S nodejs npm

# .NET 10 SDK
sudo pacman -S dotnet-sdk          # conferir: dotnet --list-sdks

# Banco de dados
sudo pacman -S mariadb             # ou container MySQL 8 via docker
\end{lstlisting}

\subsection{Ordem de subida}

\begin{enumerate}[leftmargin=1.6em,itemsep=1pt]
  \item Rede de teste do Fabric em Docker: \textit{peers}, \textit{orderer} e canal
  \item \textit{Deploy} do chaincode CustodyChain
  \item \texttt{app\_wallet.js}, em porta local, sobre SQLite
  \item \texttt{app\_gateway.js}, em porta local, com TLS autoassinado
  \item MySQL e migrações do EF Core
  \item \texttt{dotnet run} para a aplicação MVC
\end{enumerate}

\subsection{Pontos de atrito conhecidos}

\begingroup
\singlespacing\footnotesize
\captionof{quadro}{Pontos de atrito do ambiente local}\label{qua:atrito}
\begin{tabularx}{\textwidth}{|L{0.26\textwidth}|X|}
\hline
\textbf{Ponto} & \textbf{Como tratar} \\ \hline
Certificado autoassinado & O \texttt{HttpClient} do .NET rejeita por padrão. Em desenvolvimento, usar \texttt{ServerCertificateCustomValidationCallback} e deixar explícito no código que vale apenas para ambiente de teste, ressalva feita pela própria tese. \\ \hline
MySQL no EF Core & Usar o provedor \texttt{Pomelo.EntityFrameworkCore.MySql}; o provedor oficial da Oracle está mais atrasado. \\ \hline
Fabric em Arch & Os \textit{fabric-samples} assumem Ubuntu ou Debian em alguns scripts. Em caso de falha, executar a rede de teste dentro de um contêiner Ubuntu. \\ \hline
Latência & Com aproximadamente 2,3~s por emissão de credencial, um teste de fluxo completo com sete credenciais leva cerca de 16~s. Fila assíncrona é requisito, não refinamento. \\ \hline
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


% =====================================================================
\section{Processo de desenvolvimento}
\label{sec:processo}

O art.~11, §5º da Portaria FACSI nº 004/2025 exige, além do software e da
documentação técnica, a apresentação do processo de desenvolvimento. Esta
seção o registra.

\subsection{Rastro de versões}

O desenvolvimento é versionado em repositório Git, com registro em duas
camadas. A primeira é o histórico de \textit{commits}, com mensagem descritiva
por incremento funcional. A segunda é um diretório \texttt{changelog/}, com um
arquivo por versão, contendo o que foi feito, por que foi feito daquela forma,
quais defeitos foram encontrados e quais pendências ficaram registradas.

Um arquivo à parte, \texttt{decisoes-aprovacoes.md}, consolida toda decisão
submetida a aprovação ao longo da implementação, com o resultado de cada uma.
Distingue decisões de forma --- como implementar algo já previsto --- de
decisões de escopo --- se algo fora do documento deveria existir.

\subsection{Política de aderência ao documento}

A partir da versão v0.8.1 foi estabelecido que toda implementação deve ter base
nesta documentação técnica, e que qualquer extensão fora dela exige aprovação
explícita \textbf{antes} de ser codificada. Duas extensões já implantadas foram
submetidas a essa aprovação retroativamente e mantidas.

A razão é a rastreabilidade: a documentação técnica é o que a banca avalia, e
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
reformatado, limitação retroativa documentada \\ \hline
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
Unitário & Regras de negócio isoladas: transição de etapa, validação de lacre, segregação de funções, restrições de rótulo & Implementação substituta do \textit{ledger}, sem contêineres \\ \hline
Integração & Caminho entre aplicação, \textit{gateway} e \textit{chaincode} & Rede Fabric instanciada \\ \hline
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
CT-01 & Cadastrar vestígio & Rótulos de evidência e de conjunto gerados e únicos & RF07, RN01 & Aprovado \\ \hline
CT-02 & Anexar arquivo digital & Resumo SHA-256 calculado no servidor e armazenado & RF36, RN09 & Aprovado \\ \hline
CT-03 & Alterar arquivo fora do sistema e reconferir & Divergência de integridade apontada & RF37 & Aprovado \\ \hline
CT-04 & Receber vestígio com lacre divergente & Recebimento recusado e estado alterado para custódia comprometida & RN21 & Aprovado \\ \hline
CT-05 & Recusar remessa & Registro revertido ao estado anterior, sem item em situação indefinida & RN19 & Aprovado \\ \hline
CT-06 & Romper lacre com perfil não autorizado & Operação negada & RN10 & Aprovado \\ \hline
CT-07 & Romper lacre sem reselar & Sistema exige novo lacre vinculado ao anterior & RF35, RN10 & Aprovado \\ \hline
CT-08 & Tentar excluir registro por qualquer perfil & Exclusão indisponível em toda a aplicação e negada pelo banco & RN03, RNF11 & Aprovado \\ \hline
CT-09 & Corrigir laudo emitido & Nova versão criada, anterior preservada & RN05 & Aprovado \\ \hline
CT-10 & Registrar destinação final & Vestígio encerrado, registro permanece consultável & RF41, RN11 & Aprovado \\ \hline
CT-11 & Aprovar ato que o próprio ator criou & Operação negada & RN16 & Aprovado \\ \hline
CT-12 & Agir com credencial expirada ou revogada & Ação bloqueada mesmo com sessão autenticada & RN17 & Aprovado \\ \hline
CT-13 & Fracionar e unificar amostra & Novos rótulos de evidência sob o mesmo rótulo de conjunto; unificação exige conjunto comum & RN18 & Aprovado \\ \hline
CT-14 & Consultar linha do tempo de um vestígio & Histórico completo e ordenado & RF15 & Aprovado \\ \hline
CT-15 & Verificar integridade sem autenticação & Conferência disponível a terceiro, sem acesso ao sistema & RF52, RNF16 & Parcial \\ \hline
CT-16 & Emitir credencial em rede efetivamente instanciada & Transação confirmada, identificador e bloco registrados & RF51 & Pendente \\ \hline
CT-17 & Interromper a aplicação entre gravação e confirmação & Retentativa não duplica registro & Idempotência & Pendente \\ \hline
CT-18 & Operar com a rede indisponível & Registros enfileirados, estado pendente exibido, ancoragem concluída ao restabelecer & RNF20 & Pendente \\ \hline
\end{tabularx}
\end{quadroabnt}

\nota{O CT-15 está parcial porque a verificação atual compara o resumo
criptográfico contra o registro local, e não contra a rede distribuída. A
limitação decorre da ausência do \textit{ledger} em operação e está descrita na
Seção~\ref{sec:componentes}. O caso só se completa quando a verificação passar a
consultar a rede.}

\subsection{Critérios de aceitação do produto}

\begin{alineas}
  \item cobertura das dez etapas do art.~158-B, incluídas armazenamento e destinação final;
  \item impossibilidade demonstrada de alteração ou exclusão de registro por qualquer perfil;
  \item detecção de adulteração em todos os casos submetidos;
  \item reconstituição da cadeia por terceiro, sem acesso ao sistema;
  \item ausência de perda de registro sob indisponibilidade da rede.
\end{alineas}

% =====================================================================
\section{Situação do desenvolvimento}
\label{sec:sprints}

\begin{quadroabnt}{qua:situacao}{Situação por incremento}
\begin{tabularx}{\textwidth}{|L{0.08\textwidth}|L{0.26\textwidth}|X|L{0.12\textwidth}|}
\hline
\textbf{Versão} & \textbf{Entrega} & \textbf{Conteúdo} & \textbf{Situação} \\ \hline
\endhead
v0.1 & Ambiente e esqueleto & Projeto, contêiner de banco, contexto de persistência, primeira migração & Concluído \\ \hline
v0.2 & Modelo de dados & Dezesseis entidades, migração completa & Concluído \\ \hline
v0.3 & Carga inicial & Perfis, tipos de vestígio e usuários de teste & Concluído \\ \hline
v0.4 & Layout e acesso & Barra lateral, navegação, T-01 e T-02 & Concluído \\ \hline
v0.5 & Cadastro & T-03, com geração de rótulos e resumo criptográfico & Concluído \\ \hline
v0.6--v0.8 & Movimentação & T-05, T-04 e T-06 & Concluído \\ \hline
v0.9--v0.11 & Perícia & T-09: rompimento, laudo e operações de amostra & Concluído \\ \hline
v0.12 & Encerramento & T-07, com anexo em repositório distribuído & Concluído \\ \hline
v0.13 & Relatórios & T-08, exportação em PDF e XML & Concluído \\ \hline
v0.14 & Perfis & T-10: cadastro, geração de identificador e emissão de credencial & Concluído \\ \hline
v0.15 & Auditoria & T-11: linha do tempo e verificação independente & Concluído, com limitação \\ \hline
--- & Rede e \textit{chaincode} & Rede Fabric, funções de identidade e credencial, \textit{gateway} e \textit{wallet} & Pendente \\ \hline
--- & Medição & Vazão, latência, crescimento do \textit{ledger} e tempo de trâmite & Pendente \\ \hline
\end{tabularx}
\end{quadroabnt}

As onze telas previstas estão implementadas, assim como as dezesseis entidades,
as regras de negócio e a integração com repositório distribuído de anexos. O
que permanece pendente concentra-se na camada de \textit{ledger}: enquanto a
rede não entra em operação, a aplicação opera sobre implementação substituta da
interface \texttt{IServicoLedger}, e as medições de desempenho não podem ser
realizadas.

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
R-10 & Registro no INPI fora do prazo. Na modalidade Produto de Software o registro é requisito, não item acessório: sem ele não se fecha o art.~11, §5º &
Corrigir autoria em registro concedido é mais oneroso que preencher na origem. Abrir o atendimento no núcleo de inovação antes do protocolo (pendência P-03) \\ \hline
R-04 & Rede Fabric não subir no ambiente local e travar o cronograma &
Mitigado em dois níveis: a implementação substituta do \textit{ledger} permitiu concluir as onze telas sem a rede, e a rede de teste reaproveitada (D-02) já tem configuração validada pelo autor de origem \\ \hline
R-05 & Escopo voltar a inchar até os 46 requisitos do DES v1.0 &
A Seção~\ref{sec:escopo} é a fronteira. Item novo entra como evolução, não no MVP \\ \hline
R-06 & Fracionamento e unificação descobertos tarde &
Modelar \texttt{vestigio\_origem\_id} já na Sprint 2 \\ \hline
R-07 & Perda da chave privada da wallet inviabiliza a conta &
Em SSI não existe recuperação de senha. Documentar como limitação conhecida: é um achado legítimo, não uma falha do trabalho \\ \hline
R-08 & Citar implementações de terceiros como reproduzíveis sem verificar &
A rede de teste Polygon Mumbai, usada por Rana \textit{et al.} (2023), foi descontinuada em 2024. Citar o modelo e os resultados, nunca a implementação como replicável \\ \hline
R-09 & Tensão entre LGPD e imutabilidade levantada na banca sem resposta preparada &
Seção~\ref{sec:lgpd} declara a mitigação adotada e o que fica fora do escopo. Melhor declarar a limitação do que ser confrontado com ela \\ \hline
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
