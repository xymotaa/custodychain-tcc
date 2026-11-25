// Autoria: Lucas Barros Mota (2026)
// Vínculo do usuário (Externo ou Delegado) ao procedimento: os tipos de documento que o justificam (os mesmos da API; um teste
// compara) e os rótulos da situação. O documento é descrito por nome, tamanho e sha256; o arquivo fica no servidor.
export const TIPOS_DE_DOCUMENTO_DO_VINCULO = Object.freeze(['PORTARIA', 'OFICIO', 'PROCURACAO', 'DECISAO', 'OUTRO']);

export const ROTULO_DO_DOCUMENTO_DO_VINCULO = Object.freeze({
  PORTARIA: 'Portaria',
  OFICIO: 'Ofício',
  PROCURACAO: 'Procuração',
  DECISAO: 'Decisão',
  OUTRO: 'Outro',
});

export const ROTULO_DA_SITUACAO_DO_VINCULO = Object.freeze({ VIGENTE: 'Vigente', VENCIDO: 'Vencido' });
