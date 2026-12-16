import { dataValida } from './calc/documentos.js';
import { diasCadastro } from './licitacoes-cadastros.mjs';
import { dataBR } from './licitacoes-industrias.mjs';

export const NORMAS = {
  'NR-01': 'Orientações e ordem de serviço', 'NR-06': 'Proteção individual',
  'NR-07': 'Controle ocupacional', 'NR-35': 'Trabalho em altura',
  'NR-10': 'Eletricidade', 'NR-11': 'Movimentação de cargas', 'NR-12': 'Máquinas',
  'NR-18': 'Obras e montagens', 'NR-20': 'Inflamáveis', 'NR-33': 'Espaço confinado',
  ASO: 'Conferência documental', Altura: 'Autorização para altura', PEMT: 'Plataforma elevatória', Quente: 'Trabalho a quente',
};
export const SERVICOS = {
  'Sinalização': [], 'Adesivação': [], 'Fachada em ACM': ['NR-18'],
  'Letreiro luminoso': ['NR-18','NR-10'], 'Manutenção': [], 'Entrega': [],
};
export const ESTADOS = {
  liberado: 'Liberado', renovar: 'A vencer', pendente: 'Em análise',
  bloqueado: 'Bloqueado', semCadastro: 'Sem cadastro', na: 'Não se aplica',
};
export const SITUACAO = { aprovado:'Aprovação confirmada', pendente:'Aguardando aprovação', bloqueado:'Bloqueado', na:'Não se aplica' };
export const nomeUnidade = u => u ? u.nome + ' · ' + u.unidade : 'Unidade indisponível';
export const trocar = (lista, id) => lista.includes(id) ? lista.filter(i => i !== id) : [...lista,id];
export const unicos = valores => [...new Set(valores.filter(Boolean))];
export const chaveNova = () => crypto.randomUUID();
// Dados de identidade e fotos vêm sempre do RH. A ficha industrial só guarda o ID.
export const passaporteVazio = id => ({id,competencias:[],habilitacoes:[],treinamentos:[]});
export function atualizarPassaporte(pessoas, id, patch) {
  const ficha=pessoas.find(p=>p.id===id) || passaporteVazio(id);
  const nova={id,competencias:ficha.competencias,
    habilitacoes:patch.habilitacoes??ficha.habilitacoes,
    treinamentos:patch.treinamentos??ficha.treinamentos};
  return pessoas.includes(ficha)?pessoas.map(p=>p.id===id?nova:p):[...pessoas,nova];
}
export function integrarRH(pessoas, rh) {
  const base = new Map(rh.map(r => [r.id, r]));
  const fichas=new Map(pessoas.map(p=>[p.id,p]));
  for (const r of base.values()) {
    if(r.ativo===true && !fichas.has(r.id)) fichas.set(r.id,passaporteVazio(r.id));
  }
  return [...fichas.values()].map(p => {
    const r = base.get(p.id);
    return { ...p, nome: r?.nome || 'Cadastro indisponível', foto:r?.foto, ativo:r?.ativo === true,
      setor:r?.setor, cargo:r?.cargo, competencias:unicos([...(r?.competencias || []), ...(p.competencias || [])]) };
  });
}
export function requisitos(u, extras = []) {
  const ids = unicos([...(u.requisitos || []), ...extras]);
  if (ids.includes('NR-35') && !ids.includes('Altura')) ids.push('Altura');
  return ids;
}
const tem = v => typeof v === 'string' && !!v.trim();
const dentro = (d,hoje) => dataValida(d) && d <= hoje;
export function unidadeOk(u, hoje, fim = hoje) {
  return u.status === 'homologado' && dataValida(fim) && dataValida(u.validade) && u.validade >= fim &&
    (!u.dataHomologacao || dentro(u.dataHomologacao, hoje)) && (tem(u.protocolo) || tem(u.comprovante));
}
export function vigente(t, hoje, fim = hoje) {
  return !!t && dentro(t.emissao,hoje) && tem(t.comprovante) &&
    (t.nome!=='ASO'||(!t.semVencimento&&t.comprovante==='Conferido')) &&
    (t.semVencimento ? !t.validade : dataValida(t.validade) && t.validade >= fim);
}
// Apenas conferência de evidências registradas. A aprovação é sempre manual e por unidade.
export function avaliar(p, u, hoje, fim = hoje, extras = [], servico = '') {
  const h = p.habilitacoes.find(a => a.unidadeId === u.id);
  const motivos = [], faltantes = [], datas = [];
  const expira = d => dataValida(d) && d < fim;
  let bloqueio = false;
  if (!p.ativo) { motivos.push('Vínculo inativo ou RH indisponível'); bloqueio=true; }
  if (!dataValida(hoje) || !dataValida(fim) || fim < hoje) { motivos.push('Período inválido'); bloqueio=true; }
  if (!unidadeOk(u, hoje, fim)) {
    motivos.push(expira(u.validade) ? 'Empresa sem cobertura após ' + dataBR(u.validade) : 'Confirmar homologação da empresa');
    bloqueio ||= expira(u.validade) || ['vencido','inativo'].includes(u.status);
  } else datas.push(u.validade);
  for (const codigo of requisitos(u,extras)) {
    const t = p.treinamentos.find(v => v.nome === codigo);
    if (!vigente(t,hoje,fim)) {
      faltantes.push(codigo);
      motivos.push(codigo + (expira(t?.validade) ? ' até ' + dataBR(t.validade) : ' sem comprovação'));
      bloqueio ||= expira(t?.validade);
    } else if (t.validade) datas.push(t.validade);
  }
  if (!h) motivos.unshift('Acesso ainda não cadastrado');
  else if (h.status === 'na') motivos.unshift('Não se aplica à unidade');
  else {
    if (h.status !== 'aprovado') motivos.unshift(h.status === 'bloqueado' ? 'Acesso bloqueado pelo cliente' : 'Aprovação do cliente pendente');
    if (!tem(h.comprovante)) motivos.push('Comprovante do cliente pendente');
    if (!dentro(h.integracao,hoje)) motivos.push('Integração não confirmada');
    if (!dataValida(h.validade) || expira(h.validade)) motivos.push(expira(h.validade) ? 'Acesso até ' + dataBR(h.validade) : 'Confirmar validade do acesso');
    else datas.push(h.validade);
    if (!h.servicos?.length || (servico && !h.servicos.includes(servico))) motivos.push('Serviço sem autorização registrada');
    bloqueio ||= h.status === 'bloqueado' || expira(h.validade);
  }
  const validade = datas.sort()[0] || '';
  const liberado = !motivos.length && h?.status === 'aprovado';
  const status = !p.ativo ? 'bloqueado' : !h ? 'semCadastro' : h.status === 'na' ? 'na' : bloqueio ? 'bloqueado'
    : !liberado ? 'pendente' : diasCadastro(hoje,validade) <= 30 ? 'renovar' : 'liberado';
  return {pessoaId:p.id,unidadeId:u.id,status,liberado,motivos,faltantes,validade};
}
export function avaliarTodos(pessoas,unidades,hoje,fim=hoje,extras=[]) {
  return pessoas.flatMap(p => unidades.map(u => avaliar(p,u,hoje,fim,extras)));
}
export function simular({pessoas,unidades,equipamentos,equipes=[],hoje}, plano) {
  const {inicio,fim,quantidade,servico} = plano;
  const u = unidades.find(a=>a.id===plano.unidadeId);
  if (!u || !dataValida(inicio) || !dataValida(fim) || inicio < hoje || inicio > fim ||
      !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 500 || !Object.hasOwn(SERVICOS,servico))
    return {erro:'Confira unidade, serviço, período e quantidade de 1 a 500 pessoas.'};
  const conflitos=equipes.filter(e=>e.id!==plano.id && e.inicio<=fim && e.fim>=inicio);
  const extras=unicos([...SERVICOS[servico],...plano.extras]);
  const impeditivos=[];
  const aparelhos=unicos(plano.equipamentoIds);
  if (requisitos(u,extras).includes('PEMT') && !aparelhos.some(id=>equipamentos.some(e=>e.id===id && /plataforma|pemt/i.test(e.nome)))) impeditivos.push('Selecione uma plataforma cadastrada');
  for (const id of aparelhos) {
    const e=equipamentos.find(a=>a.id===id);
    if (!e || !e.unidades.includes(u.id) || !dataValida(e.validade) || e.validade<fim || !tem(e.comprovante))
      impeditivos.push((e?.nome || 'Equipamento') + ' sem liberação no período');
    if (conflitos.some(t=>t.equipamentoIds.includes(id))) impeditivos.push((e?.nome || 'Equipamento')+' em outra equipe');
  }
  const todos=pessoas.filter(p=>p.ativo).map(p=>{
    const a=avaliar(p,u,hoje,fim,extras,servico);
    if (conflitos.some(e=>e.pessoaIds.includes(p.id))) {
      a.liberado=false; a.status='bloqueado'; a.motivos.unshift('Já alocado neste período');
    }
    return {...a,p};
  });
  const disponiveis=todos.filter(t=>t.liberado);
  const selecionados=disponiveis.filter(t=>plano.pessoaIds.includes(t.p.id));
  const faltam=Math.max(0,quantidade-selecionados.length);
  const substitutos=disponiveis.filter(t=>!plano.pessoaIds.includes(t.p.id));
  if (plano.pessoaIds.some(id=>!disponiveis.some(t=>t.p.id===id))) impeditivos.push('Revise as pessoas sem cobertura');
  if (selecionados.length>quantidade) impeditivos.push('Há pessoas acima da quantidade');
  return {todos,disponiveis,selecionados,substitutos,faltam,impeditivos,extras,
    cobertura:Math.min(100, Math.floor(100*selecionados.length/quantidade)), completo:!impeditivos.length&&!faltam};
}
export function alertasIndustriais({pessoas,unidades,equipamentos,hoje}) {
  const saida=new Map();
  function incluir(tipo,alvo,nome,validade,acao,responsavel) {
    const dias=diasCadastro(hoje,validade);
    if (dias===null || dias>60) return;
    const faixa=dias<0?'Vencido':dias<=7?'Crítico':dias<=15?'Prioridade alta':dias<=30?'Renovar':'Planejar';
    const id=JSON.stringify([tipo,alvo.id,nome,validade]);
    saida.set(id,{tipo,alvo,nome,validade,acao,responsavel,dias,faixa,id});
  }
  for(const u of unidades) if(u.status!=='inativo') incluir('unidade',u,'Homologação · '+nomeUnidade(u),u.validade,'Renovar no cliente',u.responsavel);
  for(const e of equipamentos) incluir('equipamento',e,e.nome+' · '+e.codigo,e.validade,'Conferir inspeção','Operações');
  for(const p of pessoas.filter(p=>p.ativo)) {
    for(const t of p.treinamentos) incluir('treino',p,t.nome+' · '+p.nome,t.validade,'Conferir renovação','SST');
    for(const h of p.habilitacoes) {
      const u=unidades.find(a=>a.id===h.unidadeId);
      if(u && h.status!=='na' && u.status!=='inativo') incluir('pessoa',p,p.nome+' · '+nomeUnidade(u),h.validade,'Renovar o acesso',u.responsavel);
    }
  }
  return [...saida.values()].sort((a,b)=>a.dias-b.dias);
}
