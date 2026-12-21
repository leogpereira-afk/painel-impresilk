// O lote diário já cruza as consultas por emissão, baixa e vencimento,
// elimina canceladas e parciais comerciais e mantém o vínculo RH por ID.
// Nunca expor o pacote, o usuário da Direção ou colunas novas da coleta.
import { mesPublico } from '../_shared/fiscal-meses.mjs';
import { dia, empresa, exigir, hoje, inclui, ler, normal, texto } from './acesso.mjs';

const id = v => (typeof v === 'string' || Number.isSafeInteger(v)) && /^[\w-]{1,120}$/.test(v) ? String(v) : '';
const codigo = v => typeof v === 'string' && /^[12](\.\d+){1,10}$/.test(v) ? v : '';
const dinheiro = v => Number.isFinite(v) && Number.isSafeInteger(Math.round(v * 100)) && Math.round(v * 100)/100 === v;
const valido = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
const identificada = (t, lado) => {
  exigir(id(t.id) && empresa(t.empresa) && dinheiro(t.valor) && dinheiro(t.saldo) && t.saldo >= 0 &&
    Array.isArray(t.pagamentos) && t.pagamentos.every(b => id(b.id) && dia(b.data) && dinheiro(b.valor)));
  return lado + ':' + t.id;
};
const semDuplicatas = (linhas,chave) => {
  const ids = new Set();
  for (const linha of linhas) {
    const k = chave(linha);
    exigir(k && !ids.has(k));
    ids.add(k);
  }
};
const fonte = (nome,situacao,detalhe,atualizadoEm=null) => ({nome,situacao,detalhe,atualizadoEm});

