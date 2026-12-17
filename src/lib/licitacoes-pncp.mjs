// Projeção pública usada pela coleta de MG e pela conferência avulsa.
// As únicas chaves transmitidas são órgão, ano, sequencial e, sob clique, item.
const ORIGEM = 'https://pncp.gov.br';
const ID = /^([0-9A-Z]{12}\d{2})-1-(\d{6})\/(\d{4})$/i;
const EDITAL = /^https:\/\/pncp\.gov\.br\/app\/editais\/([0-9A-Z]{12}\d{2})\/(\d{4})\/(\d{1,6})\/?$/i;
const STATUS = {1:'Divulgada', 2:'Revogada', 3:'Anulada', 4:'Suspensa'};
export const LIMITE_JSON_PNCP = 1024 * 1024;

export function identificarPNCP(entrada) {
  if (typeof entrada !== 'string' || entrada.length > 200) return null;
  const controle = ID.exec(entrada.trim()), caminho = EDITAL.exec(entrada.trim());
  if (!controle && !caminho) return null;
  const cnpj = (controle || caminho)[1].toUpperCase();
  const ano = Number(controle ? controle[3] : caminho[2]);
  const sequencial = Number(controle ? controle[2] : caminho[3]);
  if (ano < 2021 || ano > 9999 || !sequencial) return null;
  const numero = cnpj + '-1-' + String(sequencial).padStart(6, '0') + '/' + ano;
  const url = ORIGEM + '/app/editais/' + cnpj + '/' + ano + '/' + sequencial;
  const base = '/v1/orgaos/' + cnpj + '/compras/' + ano + '/' + sequencial;
  return {cnpj, ano, sequencial, numero, url, detalhe: ORIGEM + '/api/consulta' + base, api: ORIGEM + '/api/pncp' + base};
}

export function dataPNCP(valor) {
  if (typeof valor !== 'string') return '';
  const partes = /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.exec(valor);
  if (!partes) return '';
  const dia = new Date(partes[1] + 'T12:00:00Z');
  if (!Number.isFinite(+dia) || dia.toISOString().slice(0,10) !== partes[1]) return '';
  const iso = partes[1] + 'T' + partes[2] + ':' + partes[3] + (partes[4] || ':00') + (partes[5] || '-03:00');
  return Number.isFinite(Date.parse(iso)) ? iso : '';
}

const texto = (v,n=600) => typeof v === 'string' ? v.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,n) : '';
const positivo = v => Number.isSafeInteger(v) && v > 0;
const valor = v => Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER/100 ? v : null;

export function projetarCompraPNCP(dados, esperado) {
  const chave = identificarPNCP(dados?.numeroControlePNCP);
  const orgao = dados?.orgaoEntidade;
  if (!chave || (esperado && esperado.numero !== chave.numero) ||
    (orgao?.cnpj != null && String(orgao.cnpj).toUpperCase() !== chave.cnpj) ||
    (dados.anoCompra != null && dados.anoCompra !== chave.ano) ||
    (dados.sequencialCompra != null && dados.sequencialCompra !== chave.sequencial)) {
    throw new Error('O controle PNCP e a identificação da compra precisam coincidir.');
  }
  const situacao = Number.isInteger(dados.situacaoCompraId) ? dados.situacaoCompraId : 0;
  return {...chave, orgao:texto(orgao?.razaoSocial,180), objeto:texto(dados.objetoCompra),
    municipio:texto(dados.unidadeOrgao?.municipioNome,100), uf:texto(dados.unidadeOrgao?.ufSigla,2),
    modalidade:texto(dados.modalidadeNome,100), situacao, estado:STATUS[situacao] || 'Situação a confirmar',
    proposta:dataPNCP(dados.dataEncerramentoProposta), atualizacao:dataPNCP(dados.dataAtualizacao),
    publicado:dataPNCP(dados.dataPublicacaoPncp)};
}

export function lerCompraLocalPNCP(json) {
  if (typeof json !== 'string' || new TextEncoder().encode(json).length > LIMITE_JSON_PNCP) throw new Error('Use um detalhe PNCP em JSON de até 1 MB.');
  let dados;
  try { dados = JSON.parse(json); } catch { throw new Error('JSON inválido. Selecione o detalhe de uma única compra do PNCP.'); }
  const compra = projetarCompraPNCP(dados);
  if (!compra.orgao || !compra.objeto) throw new Error('Faltam órgão e objeto no arquivo de detalhe da compra.');
  return {...compra, local:true, itens:[], arquivos:[], avisos:['Arquivo local sem confirmação online. Itens e anexos não foram consultados.']};
}

export function projetarItemPNCP(item) {
  if (!positivo(item?.numeroItem)) throw new Error('Há item sem identificação. Confira a lista original.');
  const quantidade = valor(item.quantidade);
  const oculto = item.orcamentoSigiloso === true && (item.temResultado !== true || !item.valorUnitarioEstimado || !item.valorTotal);
  const unitario = oculto ? null : valor(item.valorUnitarioEstimado);
  const publicado = oculto ? null : valor(item.valorTotal);
  const calculado = quantidade && unitario != null ? valor(quantidade * unitario) : null;
  const diferenca = calculado != null && publicado != null ? Math.abs(publicado-calculado) : null;
  const conflito = diferenca != null && diferenca > 0.01 + 0.00005*quantidade + Number.EPSILON*Math.max(calculado,publicado,1);
  return {numero:item.numeroItem, descricao:texto(item.descricao,1500), unidade:texto(item.unidadeMedida,60),
    criterio:texto(item.criterioJulgamentoNome,100), situacao:texto(item.situacaoCompraItemNome,100),
    codigo:texto(String(item.codigoItemCatalogo ?? ''),80), quantidade, unitario, publicado, calculado,
    conflito, diferenca, oculto, temResultado:item.temResultado === true,
    referencia:conflito || !calculado || !publicado ? null : publicado};
}

