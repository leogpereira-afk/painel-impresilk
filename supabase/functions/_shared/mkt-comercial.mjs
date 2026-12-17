// Mesmo contrato no servidor e na prévia. O navegador só escolhe referências.
// Datas de aprovação, valores e estados das propostas vêm da projeção do ERP.
import { dinheiro, dataISO, dia } from './comercial.mjs';
import { ErroMarketing, hojeSP, somarDias, segundaDaSemana } from './marketing.mjs';

const origens = new Set(['rastreada', 'declarada', 'confirmada', 'conflitante', 'desconhecida']);
const entradas = new Set(['mensagem', 'ligacao_atendida', 'formulario', 'presencial']);
const requisitos = ['produto', 'cidade', 'escopo', 'dimensoes', 'prazo', 'contato', 'responsavel', 'proximoPasso'];
const identificado = o => ['rastreada', 'declarada', 'confirmada'].includes(o.origem)
  && !!o.evidencia?.trim() && !!o.canal && o.canal !== 'desconhecida';
const conversa = o => entradas.has(o.tipoEntrada) && !!o.contato && !!o.canalEntrada && o.canalEntrada !== 'desconhecida';
const aceito = o => conversa(o) && dataISO(o.aceiteEm) && o.aceiteEm >= o.entrada && requisitos.every(k => o[k]?.trim());
const idSeguro = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,139}$/.test(id)
  && !['constructor','prototype','__proto__'].includes(id);
export const idErpMarketing = id => idSeguro(id) && !/^(?:os|orc)-(?:\d+|undefined|null)$/i.test(id);
const exigir = (ok, mensagem) => { if (!ok) throw new ErroMarketing(mensagem); };
const lista = v => Array.isArray(v) ? v : [];
const centavos = v => {
  const n = dinheiro(v);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};
const somar = xs => {
  const total = xs.reduce((s,n) => s+n, 0);
  exigir(Number.isSafeInteger(total), 'Valor fora do limite da conferência.');
  return total;
};
const dividir = (n, d) => n == null || !d ? null : Math.round(n * 100 / d) / 100;
const vendaValida = (x, hoje) => !x.cancelada && (!x.tipo || String(x.tipo).toLowerCase() === 'normal')
  && dataISO(x.data) && x.data <= hoje && centavos(x.valor) !== null && x.valorConfirmado !== false;
const propostaValida = o => o && ['ganho', 'aberto', 'perdido'].includes(o.situacao)
  && o.valorConfirmado !== false && centavos(o.valor) !== null;
const idNegociacao = x => x?.negociacaoId ? [x.empresa || '', x.negociacaoId].join(':') : '';
const indice = xs => {
  const mapa = new Map();
  for (const x of lista(xs)) {
    if (!idErpMarketing(x?.id)) continue;
    // Uma duplicata contraditória não pode ser resolvida pela ordem de chegada.
    const anterior = mapa.get(x.id);
    mapa.set(x.id, anterior !== undefined && JSON.stringify(anterior) !== JSON.stringify(x) ? null : x);
  }
  return mapa;
};

