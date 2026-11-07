// Autoria: Lucas Barros Mota (2026)
// Certificados DESCARTÁVEIS para os testes de TLS: uma CA e um certificado de servidor para 127.0.0.1/localhost,
// gerados com `openssl` num diretório temporário (0700) e apagados ao final. Nunca tocam em backend/certs.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const openssl = (argumentos, cwd) => execFileSync('openssl', argumentos, { cwd, stdio: 'pipe' });

/** Uma CA local com certificado de servidor (SAN 127.0.0.1 e localhost). */
function gerarAutoridadeEServidor(diretorio, nome = 'teste') {
  const arquivo = (sufixo) => path.join(diretorio, `${nome}-${sufixo}`);
  openssl(['ecparam', '-genkey', '-name', 'prime256v1', '-noout', '-out', arquivo('ca.key')], diretorio);
  openssl(['req', '-x509', '-new', '-key', arquivo('ca.key'), '-sha256', '-days', '2', '-subj', `/CN=CA ${nome}`,
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign', '-out', arquivo('ca.pem')], diretorio);
  openssl(['ecparam', '-genkey', '-name', 'prime256v1', '-noout', '-out', arquivo('servidor.key')], diretorio);
  openssl(['req', '-new', '-key', arquivo('servidor.key'), '-subj', '/CN=localhost', '-out', arquivo('servidor.csr')], diretorio);
  fs.writeFileSync(arquivo('ext.cnf'), 'subjectAltName=IP:127.0.0.1,DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n');
  openssl(['x509', '-req', '-in', arquivo('servidor.csr'), '-CA', arquivo('ca.pem'), '-CAkey', arquivo('ca.key'), '-CAcreateserial',
    '-days', '2', '-sha256', '-extfile', arquivo('ext.cnf'), '-out', arquivo('servidor.pem')], diretorio);
  return { ca: arquivo('ca.pem'), certificado: arquivo('servidor.pem'), chave: arquivo('servidor.key') };
}

/** Cria o diretório temporário, gera `quantidade` pares CA+servidor e devolve também a limpeza. */
function criarCertificadosDeTeste(quantidade = 1) {
  const diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'cctcc-tls-'));
  fs.chmodSync(diretorio, 0o700);
  const pares = Array.from({ length: quantidade }, (_, indice) => gerarAutoridadeEServidor(diretorio, `par${indice}`));
  return { pares, limpar: () => fs.rmSync(diretorio, { recursive: true, force: true }) };
}

module.exports = { criarCertificadosDeTeste };
