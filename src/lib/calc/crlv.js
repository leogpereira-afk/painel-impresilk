import { dataValida } from './documentos.js';
import { hojeBrasilia } from './documentos-licitacoes.js';
import { validarCRLV, conferirCRLV, placa } from '../../../supabase/functions/_shared/financeiro-crlv.mjs';
export { conferirCRLV, ehControleCRLV, arquivoCRLVNoDrive, arquivoMultasNoDrive } from '../../../supabase/functions/_shared/financeiro-crlv.mjs';

export function situacaoCRLV(ficha, itens, hoje = hojeBrasilia()) {
  return validarCRLV(ficha, itens, hoje, dataValida);
}

// Patrimônio só guarda o resultado por ficha, sem documentos, observações,
// titulares, links privados ou valores. Rejeitar divergências entre leituras.
export function indicadoresCRLV(fichas, { itens, bens }, hoje = hojeBrasilia()) {
  if (!Array.isArray(itens) || !Array.isArray(bens)) throw new Error('Lista de documentos incompleta.');
  const porId = new Map();
  for (const ficha of fichas) {
    if (ficha.tipo !== 'veiculo') continue;
    const origem = bens.filter(b => b.id === ficha.id && b.tipo === 'veiculo');
    porId.set(ficha.id, origem.length === 1 && placa(origem[0].especificacao?.placa) === placa(ficha.especificacao?.placa)
      ? situacaoCRLV(origem[0], itens, hoje) : conferirCRLV('Confira a ficha e a placa.'));
  }
  return porId;
}