function normalizar(o, hoje) {
  exigir(o && typeof o === 'object' && !Array.isArray(o), 'Oportunidade inválida.');
  const p = { versaoRegra: 1 };
  for (const [campo,max] of Object.entries({
    projeto:160, produto:120, cidade:100, escopo:500, dimensoes:160, prazo:100, contato:100,
    responsavel:100, proximoPasso:240, evidencia:240, envioPor:100, motivoPerda:240,
  })) {
    const v = o[campo] ?? '';
    exigir(typeof v === 'string' && v.length <= max, 'Confira o campo ' + campo + ' (até ' + max + ' caracteres).');
    p[campo] = v.trim();
  }
  exigir(p.projeto, 'Dê um nome ao projeto.');
  exigir(!/@|https?:|\b(?:\d[ .()-]*){10,}\b/i.test(p.contato), 'Use a referência interna do contato, sem telefone, documento ou e-mail.');
  for (const campo of ['id','canal','canalEntrada','pecaId','campanhaId','campanhaAdsId','respostaId','acaoId']) {
    const v = o[campo] ?? '';
    exigir((campo !== 'id' && v === '') || idSeguro(v), 'Referência inválida em ' + campo + '.');
    p[campo] = v;
  }
  for (const campo of ['assistencias','orcamentoIds','ordemIds']) {
    const ids = o[campo] ?? [];
    exigir(Array.isArray(ids) && ids.length <= 100 && ids.every(campo === 'assistencias' ? idSeguro : idErpMarketing),
      'Confira os vínculos. Use identificadores reais da origem.');
    p[campo] = [...new Set(ids)];
  }
  p.canal ||= 'desconhecida';
  p.assistencias = p.assistencias.filter(x => x !== p.canal && x !== 'desconhecida');
  p.origem = o.origem || 'desconhecida';
  exigir(origens.has(p.origem), 'Confira a classificação da origem.');
  exigir(['conflitante','desconhecida'].includes(p.origem) || identificado(p),
    'Indique um canal principal e a evidência da origem.');
  p.tipoEntrada = o.tipoEntrada || 'interesse';
  exigir(p.tipoEntrada === 'interesse' || entradas.has(p.tipoEntrada), 'Tipo de entrada inválido.');
  for (const campo of ['entrada','aceiteEm','envioConfirmadoEm']) {
    const data = o[campo] ?? '';
    exigir((data === '' && campo !== 'entrada') || (dataISO(data) && data <= hoje && (!p.entrada || data >= p.entrada)),
      'Confira as datas de entrada, aceite e envio. Use dias já ocorridos, em ordem.');
    p[campo] = data;
  }
  exigir(p.tipoEntrada === 'interesse' || conversa(p), 'Registre o canal de entrada e a referência do contato recebido.');
  exigir(!p.aceiteEm || aceito(p), 'Para aceitar, registre uma conversa recebida, produto, cidade, escopo, quantidade, medida ou vistoria, prazo, contato, responsável e próximo passo.');
  exigir(!p.envioConfirmadoEm || (p.aceiteEm && p.envioConfirmadoEm >= p.aceiteEm && p.envioPor && p.orcamentoIds.length),
    'Confirme o primeiro envio após o aceite, com o orçamento do ERP e quem confirmou.');
  if (!p.envioConfirmadoEm) p.envioPor = '';
  return p;
}

// Um projeto pode gerar várias ordens. Atribuir a mesma ordem a dois projetos
// somaria duas vezes a receita. Os outros canais ficam nas assistências.
export function validarOportunidades(novas, anteriores = [], base = {}) {
  exigir(Array.isArray(novas) && novas.length <= 5000, 'Lista de oportunidades inválida ou muito grande.');
  const hoje = base.hoje || hojeSP();
  const orcs = indice(base.orcamentos), ordens = indice(base.ordens);
  const antes = new Map(lista(anteriores).map(p => [p.id,p]));
  const reservas = new Set();
  const reservar = (tipo, id) => {
    if (!id) return;
    const chave = tipo + ':' + id;
    exigir(!reservas.has(chave), tipo + ' já vinculado a outra oportunidade. Confira os registros.');
    reservas.add(chave);
  };
  return novas.map(o => {
    const p = normalizar(o, hoje), anterior = antes.get(p.id);
    reservar('Projeto', p.id);
    reservar('Atendimento', p.respostaId);
    const vinculos = [], negociacoes = new Set(), acoes = new Set();
    let mudou = false, ausente = false;
    for (const campo of ['orcamentoIds','ordemIds']) {
      const proposta = campo === 'orcamentoIds';
      for (const id of p[campo]) {
        reservar(proposta ? 'Orçamento' : 'Pedido', id);
        const novo = !anterior?.[campo]?.includes(id);
        const x = (proposta ? orcs : ordens).get(id);
        mudou ||= novo;
        if (novo) {
          exigir(x && (proposta ? propostaValida(x) : vendaValida(x, hoje)),
            proposta ? 'Escolha um orçamento válido do ERP.' : 'Escolha uma O.S. normal, aprovada e não cancelada.');
          exigir(x.clienteId && x.clienteId !== '__sem_cliente', 'Confira a identificação do cliente no ERP.');
        }
        if (!x) { ausente = true; continue; }
        vinculos.push(x);
        if (proposta && x.negociacaoId) negociacoes.add(idNegociacao(x));
        if (proposta && x.acaoId) acoes.add(x.acaoId);
        if (!proposta && (novo || p.entrada !== anterior?.entrada)) exigir(x.data >= p.entrada, 'A venda antecede a entrada do projeto.');
      }
    }
    for (const id of negociacoes) reservar('Negócio', id);
    if (mudou) {
      exigir(!ausente, 'Confirme os vínculos antigos na próxima carga antes de adicionar outro.');
      exigir(new Set(vinculos.map(x => x.clienteId)).size <= 1, 'A proposta e a O.S. devem pertencer ao mesmo cliente.');
      exigir(new Set(vinculos.map(x => x.empresa).filter(Boolean)).size <= 1, 'Os registros pertencem a empresas diferentes.');
      exigir(negociacoes.size <= 1, 'Vincule apenas revisões da mesma negociação.');
    }
    if (mudou || p.acaoId !== (anterior?.acaoId || '')) {
      exigir(acoes.size <= 1 && (!p.acaoId || !acoes.size || acoes.has(p.acaoId)),
        'Esse orçamento já pertence a outra ação de Marketing.');
    }
    if (p.envioConfirmadoEm && (mudou || p.envioConfirmadoEm !== anterior?.envioConfirmadoEm || p.envioPor !== anterior?.envioPor)) {
      exigir(p.orcamentoIds.some(id => {
        const x = orcs.get(id);
        return propostaValida(x) && (!x.dataCadastro || x.dataCadastro <= p.envioConfirmadoEm);
      }), 'O envio exige um orçamento válido, cadastrado até a data informada.');
    }
    return p;
  });
}

