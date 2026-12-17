import { indicadores } from './licitacoes-comando.mjs';
import { planilhasComando } from './licitacoes-xlsx-comando.mjs';
import { pdfComando } from './licitacoes-pdf-comando.mjs';

export const MAX_FICHAS = 5000;
export const LIMITE_PDF = 100;
const moeda = 2, unitario = 3, percentual = 4;
const numero = valor => Number.isFinite(valor) ? valor : null;
const texto = valor => typeof valor === 'string' || Number.isFinite(valor)
  ? String(valor).replace(/\b(?:https?:\/\/|www\.)\S+/gi,'[link omitido]').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim() : '';
const data = valor => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(valor||'') ? valor.slice(0,16).replace('T',' ') : '';
const proporcao = n => numero(n)===null?null:n/100;
const financeiro = ['solicitado','executado','faturado','recebido','aFaturar','aReceber','vencido','parado'];
const etiquetas = ['Solicitado','Executado','Faturado','Recebido','A faturar','A receber','Vencido','Dinheiro parado'];
const prazos = [
  ['propostaEm','Proposta'],['sessaoEm','Sessão'],['credenciamentoEm','Credenciamento'],
  ['esclarecimentoEm','Esclarecimento'],['impugnacaoEm','Impugnação'],['recursoEm','Recurso'],
  ['diligenciaEm','Diligência'],['convocacaoEm','Convocação'],['retificacaoEm','Retificação']
];

// A projeção restrita vem primeiro. JSON, anexos, protocolo, comentários e URLs nunca são copiados.
function projetar(linha, reuniao) {
  const c = linha.comando || {};
  const comum = {
    orgao:texto(linha.orgao), processo:texto(linha.processo), lote:texto(c.lote), item:texto(c.item),
    produto:texto(linha.produto), etapa:texto(linha.rotulo || linha.etapa), prioridade:texto(linha.prioridade),
    tipo:texto(linha.tipoPrazo), prazo:data(linha.prazo),
    pendencias:Array.isArray(linha.pendencias) ? linha.pendencias.length : null
  };
  if (reuniao) return comum;
  const duplicada = !!linha.duplicada;
  const anulada = c.situacaoResultado==='anulado';
  const comprovada = !anulada && !!linha.decidida && c.natureza!=='credenciamento';
  const resultado = comprovada && linha.ganha ? 'Ganha' : comprovada && linha.perdida ? 'Perdida' : '';
  const f = !anulada && linha.ganha ? linha.financeiro || {} : {};
  const p = c.preco || {};
  return {
    ...comum, duplicada, resultado, responsavel:texto(linha.item?.responsavel),
    evidencia:anulada?'Anulado':resultado?'Homologado com fonte':c.natureza==='credenciamento'?'Credenciamento':
      linha.ganha||linha.perdida?'A comprovar':'Sem desfecho comprovado',
    envio:linha.envioComprovado?'Com evidência':'Sem evidência',
    bloqueios:Array.isArray(linha.bloqueios)?linha.bloqueios.length:null,
    codigo:texto(c.codigoItem), prazos:prazos.map(([k])=>data(c[k])), envioEm:data(c.envioEm),
    resultadoEm:data(c.resultadoEm), criterio:texto(c.criterio), unidade:texto(p.unidade),
    quantidade:numero(c.quantidade), referencia:!anulada && linha.preparo?numero(linha.referencia):null, unitario:numero(p.referencia),
    piso:numero(linha.preco?.piso), alvo:numero(linha.preco?.alvo), margem:proporcao(linha.preco?.margem),
    nota:numero(linha.silk?.nota), ofertado:numero(c.precoOfertado), vencedor:numero(c.precoVencedor),
    valorGanho:resultado==='Ganha'?numero(linha.valorGanho):null, contratado:!anulada && linha.ganha?numero(linha.contratado):null,
    tipoContrato:texto(c.tipoContrato), fim:data(c.fim),
    ...Object.fromEntries(financeiro.map(k=>[k,numero(f[k])])),
    alertas:Array.isArray(f.pendencias) ? f.pendencias.length : null
  };
}

export function prepararRelatorioComando({linhas, agora, filtros, titulo, modoReuniao}) {
  if (!Array.isArray(linhas) || !linhas.length) throw new RangeError('Não há fichas neste recorte.');
  if (linhas.length>MAX_FICHAS) throw new RangeError('Selecione até 5.000 fichas com os filtros.');
  const reuniao = !!modoReuniao;
  const fichas = linhas.map(l=>projetar(l,reuniao));
  const unicas = fichas.filter((_,i)=>!linhas[i].duplicada);
  const comum = {
    reuniao, fichas, agora:data(agora),
    urgentes:unicas.filter(f=>f.prioridade==='Urgente').length,
    hoje:unicas.filter(f=>f.prioridade==='Hoje').length,
    pendentes:unicas.filter(f=>f.pendencias>0).length
  };
  if (reuniao) return comum;
  // Mesmas regras da tela. As somas nunca são refeitas sobre as ordens brutas.
  const k = indicadores(linhas);
  const montante = (m,base=k.ganhas) => {
    if (m.valor!=null && !Number.isSafeInteger(Math.round(m.valor*100))) throw new RangeError('Total fora do limite seguro. Reduza o recorte.');
    return {total:m.valor, cobertura:m.n+' de '+base};
  };
  return {
    ...comum, titulo:texto(titulo)||'Carteira de licitações', filtros:texto(filtros)||'Recorte atual',
    duplicadas:k.repetidas, decididas:k.decididas, ganhas:k.vitorias,
    taxa:proporcao(k.taxa),
    baseTaxa:k.vitorias+(k.vitorias===1?' vitória em ':' vitórias em ')+k.decididas+
      (k.decididas===1?' desfecho homologado com fonte':' desfechos homologados com fonte'),
    montantes:[
      ['Referência em preparo',montante(k.referencia,k.ativas)],
      ['Vitórias comprovadas',montante(k.homologado)],
      ['Contratado',montante(k.contratado)],
      ['Teto de atas',montante(k.ata)],
      ...financeiro.map((chave,i)=>[etiquetas[i],montante(k[chave])])
    ]
  };
}

