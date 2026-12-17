// Leitura para a Direção. Não aceita valores enviados pela tela, não lê o
// cadastro de clientes e não escreve no ERP. Nenhum singleton de sessão.
import { ehDirecaoMarketing, ErroMarketing, hojeSP, somarDias } from './marketing.mjs';
import { conferirValorComercial, dataISO, dia, dinheiro, normal, pertence } from './comercial.mjs';
import { coberturaDashboard, prepararDashboard } from './comercial-dashboard.mjs';
import { lerPaginasDashboard } from './comercial-dashboard-consulta.ts';
import { chaveDaFonte } from './mkt-fontes/info.mjs';
import { idErpMarketing } from './mkt-comercial.mjs';

const texto = (v:unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0,160) : '';
const numero = (v:unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const lista = (v:any):any[] => Array.isArray(v) ? v : [];
const indisponivel = () => new ErroMarketing('A consulta comercial não foi concluída. Mantenha a última leitura e tente novamente.',503);

// Mesmas razões sociais aceitas pelo Comercial. Nunca inferir a empresa do nome
// do cliente. As chaves também impedem cruzamentos entre filiais por engano.
function empresa(o:any) {
  const nome = normal(o.empresaNome || o.empresa_nome || o.empresa?.nome || o.empresa);
  if (['impresilk','impresilk comunicacao visual','impresilk comunicacao visual ltda','impresilk c. v. ltda'].includes(nome)) return 'impresilk';
  if (['universo','universo c. v ltda'].includes(nome)) return 'universo';
  return '';
}

// A projeção do PostgREST impede que leads de formulário, números, e-mails,
// identificadores de clique e dados de acesso da conta sejam lidos aqui.
async function lerAds(sb:any) {
  const selecao = [
    'atualizado_em', 'resumo:valor->partes->resumo', 'campanhas:valor->partes->campanhas',
    'conta:valor->partes->conta', 'periodo:valor->dados->conta->periodo',
    'moeda:valor->dados->conta->>moeda', 'fuso:valor->dados->conta->>fuso',
    'teste:valor->dados->conta->teste', 'confere:valor->dados->conta->tagConfere',
    'dias:valor->dados->resumo->dias', 'lista:valor->dados->campanhas->lista',
  ].join(',');
  try {
    const {data, error} = await sb.from('painel_cache').select(selecao).eq('chave',chaveDaFonte('google_ads')).maybeSingle();
    return error ? null : data;
  } catch { return null; }
}

function projetarAds(r:any, hoje:string, avisos:string[]) {
  const inicio = dia(r?.periodo?.inicio), fim = dia(r?.periodo?.fim);
  const atualizadoEm = texto(r?.resumo?.coletado_em);
  const contaOk = r?.conta?.estado === 'ok' && r?.teste !== true && r?.confere === true
    && r?.moeda === 'BRL' && r?.fuso === 'America/Sao_Paulo';
  const periodoOk = dataISO(inicio) && dataISO(fim) && inicio <= fim && fim <= hoje;
  const valido = contaOk && periodoOk && r?.resumo?.estado === 'ok'
    && !!atualizadoEm && atualizadoEm === r?.conta?.coletado_em && Array.isArray(r?.dias);
  const periodoAds = { inicio, fim, atualizadoEm:atualizadoEm || null, valido };
  if (!valido) {
    avisos.push(r && !contaOk ? 'Confira a conta, a tag do site, a moeda e o fuso do Google Ads antes de atribuir o gasto.'
      : 'Gasto diário do Google Ads indisponível ou sem confirmação na última leitura.');
    return { periodoAds, gastos:[], gastosCampanhas:[] };
  }
  if (fim < somarDias(hoje,-1)) avisos.push('Google Ads desatualizado. Último dia disponível em ' + fim + '.');
  const dias = (xs:any) => lista(xs).filter(d => dataISO(d?.data) && d.data >= inicio && d.data <= fim).map(d => ({
    data:d.data, canal:'google_ads', valor:numero(d.gasto), cliques:numero(d.cliques), impressoes:numero(d.impressoes),
  }));
  const campanhasOk = r.campanhas?.estado === 'ok' && r.campanhas?.coletado_em === atualizadoEm;
  const gastosCampanhas = campanhasOk ? lista(r.lista).flatMap(c => /^\d+$/.test(texto(c?.id))
    ? dias(c.dias).map(d => ({ ...d, campanhaAdsId:texto(c.id) })) : []) : [];
  return { periodoAds, gastos:dias(r.dias), gastosCampanhas };
}

export async function lerBaseComercial(sb:any, sessao:any, mes:string, oportunidades?:any[]) {
  // A gestão editorial, sem o crachá da Direção, não ganha acesso à carteira.
  if (!ehDirecaoMarketing(sessao)) throw new ErroMarketing('Consulta comercial reservada à Direção.',403);
  if (typeof mes !== 'string' || !dataISO(mes+'-01') || mes < '2020-01' || mes > '2199-12')
    throw new ErroMarketing('Escolha um mês válido para a consulta comercial.',400);
  const hoje = hojeSP(), de = mes + '-01', avisos:string[] = [];
  const fim = new Date(Date.UTC(+mes.slice(0,4), +mes.slice(5), 0, 12)).toISOString().slice(0,10);
  const ate = fim < hoje ? fim : hoje;
  const chaves = ['comercial_catalogo','comercial_carga_status','ordens','orcamentos','status'];
  const [cache, config, historico, vinculos, ads] = await Promise.all([
    sb.from('painel_cache').select('chave,valor,atualizado_em').in('chave',chaves),
    sb.from('painel_registros').select('registro').eq('colecao','comercial_config').eq('id','regras').maybeSingle(),
    lerPaginasDashboard(() => sb.from('painel_ordens')
      .select('id,numero,data,valor,bruto,desconto,comercial,atualizado_em').order('id')),
    lerPaginasDashboard(() => sb.from('painel_mkt_orcamento_vinculo').select('orcamento_id,acao_id').order('orcamento_id')),
    lerAds(sb),
  ]).catch(() => { throw indisponivel(); });
  if (cache.error || config.error || !Array.isArray(cache.data)) throw indisponivel();
  const fontes = Object.fromEntries(cache.data.map((r:any) => [r.chave,r]));
  if (!fontes.comercial_catalogo?.valor?.completo) throw indisponivel();
  const cargaStatus = fontes.comercial_carga_status?.valor || {};
  const catalogo = fontes.comercial_catalogo.valor;
  // Na leitura para a tela manter o mês de comparação e o mesmo mês do
  // ano anterior, mais todas as referências já vinculadas. A gravação
  // confere os IDs na base da Direção, nunca nos dados enviados pela tela.
  const recorte = Array.isArray(oportunidades);
  const desde = recorte ? String(Number((de < hoje ? de : hoje).slice(0,4))-1) + (de < hoje ? de : hoje).slice(4,7) + '-01' : '';
  const vinculoOs = new Set(lista(oportunidades).flatMap(p => lista(p?.ordemIds)));
  const vinculoOrc = new Set(lista(oportunidades).flatMap(p => lista(p?.orcamentoIds)));
  const recentes = lista(fontes.ordens?.valor);
  // Se qualquer cópia for recente, levar ambas à reconciliação. Assim, um
  // cancelamento sem data de aprovação não volta a aparecer como venda.
  if (recorte) {
    for (const grupo of [historico,recentes]) {
      for (const o of grupo) {
        if (dia(o?.comercial?.dataAprovacao ?? o?.dataAprovacao) >= desde) vinculoOs.add(texto(o?.id));
      }
    }
  }
  const incluir = (o:any) => !recorte || vinculoOs.has(texto(o?.id));
  // Exatamente a composição da Central Comercial (aprovação, bruto/desconto,
  // cancelamento, carteira, empresa e precedência das duas cargas).
  const ctx = prepararDashboard({
    criterioVendas:'aprovacao', config:config.data?.registro || {}, catalogo, cargaStatus,
    ordens:historico.filter(incluir), recentes:recentes.filter(incluir),
  }, {modo:'todos'}, hoje, sessao);
  const porAcao = new Map(vinculos.map((v:any) => [texto(v.orcamento_id), texto(v.acao_id)]));
  const orcamentos = lista(fontes.orcamentos?.valor)
    .filter(o => idErpMarketing(texto(o?.id)) && pertence(o,ctx.escopo) && empresa(o))
    .filter(o => !recorte || vinculoOrc.has(texto(o.id)) || dia(o.dataCadastro) >= desde || dia(o.envioConfirmadoEm) >= desde)
    .map(o => {
      const validado = conferirValorComercial(o);
      const centavos = dinheiro(validado.valor);
      // dataEnvio é o cadastro na carga legada. Somente o campo explícito
      // ou a confirmação humana na oportunidade podem comprovar o envio.
      const envio = dia(o.envioConfirmadoEm), cadastro = dia(o.dataCadastro);
      return {
        id:texto(o.id), numero:texto(o.numero), empresa:empresa(o),
        clienteId:texto(o.clienteId), cliente:texto(o.cliente),
        valor:Number.isSafeInteger(centavos) && centavos >= 0 ? centavos/100 : null,
        situacao:texto(o.situacao), negociacaoId:texto(o.negociacaoId),
        acaoId:porAcao.get(texto(o.id)) || '', dataCadastro:dataISO(cadastro) ? cadastro : '',
        envioConfirmadoEm:dataISO(envio) && envio <= hoje ? envio : '',
      };
    });
  const falhasDatas:string[] = [...ctx.falhas,...ctx.vendasPendentes].map(x => dia(x.data));
  const originais = new Map(ctx.ordensGlobais.map((o:any) => [texto(o.id),o]));
  const ordens = ctx.vendas.flatMap((v:any) => {
    if (!idErpMarketing(v.id)) { falhasDatas.push(v.data); return []; }
    return [{ id:v.id, numero:v.numero, data:v.data, valor:v.centavos/100,
      clienteId:v.clienteId, empresa:empresa(originais.get(v.id)), cancelada:false }];
  });
  // Uma ausência não significa cancelamento. Mostrar o fato apenas quando
  // confirmado pela carga mais recente e sem projetar o valor cancelado.
  for (const o of ctx.ordensGlobais) {
    if (o.cancelada === true && empresa(o) && pertence(o,ctx.escopo) && idErpMarketing(texto(o.id))) {
      ordens.push({ id:texto(o.id), numero:texto(o.numero), data:dia(o.dataAprovacao),
        valor:null, clienteId:texto(o.clienteId), empresa:empresa(o), cancelada:true });
    }
  }
  const falhas = lista(fontes.status?.valor?.fontesQueFalharam);
  const falhaOrdens = falhas.some(f => /ordens|ordens_aprovacao/.test(f)) || !Array.isArray(fontes.ordens?.valor);
  const falhaOrcamentos = falhas.some(f => /orcamentos/.test(f)) || !Array.isArray(fontes.orcamentos?.valor);
  const janelas = falhaOrdens ? [] : ctx.janelas.filter((j:any) => j.ate >= desde)
    .map((j:any) => ({desde:j.desde < desde ? desde : j.desde, ate:j.ate}));
  const cobertura = coberturaDashboard(janelas,{de,ate}) && !falhasDatas.some(d => !dataISO(d) || (d >= de && d <= ate));
  if (!cobertura) avisos.push(de > hoje ? 'O período de aprovação ainda não começou.'
    : 'Cobertura de aprovações parcial. Confira a carga do Comercial antes de comparar os totais.');
  if (falhaOrcamentos) avisos.push('A carga de orçamentos está incompleta. Confira os vínculos anteriores.');
  const midia = projetarAds(ads,hoje,avisos);
  if (midia.periodoAds.valido && (midia.periodoAds.inicio > de || midia.periodoAds.fim < ate))
    avisos.push('O Google Ads não cobre todos os dias selecionados. O gasto é parcial e as taxas ficam pendentes.');
  return {
    orcamentos, ordens, ...midia, cobertura, janelas, falhasDatas:[...new Set(falhasDatas)], falhaOrcamentos, avisos, hoje, desde,
    atualizadoEm:cargaStatus.atualizacaoEm || fontes.ordens?.atualizado_em || null,
    orcamentosEm:fontes.orcamentos?.atualizado_em || null,
  };
}