function arquivoPNCP(a,compra) {
  if (a?.statusAtivo !== true || a.cnpj !== compra.cnpj || a.anoCompra !== compra.ano ||
    a.sequencialCompra !== compra.sequencial || !positivo(a.sequencialDocumento)) return null;
  const nome = texto(a.titulo,180) || texto(a.tipoDocumentoNome,120) || 'Documento';
  const tipo = texto(a.tipoDocumentoNome,100);
  return {nome, tipo, data:dataPNCP(a.dataPublicacaoPncp) || dataPNCP(a.dataPublicacao) || dataPNCP(a.dataInclusao),
    retificacao:/errata|retifica|alteraç|republica|adendo/i.test(nome+' '+tipo),
    url:compra.api + '/arquivos/' + a.sequencialDocumento};
}

// Sem crachá do painel, cookies ou redirecionamento. Limita inclusive respostas sem Content-Length.
async function baixar(url, {fetcher=fetch,signal} = {}) {
  const tempo = AbortSignal.timeout(12000);
  const resposta = await fetcher(url, {method:'GET', credentials:'omit', referrerPolicy:'no-referrer',
    cache:'no-store', redirect:'error', signal:signal ? AbortSignal.any([signal,tempo]) : tempo});
  if (!resposta.ok || resposta.redirected) throw new Error('O PNCP não confirmou a consulta (HTTP ' + resposta.status + ').');
  if (resposta.status === 204) return [];
  const grande = 'Resposta acima de 1 MB. Consulte a fonte oficial.';
  if (Number(resposta.headers.get('content-length')) > LIMITE_JSON_PNCP) throw new Error(grande);
  const leitor = resposta.body?.getReader();
  if (!leitor) throw new Error('O PNCP não retornou os dados.');
  const decoder = new TextDecoder();
  let bruto = '', tamanho = 0;
  try {
    for (;;) {
      const {value,done} = await leitor.read();
      if (done) break;
      tamanho += value.byteLength;
      if (tamanho > LIMITE_JSON_PNCP) { await leitor.cancel(); throw new Error(grande); }
      bruto += decoder.decode(value,{stream:true});
    }
    return JSON.parse(bruto + decoder.decode());
  } finally { leitor.releaseLock(); }
}

async function listarItens(compra,opcoes) {
  const mapa = new Map();
  const limite = 40;
  let aviso = '';
  for (let pagina=1; pagina<=limite; pagina++) {
    try {
      const dados = await baixar(compra.api + '/itens?pagina=' + pagina + '&tamanhoPagina=50',opcoes);
      if (!Array.isArray(dados)) throw new Error('Formato de itens inesperado.');
      if (!dados.length) return {itens:[...mapa.values()],aviso:''};
      const itens = dados.map(projetarItemPNCP);
      if (new Set(itens.map(i=>i.numero)).size !== itens.length || itens.some(i=>mapa.has(i.numero))) {
        aviso = 'Número de item repetido. A leitura foi interrompida antes dessa página.';
        break;
      }
      for (const item of itens) mapa.set(item.numero,item);
      aviso = 'Limite de 40 páginas. A lista pode estar incompleta.';
    } catch {
      aviso = 'Itens incompletos a partir da página ' + pagina + '. Consulte o edital.';
      break;
    }
  }
  return {itens:[...mapa.values()],aviso};
}

export async function consultarCompraPNCP(entrada, opcoes={}) {
  const chave = identificarPNCP(entrada);
  if (!chave) throw new Error('Use o link público de um edital ou o número de controle PNCP.');
  const compra = projetarCompraPNCP(await baixar(chave.detalhe,opcoes),chave);
  const [lista,arquivos] = await Promise.all([listarItens(compra,opcoes),
    baixar(chave.api+'/arquivos',opcoes).then(a=>Array.isArray(a) ? a : null).catch(()=>null)]);
  const validos = arquivos?.map(a=>arquivoPNCP(a,compra)).filter(Boolean) ?? [];
  const avisos = [];
  if (lista.aviso) avisos.push(lista.aviso);
  if (!arquivos || arquivos.some(a=>a?.statusAtivo && !arquivoPNCP(a,compra))) avisos.push('Relação de anexos incompleta. Verifique os arquivos no PNCP.');
  return {...compra,itens:lista.itens,arquivos:validos,avisos};
}

export async function consultarResultadosPNCP(entrada,numero,opcoes={}) {
  const chave = identificarPNCP(entrada);
  if (!chave || !positivo(numero)) throw new Error('Identificação do item inválida.');
  const dados = await baixar(chave.api+'/itens/'+numero+'/resultados',opcoes);
  if (!Array.isArray(dados)) throw new Error('O PNCP não confirmou os resultados.');
  const ids = new Set();
  return dados.map(r=>{
    if (r?.numeroItem !== numero || !positivo(r.sequencialResultado) || ids.has(r.sequencialResultado)) {
      throw new Error('Identificação divergente nos resultados.');
    }
    ids.add(r.sequencialResultado);
    return {id:r.sequencialResultado,situacao:texto(r.situacaoCompraItemResultadoNome,80) || 'Situação a conferir',
      data:/^\d{4}-\d\d-\d\d$/.test(r.dataResultado) ? r.dataResultado : dataPNCP(r.dataResultado),
      quantidade:valor(r.quantidadeHomologada), unitario:valor(r.valorUnitarioHomologado), total:valor(r.valorTotalHomologado)};
  });
}
