// Unidades, contatos e operações de exemplo. Datas relativas à primeira abertura da prévia.
export function exemplosIndustrias(hoje) {
  const dia = n => new Date(Date.parse(hoje + 'T12:00:00Z') + 86400000 * n).toISOString().slice(0,10);
  const grupo = { nome: 'Indústria Modelo', empresaId: 'e1382290-bdc0-4b2d-8d9d-15aa12630104', segmento: 'Alimentos', uf: 'MG',
    responsavel: 'Equipe Norte', origem: 'Demonstração', atualizadoEm: hoje, portal: 'https://example.com/compras' };
  return [
    { ...grupo, id: 'modelo-matriz', cnpj: '00.EXE.MPL/0001-06', unidade: 'Matriz', cidade: 'Montes Claros',
      status: 'homologado', validade: dia(15), codigo: 'FOR-012', protocolo: 'EXEMPLO-17', contatoCadastro: 'Equipe de Compras',
      exigencias: 'Atualizar certidões no portal antes da renovação.', proximaAcao: 'Enviar certidões para renovação',
      prazoAcao: dia(3), setores: ['Compras','Manutenção','Marketing','Operações'],
      contatos: [
        { id: 'c1', nome: 'Ana Exemplo', area: 'Compras', cargo: 'Compradora', papel: 'Negociação', email: 'ana@example.com', canal: 'E-mail', ultimaConversa: dia(-5), retorno: dia(-1), responsavel: 'Equipe Norte' },
        { id: 'c2', nome: 'Beto Modelo', area: 'Compras', cargo: 'Coordenador', papel: 'Aprovação', ultimaConversa: dia(-12) },
        { id: 'c3', nome: 'Clara Exemplo', area: 'Manutenção', cargo: 'Supervisora', papel: 'Especificação', ultimaConversa: dia(-9), retorno: dia(4) },
      ],
      produtos: [
        { id: 'p1', nome: 'Placas', setor: 'Manutenção', categoria: 'Sinalização', estado: 'fornecido', quantidade: 15, os: 'EX-015', ultimaVenda: dia(-38) },
        { id: 'p2', nome: 'Adesivos', setor: 'Compras', categoria: 'Impressão', estado: 'fornecido', quantidade: 24, os: 'EX-024', ultimaVenda: dia(-22) },
        { id: 'p3', nome: 'Totens', setor: 'Marketing', categoria: 'Comunicação visual', estado: 'oportunidade' },
        { id: 'p4', nome: 'Sinalização', setor: 'Manutenção', categoria: 'Segurança', estado: 'negociacao' },
      ], historico: [{ em: dia(-90), acao: 'Homologação confirmada na demonstração' }] },
    { ...grupo, id: 'modelo-filial', cnpj: '00.EXE.MPL/0002-89', unidade: 'Filial', cidade: 'Pirapora', status: 'andamento',
      setores: ['Engenharia','Compras'], proximaAcao: 'Agendar visita técnica', prazoAcao: dia(6),
      contatos: [{ id: 'c4', nome: 'Davi Exemplo', area: 'Engenharia', cargo: 'Engenheiro', ultimaConversa: dia(-2) }],
      produtos: [{ id: 'p5', nome: 'Fachada em ACM', setor: 'Engenharia', categoria: 'Fachadas', estado: 'oportunidade' }] },
    { id: 'metal-unidade', nome: 'Metal Exemplo', segmento: 'Metalurgia', unidade: 'Unidade Sul', cidade: 'Bocaiuva',
      uf: 'MG', status: 'cadastrado', validade: dia(-3), responsavel: 'Equipe Sul', proximaAcao: 'Solicitar novo protocolo',
      setores: ['Segurança do Trabalho','Compras'], contatos: [], produtos: [], origem: 'Demonstração', atualizadoEm: hoje },
  ];
}
