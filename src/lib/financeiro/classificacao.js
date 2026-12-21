import { normalizarBusca, temTexto as preenchido } from '../calc/inventario.js';
import { dataValida as dia } from '../calc/documentos.js';

const temTexto = v => typeof v === 'string' ? preenchido(v) : Number.isSafeInteger(v) && v > 0;

// Referências sem endereços, beneficiários ou identificadores privados.
// Dados de operações identificáveis só devem vir da consulta autorizada.
export const REVISAO_REFERENCIA = '18/12/2026';
const referencias = [
  ['Cartões','Despesa','MDR e antecipação da maquininha','2.10.5','Juros cartão','CC da operação','Titular da venda e do contrato','O.S., NSU, adquirente, parcela, bruto, MDR, antecipação e líquido','Stone Sicoob taxa cartão venda débito crédito liquidação estorno'],
  ['Cartões','Despesa','Antecipação de outra natureza','2.10.4','Juros antecipação','CC da operação','Titular do contrato','Contrato, natureza, demonstrativo e operação de origem','adiantamento juros'],
  ['Cartões','Despesa','Fatura de cartão de crédito','2.10.7','Fatura de cartão de crédito','CC verificado por gasto','Titular da fatura','Fatura, período e comprovantes por item. Conferir despesas já registradas','fatura cartão'],
  ['Terceiros','Compra','Plotagem terceirizada','2.8.9.3','Gráfica rápida','1.09 Instalação se comprovado, ou setor atendido','Contratante','O.S., fornecedor, serviço, local e nota','gráfica plotter impressão terceirizada'],
  ['Terceiros','Compra','Instalação externa ou montagem em campo','','Validar a natureza contratada e a regra de terceirização','1.09 Instalação se comprovado','Contratante','Obra, O.S., equipe, nota e aceite','instalação serviço terceirizado'],
  ['Terceiros','Compra','Guindaste na instalação','2.8.9.2','Munk / guindaste','CC da obra','Contratante','Obra, O.S., equipamento e nota','munck equipamento alugado'],
  ['Doações','Despesa','Doação recorrente','2.12.13','Doações','CC aprovado para doações','Doadora','Beneficiário, autorização, mês e recibo','convênio contribuição doações'],
  ['Imóveis','Despesa','Cemig · energia','2.4.3','Grupo por unidade consumidora','CC da unidade','Titular da UC','UC, endereço, mês, consumo, créditos e valor cobrado','energia elétrica conta luz geração'],
  ['Imóveis','Despesa','Copasa · água','2.4.1','Grupo por imóvel','CC do imóvel','Titular da matrícula','Matrícula, endereço, leitura e competência','água esgoto'],
  ['Produção','Compra','Compra de MDF 6 mm','2.9.4.3.2','Materiais e Insumos › Acabamento › MDF › 6 mm','Produção ou setor consumidor','Compradora na NF','NF de entrada, item, espessura, quantidade e destino','insumos matéria-prima produção'],
  ['Produção','Venda','Venda de MDF 6 mm','1.1.1.7.2','Produtos › MDF › 6 mm','CC da receita','Emitente da venda','O.S., item e NF de saída','receita material produto'],
  ['Logística','Compra','Frete de terceiro','2.8.9.4','Frete','CC da entrega ou compra','Tomadora','CT-e, origem, destino e O.S.','transporte frete terceiro'],
  ['Frota','Despesa','Abastecimento de veículo','2.6.2','Grupo por veículo','CC do veículo ou serviço','Responsável pelo gasto','Placa conferida, km, nota e finalidade','combustível gasolina diesel etanol'],
  ['Frota','Despesa','Manutenção de veículo','2.6.4','Grupo por veículo','CC do veículo ou serviço','Responsável pelo gasto','Placa conferida, km, nota e finalidade','oficina carro peças revisão'],
  ['Pessoal','Despesa','Folha e encargos','','2.1.4 Salário · 2.1.12.1 FGTS regular · 2.1.13 INSS','Lotação ou rateio aprovado','Empregadora','Competência, rubrica, ID do evento e comprovante restrito','salários pagamento funcionário'],
  ['Impostos','Despesa','DAS mensal','','2.3.1.2 Impresilk · 2.3.1.3 Universo','CC fiscal','CNPJ da guia','Competência, tipo de guia, valor e vencimento. Verificar se é parcelamento','tributos imposto simples nacional'],
  ['Bancos','Despesa','Tarifas bancárias','','2.10.1 Boletos · 2.10.2 Serviços · 2.10.3 Manutenção de contas','CC do serviço','Titular da conta','Banco, documento, descrição e referência do extrato','tarifa banco conta boleto'],
  ['Tecnologia','Despesa','Software ou telecom','','2.4.6.1 Muby · 2.4.4.4 Claro','Setor beneficiado','Contratante','Contrato, serviço, período e rateio','internet telefone sistema licença ERP Mubisys'],
  ['Consumo','Compra','Uso e consumo','','2.2.1.1 Limpeza · 2.2.2 Material de escritório','Setor requisitante','Compradora','NF, item, quantidade e uso','suprimentos de escritório higiene'],
].map(([categoria, operacao, situacao, codigo, conta, centro, empresaPadrao, observacao, termos], i) => ({
  id: 'ref-'+i, categoria, operacao, situacao, codigo, conta, centro, empresaPadrao, observacao, termos,
  referencia:true, origem:'Exportação Mubisys', versao: REVISAO_REFERENCIA,
}));

const normal = valor => normalizarBusca(valor).replace(/(\d)mm\b/g, '$1 mm')
  .replace(/\bo\.?\s*s\.?\b/g, 'os').replace(/[^a-z0-9.]+/g, ' ').trim();