// Uma negociação explicitamente vinculada pode ter várias revisões.
// Uma origem conflitante fica pendente mesmo se o filtro esconder o conflito.
function reconciliar(oportunidades, base, hoje) {
  const orcs = indice(base.orcamentos), ordens = indice(base.ordens);
  const projetos = new Map(), donos = new Map(), ligacoes = new Map();
  let pendencias = 0;
  for (const o of lista(oportunidades)) {
    if (!o?.id || !(dataISO(o.entrada) && o.entrada <= hoje) || projetos.has(o.id)) continue;
    const revisoes = lista(o.orcamentoIds).map(id => orcs.get(id)).filter(propostaValida);
    const chaves = [...revisoes.map(x => 'orc:' + x.id), ...revisoes.map(idNegociacao).filter(Boolean).map(id => 'neg:' + id)];
    const repetido = chaves.some(k => donos.has(k));
    if (repetido) pendencias++;
    const pedido = aceito(o) && o.aceiteEm <= hoje;
    const datas = revisoes.map(x => dia(x.envioConfirmadoEm)).filter(dataISO);
    if (o.envioPor && dataISO(o.envioConfirmadoEm)) datas.push(o.envioConfirmadoEm);
    const envio = pedido && !repetido && revisoes.length
      ? datas.filter(d => d >= o.aceiteEm && d <= hoje && revisoes.some(x => !x.dataCadastro || x.dataCadastro <= d)).sort()[0] : null;
    if (revisoes.length < lista(o.orcamentoIds).length) pendencias++;
    if (!repetido) for (const k of chaves) donos.set(k,o.id);
    const p = { ...o, pedido, envio, conversa:conversa(o), vendido:0, convertido:false,
      fonte:identificado(o) ? o.canal : 'desconhecida',
      ganho:!repetido && revisoes.some(x => x.situacao === 'ganho'),
      perda:!!o.motivoPerda || (!!revisoes.length && revisoes.every(x => x.situacao === 'perdido')) };
    projetos.set(o.id,p);
    for (const id of new Set(lista(o.ordemIds))) {
      if (!ordens.has(id)) { pendencias++; continue; }
      ligacoes.set(id,ligacoes.has(id) ? null : p);
    }
  }
  const vendas = [];
  for (const os of ordens.values()) {
    if (!os) { pendencias++; continue; }
    if (!vendaValida(os, hoje)) continue;
    let p = ligacoes.get(os.id);
    if (p === null || (p && (os.data < p.entrada || lista(p.orcamentoIds).some(id => {
      const x = orcs.get(id);
      return x && ((x.clienteId && os.clienteId && x.clienteId !== os.clienteId) || (x.empresa && os.empresa && x.empresa !== os.empresa));
    })))) { p = null; pendencias++; }
    const liquido = centavos(os.valor);
    if (p) { p.vendido += liquido; p.convertido = true; }
    vendas.push({ data:os.data, liquido, p, fonte:p?.fonte || 'desconhecida' });
  }
  return { projetos:[...projetos.values()], vendas, pendencias };
}

