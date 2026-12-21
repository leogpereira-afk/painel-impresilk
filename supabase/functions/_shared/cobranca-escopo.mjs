import { normal } from './comercial.mjs';
import { numerosDeOSComercial } from './vinculo-financeiro-os.mjs';

const lista = v => Array.isArray(v) ? v : [];
const texto = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const valido = v => /^[\w.-]{1,60}$/.test(v) && !Object.hasOwn(Object.prototype, v) && v !== 'prototype';
const documento = v => texto(v?.cnpj).replace(/\D/g, '');
const selecionar = (obj, campos) => Object.fromEntries(campos.filter(k => Object.hasOwn(obj,k)).map(k => [k,obj[k]]));
const agrupar = (itens, campo) => {
  const mapa = new Map();
  for (const item of lista(itens)) {
    const chave = texto(item?.[campo]);
    if (!mapa.has(chave)) mapa.set(chave, []);
    mapa.get(chave).push(item);
  }
  return mapa;
};
const camposOS = ['id','numero','vendedor','vendedorErpId','responsavelId','cliente','clienteId','cnpj','empresaNome',
  'empresaId','tipo','data','dataAprovacao','valor','valorConfirmado','valorBruto','desconto','sinalPago','interna','cancelada'];
function projetarOrdem(o) {
  const ordem = selecionar(o,camposOS);
  if (Array.isArray(o.itens)) ordem.itens = o.itens.map(i =>
    selecionar(i,['produtoId','produto','categoria','modelo','quantidade','valorUnit','valorTotal','emUniao']));
  return ordem;
}
const camposTitulo = ['id','cliente','cnpj','empresaNome','empresaId','nf','valor','valorTitulo','pago','emissao','vencimento','situacao'];
const camposParcela = ['id','os','pago','valor','em','vencimento','compartilhado','incerto'];
const naoVendedores = new Set(['','sem vendedor','sem vendedor identificado','varios vendedores','todos os vendedores']);

// O número liga as parcelas e o id liga as entregas e permutas. Primeiro
// verificar TODAS as ocorrências, inclusive as que pertenceriam a outro
// vendedor. Filtrar antes disso transformaria um número ambíguo em exclusivo.
function ordensProprias(ordens, vendedor, vendedorId, entregas) {
  const nome = normal(texto(vendedor));
  const id = texto(vendedorId);
  const proprias = new Map();
  if (naoVendedores.has(nome)) return proprias;
  const ids = agrupar(ordens, 'id');
  function pertence(o) {
    const chave = texto(o?.id);
    const entrega = entregas?.[chave];
    return valido(chave) && ids.get(chave)?.length === 1 &&
      normal(texto(o.vendedor)) === nome && [o.vendedorErpId,o.responsavelId]
        .every(v => v == null || v === '' || (id && texto(v) === id)) &&
      ['normal','parcial'].includes(normal(o.tipo)) && !o.cancelada && !/cancel/i.test(o.status || '') &&
      !/cancel/i.test(entrega?.statusOS || '');
  }
  for (const [n, grupo] of agrupar(ordens,'numero')) {
    if (!/^\d{1,12}$/.test(n) || !grupo.every(pertence)) continue;
    const docs = new Set(grupo.map(documento).filter(Boolean));
    const clientes = new Set(grupo.map(o => texto(o.clienteId)).filter(Boolean));
    // Uma parcela do mesmo vendedor não é uma segunda venda. Exigir o
    // vínculo de todas as partes antes de manter só a O.S. principal.
    const principais = grupo.filter(o=>normal(o.tipo)==='normal');
    if (principais.length && docs.size <= 1 && clientes.size <= 1) proprias.set(n,principais);
  }
  return proprias;
}