const identidade = [['Órgão',34],['Processo',22],['Lote',12],['Item',12]];
const identificar = f => [f.orgao,f.processo,f.lote,f.item];
function construirAbas(r) {
  const resumo = [
    ['Impresilk',r.reuniao?'Reunião':'Uso interno',r.reuniao?'Apenas dados da reunião':r.titulo],
    ['Gerado em',r.agora,'Horário de Brasília'],
    ['Fichas',r.fichas.length,'Todas as fichas do recorte'],
    ['Urgentes',r.urgentes,'Fichas únicas com prioridade urgente'],
    ['Hoje',r.hoje,'Fichas únicas com prioridade para hoje'],
    ['Com pendências',r.pendentes,'Fichas únicas com pelo menos uma pendência']
  ];
  const abas = [
    {nome:'Resumo',colunas:[['Indicador',32],['Valor',28,d=>d[3]],['Cobertura e critérios',64]],registros:resumo},
    {nome:'Carteira',colunas:[...identidade,['Produto',38],['Etapa',22],['Prioridade',16],['Tipo de prazo',25],['Prazo (Brasília)',24],['Pendências',16]],
      registros:r.fichas.map(f=>[...identificar(f),f.produto,f.etapa,f.prioridade,f.tipo,f.prazo,f.pendencias])}
  ];
  if (r.reuniao) return abas;
  resumo.push(
    ['Filtros',null,r.filtros],['Duplicadas',r.duplicadas,'Visíveis na carteira. Excluídas das demais abas, somas e indicadores de prioridade.'],
    ['Taxa de vitória',r.taxa,r.ganhas+' vitórias em '+r.decididas+' desfechos homologados com fonte, por item ou lote.',percentual],
    ...r.montantes.map(([nome,{total,cobertura}])=>[nome,total,cobertura+' com valor conhecido.',moeda]),
    ['Leitura',null,'Campos vazios indicam dados ausentes. Zero é um valor informado. Cada total soma apenas os valores conhecidos.'],
    ['Escopo',null,'Referências, vitórias, contratos e etapas financeiras são medidas distintas. Nunca some as colunas entre si.'],
    ['Execução',null,'Valores apurados por ficha. Ordens compartilhadas e pendências exigem revisão. Consulte o painel antes de tomar decisões.']
  );
  abas[1].colunas.push(['Duplicada',16],['Responsável',26],['Bloqueios',15],['Nota SILK',15],['Referência em preparo',24,moeda],['Envio',20],['Resultado',28]);
  r.fichas.forEach((f,i)=>abas[1].registros[i].push(f.duplicada?'Sim':'Não',f.responsavel,f.bloqueios,f.nota,f.duplicada?null:f.referencia,f.envio,f.evidencia));
  const elegiveis = r.fichas.filter(f=>!f.duplicada);
  function incluir(nome, colunas, extrair) {
    abas.push({nome,colunas:[...identidade,...colunas],registros:elegiveis.map(f=>[...identificar(f),...extrair(f)])});
  }
  incluir('Prazos',[...prazos.map(([,nome])=>[nome+' (BRT)',23]),['Envio registrado (BRT)',24],['Envio',23]],
    f=>[...f.prazos,f.envioEm,f.envio]);
  incluir('Preços',[['Código',15],['Critério',17],['Unidade',13],['Quantidade',15],['Referência unitária',23,unitario],['Piso unitário',20,unitario],['Alvo unitário',20,unitario],['Margem simulada',18,percentual],['Oferta unitária',20,unitario]],
    f=>[f.codigo,f.criterio,f.unidade,f.quantidade,f.unitario,f.piso,f.alvo,f.margem,f.ofertado]);
  incluir('Resultados',[['Etapa',22],['Evidência',29],['Resultado',17],['Data',17],['Preço vencedor unitário',23,unitario],['Vitória comprovada',23,moeda],['Instrumento',19],['Vigência até',18],['Contratado',22,moeda]],
    f=>[f.etapa,f.evidencia,f.resultado,f.resultadoEm,f.vencedor,f.valorGanho,f.tipoContrato,f.fim,f.contratado]);
  incluir('Execução',[...etiquetas.map(nome=>[nome,21,moeda]),['Alertas',14]],f=>[...financeiro.map(k=>f[k]),f.alertas]);
  return abas;
}

export function gerarExcelComando(opcoes) {
  return planilhasComando(construirAbas(prepararRelatorioComando(opcoes)));
}

export function gerarPDFComando(opcoes) {
  return pdfComando(prepararRelatorioComando(opcoes),LIMITE_PDF);
}