function midia(base, de, ate, filtros) {
  const porAds = !!filtros.campanhaAdsId;
  const periodo = base.periodoAds;
  const dias = new Map();
  let valido = !periodo || (periodo.valido === true && periodo.inicio <= de && periodo.fim >= ate);
  if (Object.entries(filtros).some(([k,v]) => v && !['canal','campanhaAdsId'].includes(k))) valido = false;
  for (const d of lista(porAds ? base.gastosCampanhas : base.gastos)) {
    if (d.canal !== 'google_ads' || (porAds && d.campanhaAdsId !== filtros.campanhaAdsId)
      || !dataISO(d.data) || d.data < de || d.data > ate) continue;
    if (dias.has(d.data) || centavos(d.valor) == null) valido = false;
    else dias.set(d.data,d);
  }
  const linhas = [...dias.values()];
  const gasto = linhas.length ? somar(linhas.map(x => centavos(x.valor))) / 100 : null;
  const somavel = k => linhas.length && linhas.every(x => Number.isSafeInteger(x[k]) && x[k] >= 0)
    ? somar(linhas.map(x => x[k])) : null;
  const cliques = somavel('cliques'), impressoes = somavel('impressoes');
  return { gasto, cliques, impressoes, cpc:dividir(gasto,cliques), ctr:dividir(cliques == null ? null : cliques*100,impressoes),
    comparavel:valido && gasto != null };
}