// Conservar só números reconhecidos pelo vínculo comercial. "OS 1234 5678"
// contém uma segunda referência que o extrator não rateia, nunca autorizar
// o título inteiro para o proprietário da primeira O.S.
function referencias(item) {
  const os = texto(item?.os);
  const numeros = numerosDeOSComercial(os);
  if (!numeros.length) return [];
  const referencias = new Set(numeros);
  for (const grupo of os.matchAll(/\bO\.?\s*S\.?\s*[:#=\-]?\s*(\d{1,12}(?:(?:\s*[,;|/+E.\-]\s*|\s+)\d{1,12})+)/gi)) {
    for (const numero of grupo[1].match(/\d+/g)) referencias.add(numero);
  }
  return [...referencias];
}

function projetar(cobranca, ordens, permitida) {
  if (!cobranca) return null;
  const entregas = cobranca.entregasPorId;
  const entregasPorId = entregas ? Object.create(null) : null;
  if (entregas) {
    for (const o of ordens) {
      const entrega = entregas[o.id];
      if (entrega && texto(entrega.numero) === texto(o.numero)) {
        entregasPorId[o.id] = selecionar(entrega,['numero','entregueEm','statusOS','statusFinanceiro','conferidaEm']);
      }
    }
  }
  const recuperacoes = Array.isArray(cobranca.recuperacoes) ? [] : null;
  for (const grupo of agrupar(cobranca.recuperacoes,'id').values()) {
    if (grupo.every(permitida)) {
      for (const r of grupo) recuperacoes.push(selecionar(r,['id','os','em','vencimento','valor']));
    }
  }
  return { ...selecionar(cobranca,['completaEm','atualizadaEm','recuperacoesDesde','recuperacoesAte',
    'recuperacoesEm','recuperacoesParciais']), entregasPorId, recuperacoes };
}

// Somente para a carteira individual, já resolvida no servidor. Nunca há
// um caminho "todos" por vendedor ausente, parâmetro ou apelido.
export function recortarCobrancas({ vendedor, vendedorId, ordens, recebiveis, resposta, pagos, recebidos } = {}) {
  const proprias = ordensProprias(ordens,vendedor,vendedorId,resposta?.cobranca?.entregasPorId);
  const minhasOrdens = [...proprias.values()].flat().map(projetarOrdem);
  const cobertas = new Set(lista(resposta?.consultadas).map(texto).filter(n => proprias.has(n)));
  const pendentes = new Set(lista(resposta?.semRateio).map(texto).filter(n => cobertas.has(n)));
  const bloqueados = new Set();
  const rejeitar = (id, numeros) => {
    bloqueados.add(id);
    for (const n of numeros) if (cobertas.has(n)) pendentes.add(n);
  };
  function daCarteira(numeros, t = {}) {
    if (!numeros.length || !numeros.every(n => proprias.has(n))) return false;
    const docs = new Set([documento(t),...numeros.flatMap(n => proprias.get(n).map(documento))].filter(Boolean));
    return docs.size <= 1;
  }
  const parcelas = agrupar(resposta?.abertos,'id');
  const titulos = agrupar(recebiveis,'id');
  const meusTitulos = [];
  const abertos = [];
  for (const [id,grupo] of titulos) {
    const t = grupo[0];
    const numeros = referencias(t);
    const partes = parcelas.get(id) || [];
    parcelas.delete(id);
    const chaves = new Set(partes.map(p => texto(p.os)));
    const concilia = !resposta || (chaves.size === numeros.length && partes.length === chaves.size &&
      numeros.every(n => chaves.has(n) && cobertas.has(n)) && !partes.some(p => p.incerto));
    if (!valido(id) || grupo.length !== 1 || !concilia || t.cancelada || t.incerto ||
        !['','aberto','em aberto','vencido','pendente'].includes(normal(t.situacao)) ||
        numeros.length !== numerosDeOSComercial(t.os).length || !daCarteira(numeros,t)) {
      rejeitar(id,[...grupo.flatMap(referencias),...chaves]);
      continue;
    }
    meusTitulos.push({ ...selecionar(t,camposTitulo), os:numeros.join(',') });
    for (const p of partes) abertos.push(selecionar(p,camposParcela));
  }
  for (const [id,partes] of parcelas) rejeitar(id,partes.map(p => texto(p.os)));

  // Nunca fracionar um pagamento coletivo de novo após o recorte. Validar
  // pelos títulos originais e só então selecionar as parcelas já rateadas.
  const baixas = new Map();
  for (const [id,t] of Object.entries(recebidos || {})) {
    if (titulos.has(id)) continue; // Estorno: vale a versão em aberto.
    const numeros = referencias(t);
    if (!valido(id) || t?.incerto || numeros.length !== numerosDeOSComercial(t?.os).length ||
        !daCarteira(numeros,t)) {
      rejeitar(id,numeros);
      continue;
    }
    baixas.set(id,{ ...selecionar(t,['em','pago']), os:numeros.join(',') });
  }
  const meusPagos = [];
  const compartilhadas = new Set();
  for (const [id,grupo] of agrupar(pagos ?? resposta?.pagos,'id')) {
    if (titulos.has(id)) continue;
    const numeros = grupo.map(p => texto(p.os));
    const origem = baixas.get(id);
    const refs = origem ? referencias(origem) : numeros;
    if (!valido(id) || bloqueados.has(id) || (recebidos && !origem) || !daCarteira(refs) ||
        grupo.some(p => p.incerto || (p.compartilhado && refs.length < 2) || !refs.includes(texto(p.os)))) {
      rejeitar(id,[...numeros,...refs]);
      baixas.delete(id);
      continue;
    }
    for (const p of grupo) {
      meusPagos.push(selecionar(p,camposParcela));
      if (p.compartilhado) compartilhadas.add(texto(p.os));
    }
  }
  for (const t of baixas.values()) {
    const numeros = referencias(t);
    if (numeros.length > 1) for (const n of numeros) compartilhadas.add(n);
  }
  const recorte = { ordens:minhasOrdens, recebiveis:meusTitulos, pagos:meusPagos, recebidos:Object.fromEntries(baixas) };
  if (!resposta) return { ...recorte, resposta:null };

  const pagosPorOS = {};
  for (const [n,parcela] of Object.entries(resposta.pagosPorOS || {})) {
    if (!proprias.has(n) || !cobertas.has(n) || pendentes.has(n)) continue;
    if (!Array.isArray(parcela) || !Number.isFinite(parcela[0]) ||
        parcela[2] || (parcela[1] && !compartilhadas.has(n))) {
      pendentes.add(n);
      continue;
    }
    pagosPorOS[n] = [parcela[0],parcela[1] ? 1 : 0,0];
  }
  const permutaDaOS = {};
  for (const o of minhasOrdens) {
    // A identificação da campanha pode nomear clientes de outra carteira.
    if (Object.hasOwn(resposta.permutaDaOS || {},o.id) && resposta.permutaDaOS[o.id]) permutaDaOS[o.id] = 'Permuta';
  }
  const cobranca = projetar(resposta.cobranca,minhasOrdens,r => {
    const id = texto(r?.id);
    const numeros = referencias(r);
    return valido(id) && !bloqueados.has(id) && !r.incerto && daCarteira(numeros) &&
      numeros.every(n => !pendentes.has(n) && cobertas.has(n));
  });
  return {...recorte, resposta:{
    ...selecionar(resposta,['desdeDados','atualizadoEm','pagosEm','ordensEm']),
    abertos, pagosPorOS, permutaDaOS, cobranca, incertos:0,
    ...(Array.isArray(resposta.pagos) ? {pagos:meusPagos} : {}),
    // Uma referência removida não pode virar saldo a faturar por ausência
    // de títulos nem ser somada ao relatório individual como dívida própria.
    consultadas:[...cobertas].filter(n => !pendentes.has(n)),
    semRateio:[...pendentes], temPagos:resposta.temPagos === true,
  }};
}
