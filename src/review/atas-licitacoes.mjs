export function exemplosAtas(hoje, comVinculos = false) {
  const dia = n => new Date(Date.parse(hoje) + 86400000 * n).toISOString().slice(0, 10);
  const ano = hoje.slice(0, 4);
  const exemplo = (numero, campos) => ({
    id: 'exemplo-ata-' + numero, origem: 'Demonstração', exemplo: true, etapa: 'oportunidade',
    processo: numero + '/' + ano, portal: 'Portal de demonstração', condicao: 'incerta',
    url: 'https://example.org/atas/' + numero, historico: [{ data: dia(-3), evento: 'Registro fictício criado' }],
    itens: [], documentosIds: [], ...campos,
  });
  return [
    exemplo('062', {
      objeto: 'Placas de sinalização viária', orgao: 'Consórcio Serra Azul', municipio: 'Montes Claros',
      condicao: 'disputa', prazo: dia(3) + 'T09:00:00-03:00', conferido: true, dataProva: dia(-1),
      compatibilidade: 'Itens 2 e 4 · Placas refletivas', evidencia: 'Edital fictício, anexo I, itens 2 e 4.',
      proximaAcao: 'Conferir dimensões e custos de entrega',
    }),
    exemplo('087', {
      objeto: 'Adesivos e impressão em lona', orgao: 'Fundação Lago Claro', municipio: 'Janaúba',
      compatibilidade: 'Lote 3 · Impressão digital', evidencia: 'Aviso fictício de registro de preços.',
      proximaAcao: 'Verificar o prazo no portal',
    }),
    exemplo('015', {
      objeto: 'Totens para unidades de saúde', orgao: 'Instituto Vale das Flores', municipio: 'Salinas',
      condicao: 'formada', numero: '08/' + ano, inicio: dia(-90), fim: dia(84),
      compatibilidade: 'Item 5 · Totens em ACM', evidencia: 'Ata fictícia publicada. Ingresso não verificado.',
      proximaAcao: 'Confirmar se há possibilidade de ingresso',
    }),
    exemplo('048', {
      objeto: 'Placas de identificação e fachadas', orgao: 'Fundação Modelo', municipio: 'Montes Claros',
      numero: '12/' + ano, inicio: dia(-8), fim: dia(14), etapa: 'fornecimento', condicao: 'formada',
      entidade: 'Impresilk · simulação', cnpj: 'DEMO0000000162', cnpjProva: 'DEMO0000000162', papel: 'Fornecedora registrada',
      itensProva: '01, 02', conferido: true, dataProva: dia(-9), responsavel: 'Equipe comercial',
      // IDs das fichas fictícias de licitacoes-agenda.mjs e documentos.mjs.
      ...(comVinculos ? { licitacaoId: 'demo-trabalho-5', processo: 'DEMO-TRABALHO-5',
        titularId: '73405710-78db-461b-9d33-37a228fd62c0', documentosIds: ['cnd-licitacoes-demo', 'contrato-licitacoes-demo'] } : {}),
      evidencia: 'Publicação fictícia da ata. Fornecedora registrada para os itens 01 e 02.',
      obrigacao: 'Conferir saldo do item 02', proximaAcao: 'Avaliar prorrogação da vigência',
      itens: [
        { id: 'a1', codigo: '01', produto: 'Placa de identificação', unidade: 'un.', preco: 160, quantidade: 120, pedidos: 45, entregas: 40, conferencia: dia(-2) },
        { id: 'a2', codigo: '02', produto: 'Fachada em ACM', unidade: 'm²', preco: 630, quantidade: 48 },
      ],
      historico: [{ data: dia(-9), evento: 'Conferência manual da publicação fictícia' }, { data: dia(-2), evento: 'Conferência do item 01' }],
    }),
    exemplo('101', {
      objeto: 'Banners e faixas institucionais', orgao: 'Fundação Vila Nova', municipio: 'Pirapora',
      etapa: 'interesse', condicao: 'disputa', prazo: dia(6) + 'T16:00:00-03:00', conferido: true, dataProva: dia(-2),
      proximaAcao: 'Revisar custos e prazos', responsavel: 'Equipe de propostas',
    }),
    exemplo('042', {
      objeto: 'Painéis de exposição', orgao: 'Museu de Artes do Norte', municipio: 'Salinas',
      arquivo: 'oculta', motivo: 'Prazo de instalação incompatível', arquivadaEm: dia(-1),
      proximaAcao: 'Reavaliar a disponibilidade da equipe',
    }),
  ];
}