export function perguntaBusca(busca) {
  const q = normal(busca);
  if (/\bcemig\b|\benergia\b/.test(q) && !/\d{3,}/.test(q)) return 'Qual é a unidade consumidora (UC) da fatura? Confira o endereço e a titularidade.';
  if (/\bcopasa\b/.test(q) && !/\d{3,}/.test(q)) return 'Qual é a matrícula do imóvel? Confira o endereço de abastecimento.';
  if (/\bmdf\b/.test(q) && !/\b(compra|venda)\b/.test(q)) return 'É compra de insumo ou venda de produto? Confirme também a espessura e a nota.';
  if (/antecip/.test(q)) return 'A antecipação veio da maquininha ou de outra operação? Exija o demonstrativo antes de escolher a conta.';
  if (/\b(stone|sicoob)\b/.test(q)) return 'É venda, taxa, liquidação ou estorno? Confira o demonstrativo e a O.S. antes de lançar.';
  if (/instalacao/.test(q)) return 'É receita de serviço próprio, instalação terceirizada ou aluguel de equipamento? Confira o contrato.';
  return '';
}

const especifica = v => temTexto(v) && !/^(outros?|geral|divers[ao]s?|generic[ao]s?|a (confirmar|conferir)|sem (dados|classificacao))$/.test(normal(v));

// Uma validação vale exclusivamente para o fato documentado, nunca para o texto buscado.
export function impedimento(r, hoje) {
  if (r.referencia) return 'Referência de consulta. Falta comprovar o lançamento, o centro e a conta vigentes.';
  if (r.conflito || r.desatualizada || r.ambigua) return 'Há conflito ou informação desatualizada na origem.';
  if (!['impresilk','universo'].includes(r.empresa) || r.empresaConfirmada !== true || !especifica(r.operacao) ||
      !temTexto(r.fatoId) || !temTexto(r.documentoId) || r.vinculoConfirmado !== true) return 'Comprove a empresa, a operação e o documento de origem.';
  if (!temTexto(r.planoId) || !temTexto(r.versao) || !temTexto(r.contaId) || typeof r.codigo !== 'string' || !/^\d+(\.\d+)+$/.test(r.codigo) ||
      !especifica(r.conta) || r.ativa !== true || r.folha !== true || r.lancavel !== true) return 'Confirme a última subconta ativa e lançável do plano do Mubisys.';
  if (!temTexto(r.centroId) || !especifica(r.centro) || r.centroConfirmado !== true) return 'Confirme o centro de custos aplicável.';
  if (!dia(hoje) || !dia(r.dataFato) || r.dataFato > hoje || !dia(r.vigenciaInicio) || r.vigenciaInicio > r.dataFato ||
      (r.vigenciaFim != null && (!dia(r.vigenciaFim) || r.vigenciaFim < r.dataFato))) return 'A vigência do plano precisa cobrir a data da operação.';
  if (!temTexto(r.origem) || !temTexto(r.aprovador) || !dia(r.aprovacao) || r.aprovacao > hoje || r.aprovada !== true)
    return 'Confirme a origem da regra e a revisão da Diretoria.';
  if (r.codigo === '2.10.5' && (!temTexto(r.os) || !temTexto(r.demonstrativoId) || r.maquininha !== true)) return 'Confira o demonstrativo da maquininha e a O.S. da venda.';
  if (['2.4.3','2.4.1','2.6.2','2.6.4'].includes(r.codigo)) return 'Selecione a subconta do imóvel ou do veículo.';
  if ((r.codigo.startsWith('2.4.3.') && !temTexto(r.uc)) || (r.codigo.startsWith('2.4.1.') && !temTexto(r.matricula))) return 'Confirme a unidade ou matrícula da fatura.';
  return '';
}

export function buscarRegras(busca, regras=[], {empresa='todas', hoje}={}) {
  const duvida = perguntaBusca(busca);
  const palavras = normal(busca).split(' ').filter(p => p && !['de','do','da','e','ou','para'].includes(p));
  const lista = Array.isArray(regras) ? regras.filter(r => r?.id && (empresa === 'todas' || empresa === r.empresa)) : [];
  const fatos = new Map();
  for (const r of lista) {
    if (r.fatoId) {
      const chave = [r.empresa,r.fatoId].join('/');
      const contas = fatos.get(chave) ?? new Set();
      contas.add(JSON.stringify([r.contaId,r.codigo,r.planoId,r.centroId,r.documentoId]));
      fatos.set(chave,contas);
    }
  }
  return [...lista, ...referencias].filter(r => {
    const texto = normal([r.situacao,r.categoria,r.termos,r.codigo,r.conta,r.centro,r.observacao,r.operacao,
      r.empresa,r.fornecedor,r.uc,r.matricula,r.titulo,r.os,r.documentoId,r.historico,r.fatoId].join(' '));
    return palavras.every(p => {
      if (/^\d{3,}$/.test(p)) return texto.split(/\D+/).includes(p);
      if (/^\d+(\.\d+)+$/.test(p)) return texto.split(' ').some(k => k===p || k.startsWith(p+'.'));
      return texto.includes(p);
    });
  }).map(r => {
    const duplicada = fatos.get([r.empresa,r.fatoId].join('/'))?.size > 1;
    const falta = duplicada ? 'Há mais de uma classificação para o mesmo fato. Confira os vínculos.' : duvida || impedimento(r,hoje);
    return {...r, validada: !falta, motivo: falta || 'Empresa, conta, centro e documento confirmados exclusivamente para este lançamento.'};
  });
}
