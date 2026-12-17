import { COMERCIAIS, validarEditorial } from './mkt-editorial.mjs';
import { validarOportunidades } from './mkt-comercial.mjs';

export const secoes = ['planos','pecas','respostas','oportunidades','recomendacoes'];
const objeto = x => x && typeof x === 'object' && !Array.isArray(x);
const exigir = (ok, msg='Confira os campos do planejamento.') => { if (!ok) throw new Error(msg); };
const texto = x => typeof x === 'string' && x.length <= 500;
const numero = x => x === null || (Number.isFinite(x) && x >= 0 && x <= 1e10);
export const mesValido = x => typeof x === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(x);
const dia = d => d === '' || (typeof d==='string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d);
const nomes = xs => xs.every(x=>texto(x.id) && x.id) && new Set(xs.map(x=>x.id)).size===xs.length;
const manter = (xs,antigos) => exigir(Array.isArray(xs) && nomes(xs) && antigos.every(a=>xs.some(x=>x.id===a.id)), 'Preserve o histórico e use identificadores distintos.');

function validarPlanos(planos, anteriores, gestao) {
  exigir(objeto(planos) && Object.keys(anteriores).every(m=>Object.hasOwn(planos,m)));
  for (const [mes,p] of Object.entries(planos)) {
    const a = anteriores[mes];
    if(!gestao){
      exigir(p.verba===null,'Só a gestão registra verba.');
      p.verba=a?.verba??null;
    }
    exigir(mesValido(mes) && p.mes===mes && p.id==='plano-'+mes && numero(p.meta) && numero(p.verba) && typeof p.pcp==='boolean');
    exigir(gestao || (p.verba===(a?.verba??null) && (!p.pcp || a?.pcp)), 'Só a gestão registra verba ou confirma o retorno do PCP.');
    const campos = ['id','mes','objetivo','publico','problema','produto','oferta','provas','destino','indicador','responsavel','revisao','fontes'];
    exigir(campos.every(k=>texto(p[k])) && Object.keys(p).every(k=>[...campos,'meta','verba','cargas','trilhas','folgas','pcp'].includes(k)));
    exigir(objeto(p.cargas) && Object.keys(p.cargas).length===3);
    exigir(Array.isArray(p.folgas) && p.folgas.length<=366 && p.folgas.every(dia));
    for (const k of ['criacao','producao','instalacao']){
      exigir(objeto(p.cargas[k]) && Object.keys(p.cargas[k]).length===2);
      const {demanda,disponivel}=p.cargas[k];
      exigir(numero(demanda) && numero(disponivel));
      exigir(!p.pcp || (demanda!==null && disponivel!==null),'Preencha as horas de cada setor antes de confirmar a capacidade.');
      exigir(gestao || !p.pcp || (demanda===a?.cargas[k].demanda && disponivel===a.cargas[k].disponivel),'Peça nova confirmação do PCP depois de alterar a capacidade.');
    }
    exigir(Array.isArray(p.trilhas) && p.trilhas.length>=1 && p.trilhas.length<=12 && nomes(p.trilhas));
    for (const t of p.trilhas) {
      exigir(Object.keys(t).every(k=>['id','titulo','origem','origemId','data','preparacao','marcos'].includes(k)));
      exigir(texto(t.titulo) && texto(t.origemId) && ['editorial','planejamento','campanhas'].includes(t.origem) && dia(t.data) && dia(t.preparacao));
      exigir(Array.isArray(t.marcos) && t.marcos.length===8 && nomes(t.marcos));
      const anterior=a?.trilhas.find(x=>x.id===t.id);
      for(const m of t.marcos){
        exigir(Object.keys(m).every(k=>['id','deslocamento','data','manual','concluido','aprovado'].includes(k)));
        exigir(['objetivo','captacao','edicao','aprovacao','conferencia','distribuicao','revisao7','revisao30'].includes(m.id) && (!m.aprovado||m.data),'Confira os marcos e as datas aprovadas.');
        const antes=anterior?.marcos.find(x=>x.id===m.id);
        exigir(Number.isInteger(m.deslocamento) && Math.abs(m.deslocamento)<=365 && dia(m.data) && [m.manual,m.concluido,m.aprovado].every(x=>typeof x==='boolean'));
        exigir(gestao || !m.aprovado || (antes?.aprovado && antes.data===m.data), 'Só a gestão aprova um marco.');
      }
    }
  }
  return planos;
}

export function projetarEstudio(registros, acesso) {
  const dados = {}, versoes = {};
  for(const k of secoes) {
    if(k==='oportunidades' && !acesso.comercial) continue;
    const r=registros.find(x=>x.id===k);
    versoes[k]=r?.versao||0;
    dados[k]=r?.conteudo??(k==='planos'?{}:[]);
  }
  return {dados:visaoPermitida(dados,acesso),versoes};
}

export function visaoPermitida(dados,{gestao,comercial}){
  const visao={...dados};
  if(!comercial)delete visao.oportunidades;
  if(!gestao){
    if(visao.planos)visao.planos=Object.fromEntries(Object.entries(visao.planos).map(([m,p])=>[m,{...p,verba:null}]));
    if(visao.respostas)visao.respostas=visao.respostas.filter(r=>r.tipo!=='Mensagem privada');
  }
  return visao;
}

// Mesmas regras para o modo de revisão, sem que a prévia possa abrir acesso na API.
export function validarAlteracao(patch, dados, ctx) {
  exigir(ctx.editar && objeto(patch) && Object.keys(patch).length,'Sem permissão de edição.');
  const novo = {};
  for(const [k,lista] of Object.entries(patch)) {
    exigir(secoes.includes(k),'Área inválida.');
    if (k==='oportunidades') {
      exigir(ctx.comercial && ctx.base,'Acesso comercial indisponível.');
      manter(lista,dados[k]);
      const antes=new Map(dados[k].map(o=>[o.id,o]));
      const vinculos=lista.map(o=>{
        const anterior=antes.get(o.id);
        if(anterior?.respostaId) exigir(anterior.respostaId===o.respostaId,'O vínculo original de atendimento deve ser preservado.');
        if(o.respostaId){
          const r=(patch.respostas||dados.respostas).find(r=>r.id===o.respostaId && r.pecaId===o.pecaId);
          exigir(r,'Confira o atendimento de origem.');
          if(!anterior?.respostaId || o.aceiteEm!==anterior.aceiteEm)exigir(COMERCIAIS.includes(r.intencao) && r.tipo!=='Reação','Reação ou assunto não comercial não comprova uma conversa.');
          if(!anterior?.respostaId || (o.aceiteEm && !anterior.aceiteEm)){
            exigir(['Encaminhado','Aceito pelo Comercial'].includes(r.status) && (!o.aceiteEm||r.status==='Aceito pelo Comercial'),'Registre o encaminhamento e o aceite da oportunidade juntos.');
          }
        }
        if (o.pecaId) exigir(dados.pecas.some(p=>p.id===o.pecaId),'Peça não localizada.');
        const envioPor=anterior?.envioConfirmadoEm===o.envioConfirmadoEm && anterior?.envioPor ? anterior.envioPor : ctx.quem;
        return {...o,envioPor};
      });
      novo[k]=validarOportunidades(vinculos,dados[k],ctx.base).map(o=>{
        const a=antes.get(o.id);
        const historico=a?.historico||[];
        const campos=Object.keys(o).filter(c=>JSON.stringify(a?.[c])!==JSON.stringify(o[c]));
        if(!campos.length)return {...o,historico};
        const evento={em:ctx.agora,por:ctx.quem,canal:o.canal,origem:o.origem,campos,
          aceite:o.aceiteEm,envio:o.envioConfirmadoEm,propostas:o.orcamentoIds,ordens:o.ordemIds};
        return {...o,historico:[...historico,evento]};
      });
    } else if(k==='planos') novo[k]=validarPlanos(lista,dados[k],ctx.gestao);
    else if(k==='recomendacoes'){
      manter(lista,dados[k]);
      novo[k]=lista.map(r=>{
        exigir(mesValido(r.mes) && r.prazo && dia(r.prazo) && r.risco?.trim() && ['sugestao','revisar','arquivar','aprovada'].includes(r.status));
        exigir(ctx.gestao || (r.status!=='aprovada' && !dados[k].some(a=>a.id===r.id && a.status==='aprovada')) || JSON.stringify(r)===JSON.stringify(dados[k].find(a=>a.id===r.id)), 'Só a gestão altera uma recomendação aprovada.');
        const campos=['id','mes','prazo','status','titulo','evidencia','risco','responsavel','resultado'];
        exigir(campos.every(k=>texto(r[k])) && r.titulo.trim() && r.evidencia.trim() && r.responsavel.trim(),'Informe a proposta, a evidência e quem vai revisar.');
        return Object.fromEntries(campos.map(k=>[k,r[k]]));
      });
    } else {
      let itens=lista;
      if(k==='respostas' && !ctx.gestao){
        exigir(Array.isArray(lista) && !lista.some(r=>r.tipo==='Mensagem privada'),'Conversa restrita à gestão.');
        itens=[...lista,...dados[k].filter(r=>r.tipo==='Mensagem privada')];
      }
      novo[k]=validarEditorial(k,itens,dados[k],{...ctx,pecas:dados.pecas});
    }
  }
  for(const r of novo.respostas||[]){
    if(r.status==='Aceito pelo Comercial' && !dados.respostas.some(a=>a.id===r.id&&a.status===r.status))
      exigir(novo.oportunidades?.some(o=>o.respostaId===r.id && o.aceiteEm),'Salve o aceite junto da oportunidade.');
  }
  return novo;
}
