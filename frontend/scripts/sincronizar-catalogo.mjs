// Autoria: Lucas Barros Mota (2026)
// Gera frontend/src/lib/domain/catalogo-de-atributos.js a partir de backend/contracts/catalogo-de-atributos.json (a fonte
// única do catálogo de atributos por tipo de vestígio). Rode `npm run catalogo:sincronizar` depois de editar o JSON;
// um teste (backend/api/test/paridade-atributos.test.js) falha se o arquivo gerado divergir da fonte.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fonte = fileURLToPath(new URL('../../backend/contracts/catalogo-de-atributos.json', import.meta.url));
const destino = fileURLToPath(new URL('../src/lib/domain/catalogo-de-atributos.js', import.meta.url));

const catalogo = JSON.parse(readFileSync(fonte, 'utf8'));
const conteudo = `// Autoria: Lucas Barros Mota (2026)
// GERADO por frontend/scripts/sincronizar-catalogo.mjs a partir de backend/contracts/catalogo-de-atributos.json.
// Não edite aqui: altere o JSON e rode \`npm run catalogo:sincronizar\`.
export const CATALOGO_DE_ATRIBUTOS = ${JSON.stringify(catalogo, null, 2)};
`;
writeFileSync(destino, conteudo);
console.log(`Catálogo sincronizado: ${catalogo.tipos.length} tipos.`);