async function loteDiario(sb) {
  // A origem tem um titular. A retirada do vínculo dele encerra também o
  // uso derivado. O login do operador nunca assume o perfil da origem.
  const origem = await ler(sb.from('dre_analises_diarias').select('titular').eq('id',true).maybeSingle());
  const titular = texto(origem?.titular);
  exigir(titular && await ler(sb.rpc('dre_analises_permitido',{p_usuario:titular})) === true);
  const r = await ler(sb.from('dre_analises_diarias').select('pacote,corte,atualizado_em')
    .eq('id',true).eq('titular',titular).maybeSingle());
  exigir(typeof r?.pacote === 'string' && r.pacote.length <= 8500000 && dia(r.corte) && r.corte <= hoje());
  const binario = atob(r.pacote), bytes = new Uint8Array(binario.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binario.charCodeAt(i);
  const fluxo = new Blob([bytes])
    .stream().pipeThrough(new DecompressionStream('gzip'));
  let tamanho = 0;
  const p = await new Response(fluxo.pipeThrough(new TransformStream({transform(bytes, controlador) {
    tamanho += bytes.byteLength;
    exigir(tamanho <= 48 * 1024 * 1024);
    controlador.enqueue(bytes);
  }}))).json();
  const d = p.fonte;
  exigir(p.ok === true && d?.data === r.corte && valido(d.atualizadoEm) &&
    Date.parse(d.atualizadoEm) === Date.parse(r.atualizado_em) &&
    [d.financeiro,d.comercial,d.rh].every(x => x?.data === d.data));
  return d;
}

function projetarEventos(rh, recorte, pagar, corte) {
  semDuplicatas(rh.pessoas, p => id(p.id));
  const pessoas = new Map(rh.pessoas.map(p => [id(p.id),p]));
  const titulos = new Map(pagar.map(t => [id(t.id),t]));
  const baixas = new Map(pagar.flatMap(t => t.pagamentos.map(b => ['mubi-'+b.id,{b,t}])));
  const eventos = [];
  semDuplicatas(rh.pagamentos, e => id(e.id));
  for (const e of rh.pagamentos) {
    const origem = empresa(e.empresa), pessoa = pessoas.get(id(e.pessoaId));
    if (!inclui(recorte, origem) || !texto(pessoa?.nome) || !dia(e.data) ||
        !dinheiro(e.valor) || !id(e.documento) || !texto(e.vinculo)) continue;
    const baixa = baixas.get(e.id);
    if (e.tipo === 'pendente') {
      const t = titulos.get(e.documento);
      if (!t || e.id !== 'aberto-'+e.documento || empresa(t.empresa) !== origem || e.valor !== t.saldo || t.vencimento !== e.data) continue;
    } else if (!['folha','outros','estorno','terceiro'].includes(e.tipo) ||
        !baixa || e.data > corte || e.data !== baixa.b.data || e.valor !== baixa.b.valor ||
        e.documento !== id(baixa.t.id) || origem !== empresa(baixa.t.empresa)) continue;
    eventos.push({
      id:id(e.id), pessoaId:id(pessoa.id), nome:texto(pessoa.nome), empresa:origem,
      setor:texto(pessoa.setor), competencia:texto(e.competencia), data:e.data,
      tituloId:id(e.documento), baixaId:id(baixa?.b.id), rubrica:texto(e.descricao),
      tipo:e.tipo, valor:e.valor, forma:texto(e.meio), situacao:texto(e.situacao),
      vinculo:texto(e.vinculo), vinculoConfirmado:true, pendente:e.tipo==='pendente',
    });
  }
  const custos = new Map();
  const pagos = new Set(eventos.filter(e => !e.pendente).map(e => [e.pessoaId,e.tituloId,e.empresa].join(':')));
  for (const c of rh.custos || []) {
    const pessoa = pessoas.get(id(c.pessoaId)), origem = empresa(c.empresa);
    if (!inclui(recorte,origem) || !texto(pessoa?.nome) || !id(c.documento) ||
        !dinheiro(c.valor) || !dia(c.mes+'-01')) continue;
    if (!pagos.has([c.pessoaId,c.documento,origem].join(':'))) continue;
    const identificador = 'custo-'+c.documento;
    exigir(!custos.has(identificador));
    custos.set(identificador,{
      id:identificador, pessoaId:id(c.pessoaId), nome:texto(pessoa.nome), empresa:origem,
      setor:texto(pessoa.setor), competencia:c.mes, tituloId:id(c.documento),
      rubrica:texto(c.rubrica), valor:c.valor, custoCompetencia:true, vinculoConfirmado:true,
    });
  }
  return [...eventos,...custos.values()];
}

function projetarTaxasCartao(pagar, recorte, corte) {
  const taxasCartao = [], taxasCartaoEmRevisao = [];
  for (const t of pagar) {
    const origem = empresa(t.empresa);
    if (!inclui(recorte, origem) || t.contaERP !== '2.10.5') continue;
    const lista = t.historico === true && t.apurar !== true ? taxasCartao : taxasCartaoEmRevisao;
    for (const b of t.pagamentos) {
      if (b.data <= corte && b.valor !== 0) lista.push({
        id:id(b.id), tituloId:id(t.id), empresa:origem, data:b.data, valor:b.valor,
      });
    }
  }
  return {taxasCartao,taxasCartaoEmRevisao};
}

export function recortarLote(d, recorte, acesso) {
  const {financeiro:fin,comercial,rh} = d;
  exigir(fin.receber.length && fin.pagar.length && Array.isArray(comercial.ordens) &&
    Array.isArray(rh.pagamentos) && Array.isArray(rh.aConferir));
  // Sem uma identificação positiva de fornecedor, a consulta básica não
  // entrega o título a pagar, nem valores indiretos da folha.
  const pessoais = new Set([...rh.pagamentos,...rh.aConferir].map(e => id(e.documento)).filter(Boolean));
  const titulos = [], vendas = [], notas = [], ordens = new Map();
  const em = d.atualizadoEm;
  semDuplicatas(comercial.ordens,o => id(o.ordemId));
  for (const o of comercial.ordens) {
    const origem = empresa(o.empresa);
    if (!inclui(recorte,origem) || !dia(o.data) || !id(o.clienteId) || !id(o.pedido) ||
        o.data > d.data || !dinheiro(o.liquido) || o.cancelamento || /cancel/i.test(o.situacao)) continue;
    const venda = {
      id:id(o.ordemId), empresa:origem, os:id(o.pedido), data:o.data, valor:o.liquido,
      cliente:texto(o.cliente), clienteId:id(o.clienteId), vendedor:texto(o.vendedora),
      desconto:dinheiro(o.desconto) ? o.desconto : null,
      margem:dinheiro(o.custo) && o.revisar === false ? Math.round((o.liquido-o.custo)*100)/100 : null,
    };
    vendas.push(venda);
    ordens.set(venda.id,venda);
  }
  const referencias = new Map();
  for (const tipo of ['pagar','receber']) {
    semDuplicatas(fin[tipo], t => identificada(t,tipo));
    semDuplicatas(fin[tipo].flatMap(t => t.pagamentos), b => id(b.id));
    for (const t of fin[tipo]) {
      const origem = empresa(t.empresa), saida = tipo === 'pagar';
      if (!inclui(recorte,origem)) continue;
      if (saida && !acesso.pessoas && (!id(t.fornecedorId) || !codigo(t.contaERP) ||
          !texto(t.fornecedor) || ['identificacao reservada','fornecedor sem identificacao'].includes(normal(t.fornecedor)) ||
          !['despesa','outros'].includes(t.tipo) || ['pessoal','semDetalhamento'].includes(t.linha) ||
          pessoais.has(id(t.id)) || /^2\.(?:1|11)(\.|$)/.test(t.contaERP))) continue;
      const venda = !saida && ordens.get(id(t.ordemId));
      const vinculada = venda && venda.clienteId === id(t.clienteId) &&
        venda.empresa === origem && venda.os === id(t.pedido);
      const documento = !saida && acesso.fiscal && /^NF(S)?e [1-9]\d{0,8}$/.test(t.nota) ? t.nota : '';
      if (vinculada && documento) {
        if (!referencias.has(venda.id)) referencias.set(venda.id,new Set());
        referencias.get(venda.id).add(documento);
      }
      titulos.push({
        id:id(t.id), empresa:origem, tipo, nome:texto(saida ? t.fornecedor : t.cliente),
        pessoaId:id(saida ? t.fornecedorId : t.clienteId), documento,
        os:vinculada ? venda.os : '', vendedor:vinculada ? venda.vendedor : '',
        parcela:id(t.parcela), emissao:dia(t.emissao), competencia:dia(t.competencia)?.slice(0,7) || null,
        vencimento:dia(t.vencimento), valor:t.valor, saldo:t.saldo, situacao:texto(t.status),
        juros:dinheiro(t.juros) ? t.juros : null, multa:dinheiro(t.multa) ? t.multa : null,
        abatimento:dinheiro(t.abatimento) ? t.abatimento : null, dataAbatimento:dia(t.dataAbatimento),
        baixasCompletas:t.historico === true, apurar:t.apurar !== false, centro:texto(t.centro),
        historico:texto(t.nomeConta), conta:codigo(t.contaERP), contaDre:codigo(t.conta), nomeConta:texto(t.nomeConta),
        baixas:t.pagamentos.map(b => ({
          id:id(b.id), data:b.data, valor:b.valor, principal:dinheiro(b.principal) ? b.principal : null,
          conciliado:b.conciliado === true,
        })),
      });
    }
  }
  // A entrega e uma referência no título só levam à fila de conferência.
  // Não atestam valor fiscal, obrigação de emitir, nem autorização da nota.
  if (acesso.fiscal) for (const o of comercial.ordens) {
    const v = ordens.get(id(o.ordemId));
    if (!v || !dia(o.entrega) || o.entrega > d.data) continue;
    notas.push({
      id:'os-'+v.id, empresa:v.empresa, cliente:v.cliente, os:v.os, data:o.entrega,
      entrega:o.entrega, valor:v.valor, numero:[...(referencias.get(v.id) || [])].join(', '),
      documentoIds:[], obrigacao:null, documentado:null, itens:[],
      motivo:'Conferir contrato e documentos fiscais. A entrega por si só não comprova obrigação de emitir.',
    });
  }
  const eventos = acesso.pessoas ? projetarEventos(rh,recorte,fin.pagar,d.data) : [];
  const fontes = [fonte('Mubisys','parcial',
    'Posição diária em '+d.data.split('-').reverse().join('/')+'. Recebíveis operacionais e baixas desde 2026. ' +
    'Devoluções e meios de pagamento sem vínculo individual completo.' +
    (acesso.pessoas ? '' : ' Títulos de pessoal e fornecedores sem identificação segura ficam restritos.'),em)];
  if (acesso.pessoas) fontes.push(fonte('RH','parcial','Baixas por ID. Pendências não são pagamentos. Custos patronais sem vínculo individual ficam fora.',em));
  const taxas = acesso.conferencia ? projetarTaxasCartao(fin.pagar,recorte,d.data)
    : {taxasCartao:[],taxasCartaoEmRevisao:[]};
  return {titulos,vendas,notas,eventos,...taxas,fontes,corte:d.data};
}

async function carteiraParcial(sb, recorte, acesso) {
  // A lista antiga de pagar não separa com segurança a empresa, a folha
  // e os fornecedores. Nunca a usar como substituta dos pagamentos da DRE.
  const r = await ler(sb.from('painel_cache').select('valor,atualizado_em').eq('chave','recebiveis').maybeSingle());
  exigir(Array.isArray(r?.valor) && valido(r.atualizado_em));
  semDuplicatas(r.valor, t => id(t.id));
  const titulos = r.valor.flatMap(t => {
    const origem = empresa(t.empresaNome);
    if (!inclui(recorte,origem) || t.situacao !== 'aberto' || !dia(t.vencimento) ||
        !dinheiro(t.valor) || !dinheiro(t.valorTitulo)) return [];
    return [{tipo:'receber',id:id(t.id),empresa:origem,nome:texto(t.cliente),pessoaId:'',
      os:/^\d{1,10}$/.test(t.os) ? t.os : '', valor:t.valorTitulo, saldo:t.valor, baixas:[],
      emissao:dia(t.emissao), vencimento:t.vencimento, apurar:true, historico:false}];
  });
  exigir(titulos.length);
  return {titulos, fontes:[fonte('Mubisys','parcial','Só recebíveis em aberto com empresa confirmada. Sem pagar, vendas e baixas.',r.atualizado_em),
    ...(acesso.pessoas ? [fonte('RH','indisponivel','Aguardando a conferência das baixas.')] : [])]};
}

async function fiscal(sb,recorte) {
  const filtrar = tabela => recorte === 'todas' ? tabela : tabela.eq('empresa',recorte);
  const [historico,emitentes] = await Promise.all([
    filtrar(sb.from('painel_fiscal_meses').select('empresa,mes,dados,ate,atualizado_em',{count:'exact'}))
      .order('mes').order('empresa'),
    ler(filtrar(sb.from('painel_fiscal_emitentes').select('empresa,cnpj'))),
  ]);
  exigir(!historico.error && historico.count === historico.data.length && historico.count > 0);
  const meses = historico.data.map(mesPublico);
  const empresas = ['impresilk','universo'].filter(e => inclui(recorte,e)).map(e => {
    const cadastro = emitentes.filter(c => c.empresa === e);
    exigir(cadastro.length === 1 && /^\d{14}$/.test(cadastro[0].cnpj));
    return {empresa:e,cnpj:cadastro[0].cnpj,meses:meses.filter(m => m.empresa === e)};
  });
  return {empresas,fontes:[fonte('Fiscal','parcial',
    'Totais de NF-e e NFS-e por empresa. Falta confirmar regime e documentos individuais.',
    meses.map(m => m.atualizado_em).sort().at(-1))]};
}

async function bancos(sb,recorte) {
  const r = await ler(sb.from('painel_cache').select('valor,atualizado_em').eq('chave','bancos').maybeSingle());
  exigir(Array.isArray(r?.valor) && valido(r.atualizado_em));
  const bancos = r.valor.flatMap(b => inclui(recorte,empresa(b.conta)) && id(b.id)
    ? [{id:id(b.id),empresa:empresa(b.conta),banco:texto(b.banco).replace(/\d[\d. /-]{3,}\d/g,'•••')}] : []);
  return {bancos,fontes:[fonte('Bancos','parcial','Contas cadastradas. OFX e saldo inicial não confirmados.',r.atualizado_em)]};
}

export async function consultarFontes(sb, recorte, acesso) {
  const ausente = (nome,motivo) => ({fontes:[fonte(nome,'indisponivel',motivo)]});
  const lotes = await Promise.all([
    loteDiario(sb).then(d => recortarLote(d,recorte,acesso))
      .catch(() => carteiraParcial(sb,recorte,acesso))
      .catch(() => ausente('Mubisys','Não foi possível comprovar a posição diária do ERP.')),
    acesso.fiscal && fiscal(sb,recorte).catch(() => ausente('Fiscal','Histórico fiscal indisponível.')),
    acesso.bancos && bancos(sb,recorte).catch(() => ausente('Bancos','Cadastro de contas indisponível.')),
    acesso.conferencia && ausente('Conciliação de cartões','Aguardando lotes das adquirentes, NSU e créditos OFX vinculados.'),
    ausente('Protestos','Sem confirmação de cartório. Atraso não comprova protesto.'),
  ]);
  const resultado = {titulos:[],vendas:[],eventos:[],notas:[],empresas:[],bancos:[],cartoes:[],taxasCartao:[],taxasCartaoEmRevisao:[],regras:[],protestos:[],fontes:[]};
  for (const lote of lotes.filter(Boolean)) {
    const {fontes,...campos} = lote;
    Object.assign(resultado,campos);
    resultado.fontes.push(...fontes);
  }
  return resultado;
}
