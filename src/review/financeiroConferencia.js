// Exclusivo da revisão local. Identificadores e valores de teste.
export function exemploConferencia(hoje) {
  const comum = {
    data:hoje, empresa:'impresilk', banco:'Stone', adquirente:'Stone', bandeira:'Visa',
    modalidade:'Crédito à vista', parcela:'1/1', outrosCreditos:0, outrosDebitos:0,
    vinculoConfirmado:true, taxaContratada:2.5, contratoValido:true,
  };
  const cartoes = [
    {...comum,id:'demo-l1',lote:'L-101',os:'101',titulo:'R-101',nsu:'DEMO-001',autorizacao:'A-01',
      parcelaId:'demo-p1',eventoId:'teste-ofx-01',bruto:1000,baseMdr:1000,mdr:25,baseAntecipada:975,antecipacao:10,credito:962},
    {...comum,id:'demo-l2',lote:'L-102',os:'102',titulo:'R-102',nsu:'DEMO-002',autorizacao:'A-02',
      parcelaId:'demo-p2',eventoId:'teste-ofx-02',bruto:560,baseMdr:560,mdr:14,baseAntecipada:0,antecipacao:0,credito:546,
      bandeira:'Mastercard', empresa:'universo', banco:'Sicoob', adquirente:'Sicoob'},
  ];
  const regra = {
    origem:'Exemplo de conferência',empresa:'impresilk',empresaConfirmada:true,planoId:'plano-teste',versao:'Prévia 1',
    dataFato:hoje,aprovador:'Diretoria de teste',aprovacao:hoje,vigenciaInicio:hoje,centroConfirmado:true,
    ativa:true,lancavel:true,folha:true,vinculoConfirmado:true,aprovada:true,
  };
  const regras = [
    {...regra,id:'ex-energia',fatoId:'P-302',documentoId:'demo-fatura',categoria:'Imóveis',operacao:'Despesa',
      uc:'000123',situacao:'Cemig · UC 000123',contaId:'ref-energia',codigo:'2.4.3.5',conta:'Energia › Unidade de teste',
      centroId:'cc-01',centro:'Administração de teste',observacao:'UC 000123, unidade de teste. Conferir créditos e consumo.'},
    {...regra,id:'ex-insumo',fatoId:'P-301',documentoId:'demo-P-301',categoria:'Produção',operacao:'Compra',
      situacao:'Compra de MDF 6 mm · NF de teste',contaId:'ref-insumo',codigo:'2.9.4.3.2',
      conta:'Materiais e Insumos › Acabamento › MDF › 6 mm',centroId:'cc-02',centro:'Produção de teste',
      observacao:'Compra de MDF 6 mm para produção. Conferir item, quantidade e destino.'},
  ];
  return {cartoes,regras};
}
