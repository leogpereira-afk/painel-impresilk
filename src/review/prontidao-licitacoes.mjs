import { hojeBrasilia } from '../lib/calc/documentos-licitacoes.js';

// Apenas no cenário de demonstração. Os vencimentos se deslocam com o dia
// da apresentação para exercitar prazos de 30, 15, 7 e 1 dia em qualquer data.
export function documentosProntidao(kit, hoje = hojeBrasilia()) {
  const data = dias => new Date(Date.parse(hoje + 'T12:00:00Z') + dias * 86400000).toISOString().slice(0, 10);
  const grupos = [
    ['olis', [
      ['cnd-federal', 'CND Federal', 90, 'cnd-licitacoes-demo'],
      ['cnd-estadual', 'CND Estadual', 30],
      ['cnd-municipal', 'CND Municipal', 15],
      ['crf-fgts', 'CRF do FGTS', -2, 'fgts-licitacoes-demo'],
      ['cndt', 'Certidão trabalhista', 60],
      ['cgu', 'Certidão correcional', 7],
      ['tcu', 'Consulta consolidada', 1],
      ['falencia', 'Certidão de falência', undefined],
    ]],
    ['sst', [
      ['pgr', 'Programa de gerenciamento de riscos', 125],
      ['pcmso', 'PCMSO', 65],
      ['nr-35', 'NR-35 · Trabalho em altura', 35],
      ['nr-10', 'NR-10 · Segurança em eletricidade', 44],
      ['nr-06', 'NR-06 · Equipamento de proteção individual', 69, '', 'Pendente de conferência da assinatura.'],
    ]],
    ['comercial', [
      ['atestado-unidade-a', 'Atestado de capacidade técnica · Unidade A', null],
      ['atestado-unidade-b', 'Atestado de capacidade técnica · Unidade B', null],
    ]],
    ['olis', [
      ['contrato-social', 'Contrato social', null, 'contrato-licitacoes-demo'],
      ['cartao-cnpj', 'Cartão CNPJ', null],
      ['inscricao-estadual', 'Inscrição estadual', null],
      ['inscricao-municipal', 'Inscrição municipal', null],
      ['alvara', 'Alvará de funcionamento', -8],
    ]],
  ];
  return grupos.flatMap(([responsavelKit, itens]) => itens.map(([tipo, nome, dias, id, observacao = '']) => {
    const temArquivo = dias !== undefined;
    return kit(id || 'demo-' + tipo, {
      nome, categoria: nome, responsavelKit, kitItemId: tipo.startsWith('atestado-') ? undefined : tipo,
      emissao: temArquivo ? data(-45) : '', validade: Number.isFinite(dias) ? data(dias) : '',
      semVencimento: dias === null, temArquivo, arquivoNome: temArquivo ? tipo + '.pdf' : '',
      observacao, orgaoEmissor: 'Emissor de demonstração',
    });
  }));
}