export function indicadores(oportunidades, base = {}, mes, filtros = {}) {
  const inicio = mes + '-01', hoje = base.hoje || hojeSP();
  exigir(dataISO(inicio) && dataISO(hoje), 'Escolha um mês válido.');
  const fim = new Date(Date.UTC(+mes.slice(0,4), +mes.slice(5), 0, 12)).toISOString().slice(0,10);
  const ate = fim < hoje ? fim : hoje;
  const dentro = d => !!d && d >= inicio && d <= ate;
  const { projetos, vendas, pendencias } = reconciliar(oportunidades, base, hoje);
  const permite = (p, fonte) => ['canal','produto','cidade','responsavel','pecaId','campanhaId','campanhaAdsId','origem']
    .every(k => !filtros[k] || filtros[k] === (k === 'canal' ? fonte : p?.[k]));
  const atuais = projetos.filter(p => permite(p,p.fonte));
  const aprovadas = vendas.filter(x => dentro(x.data));
  const exibidas = aprovadas.filter(x => permite(x.p,x.fonte));
  const conhecidas = aprovadas.filter(x => x.fonte !== 'desconhecida');
  const coberturaOk = (ate2) => {
    if (!Array.isArray(base.ordens) || inicio > ate2) return false;
    if (!Array.isArray(base.janelas)) return base.cobertura === true;
    return base.janelas.some(j => j.desde <= inicio && j.ate >= ate2)
      && !lista(base.falhasDatas).some(d => !dataISO(d) || (d >= inicio && d <= ate2));
  };
  const completa = coberturaOk(ate);
  const total = xs => !completa && !xs.length ? null : somar(xs.map(x => x.liquido)) / 100;
  const qtd = xs => !completa && !xs.length ? null : xs.length;
  const coorte = atuais.filter(p => dentro(p.entrada));
  const enviados = atuais.filter(p => dentro(p.envio));
  const ganhas = p => p.ganho;
  const perdidas = p => p.perda && !p.ganho && !p.convertido;
  const aguardando = p => p.pedido && !p.envio && !perdidas(p);
  const taxa = (n,d) => dividir(n * 100,d);
  const gastoAds = midia(base,inicio,ate,filtros);
  const canais = new Set([...coorte.map(x => x.fonte), ...enviados.map(x => x.fonte), ...exibidas.map(x => x.fonte),
    ...coorte.flatMap(x => lista(x.assistencias)).filter(c => !filtros.canal || filtros.canal === c)]);
  if (gastoAds.gasto !== null && (!filtros.canal || filtros.canal === 'google_ads')) canais.add('google_ads');
  const linhas = [...canais].sort().map(canal => {
    const ps = coorte.filter(p => p.fonte === canal), vs = exibidas.filter(v => v.fonte === canal);
    const verba = canal === 'google_ads' ? gastoAds : {gasto:null, cliques:null, impressoes:null, cpc:null, ctr:null, comparavel:false};
    const qualificadosCoorte = ps.filter(p => p.envio).length;
    const valorCoorte = somar(ps.map(p => p.vendido)) / 100;
    const ganhos = ps.filter(ganhas).length, perdas = ps.filter(perdidas).length;
    return { canal, ...verba, conversas:ps.filter(p => p.conversa).length,
      pedidos:ps.filter(p => p.pedido).length, pendentes:ps.filter(aguardando).length,
      assistencias:coorte.filter(p => p.fonte !== canal && p.assistencias?.includes(canal)).length,
      qualificados:enviados.filter(p => p.fonte === canal).length,
      qualificadosCoorte, ganhos, perdas, taxaEncerradas:taxa(ganhos,ganhos+perdas),
      vendas:qtd(vs), valor:total(vs), valorCoorte,
      custo:verba.comparavel && !base.falhaOrcamentos ? dividir(verba.gasto,qualificadosCoorte) : null,
      roas:verba.comparavel && coberturaOk(hoje) && !pendencias ? dividir(valorCoorte,verba.gasto) : null };
  });
  const semanas = [];
  for (let de = inicio; de <= ate; ) {
    const domingo = somarDias(segundaDaSemana(de),6), fimSemana = domingo < ate ? domingo : ate;
    const naSemana = exibidas.filter(x => x.data >= de && x.data <= fimSemana);
    semanas.push({ de, ate:fimSemana, rotulo:de.slice(8) + '–' + fimSemana.slice(8),
      identificado:total(naSemana.filter(x => x.fonte !== 'desconhecida')),
      semOrigem:total(naSemana.filter(x => x.fonte === 'desconhecida')) });
    de = somarDias(fimSemana,1);
  }
  const ads = linhas.find(l => l.canal === 'google_ads');
  const identificadas = exibidas.filter(x => x.fonte !== 'desconhecida');
  const conversas = coorte.filter(p => p.conversa).length, aceitos = coorte.filter(p => p.pedido).length;
  const qualificadosCoorte = coorte.filter(p => p.envio).length;
  const negociacoesConvertidas = coorte.filter(p => p.convertido).length;
  return {
    inicio, ate, parcial:!completa || fim > hoje, coberturaCompleta:completa, pendencias,
    qualificados:enviados.length, comOrigem:enviados.filter(p => p.fonte !== 'desconhecida').length,
    pendentes:coorte.filter(aguardando).length, conversas, aceitos, qualificadosCoorte, negociacoesConvertidas,
    ganhos:coorte.filter(ganhas).length, perdas:coorte.filter(perdidas).length,
    abertos:coorte.filter(p => !ganhas(p) && !p.convertido && !perdidas(p)).length,
    vendas:qtd(identificadas), valor:total(identificadas), valorCoorte:somar(coorte.map(p => p.vendido)) / 100,
    total:total(aprovadas), totalVendas:qtd(aprovadas), totalIdentificadas:qtd(conhecidas),
    semOrigem:total(aprovadas.filter(x => x.fonte === 'desconhecida')),
    cobertura:completa ? taxa(conhecidas.length,aprovadas.length) : null,
    gasto:ads?.gasto ?? null, custo:ads?.custo ?? null, roas:ads?.roas ?? null,
    funil:[conversas,aceitos,qualificadosCoorte,negociacoesConvertidas], semanas, linhas,
  };
}
