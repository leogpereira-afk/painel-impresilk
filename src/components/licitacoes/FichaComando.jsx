import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, FolderOpen, Plus, Save, Trash2 } from 'lucide-react';
import { statusComando, validarComando } from '../../../supabase/functions/_shared/licitacoes-comando.mjs';
import { salvarAtivo, listarAtivos } from '../../services/ativos.js';
import { urlOficialSegura } from '../../lib/licitacoes-pesquisa.mjs';
import { montarCarteira, diferencaPublicada, dataBR, ETAPAS, DATAS, obterComando, reais } from '../../lib/licitacoes-comando.mjs';
import { lerDecimalSilk } from '../../lib/licitacoes-precos.mjs';
import { erroPreparacao } from '../../lib/licitacoes-workspace.mjs';
import { podeAbrir } from '../../lib/sessao.js';
import JanelaFormulario from '../JanelaFormulario.jsx';
import PrecoSilk from './PrecoSilk.jsx';
import ExecucaoLicitacao from './ExecucaoLicitacao.jsx';

const secoes = ['Decisão','Prazos','Habilitação','Preço e nota','Resultado','Execução','Histórico'];
const simNao={sim:'Sim',nao:'Não'};
const req={pendente:'Pendente',ok:'Atendido',dispensado:'Dispensado pelo edital',impede:'Impede participar'};
const perdas=['Preço','Prazo','Documentação','Capacidade','Especificação','Logística','Desclassificação','Inabilitação','Outro'];
const igual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const lista = v=>Object.entries(v).map(([id,nome])=><option key={id} value={id}>{nome}</option>);
const temErro = v=>typeof v==='number'?!Number.isFinite(v):!!(v&&typeof v==='object'&&Object.values(v).some(temErro));
const iniciar = item => ({
  responsavel:item.responsavel||'', acompanhamento:{checklist:[],...item.acompanhamento},comando:obterComando(item),
});
function Decimal({valor,mudar,casas=4,obrigatorio=false}){
 const [raw,setRaw]=useState(()=>Number.isNaN(valor)?'Inválido':String(valor??'').replace('.',','));
 return <input type="text" inputMode="decimal" value={raw} required={obrigatorio} aria-invalid={Number.isNaN(valor)}
  placeholder="A informar" onChange={e=>{
    const t=e.target.value;setRaw(t);const v=lerDecimalSilk(t);
    mudar(!t.trim()?null:v!=null&&Number(v.toFixed(casas))===v?v:NaN);
  }}/>;
}
export function LinkSeguro({href,children}){
 const link=urlOficialSegura(href);
 return link?<a className="lc-link" href={link} target="_blank" rel="noreferrer noopener">{children} <ExternalLink size={13} aria-hidden="true"/></a>:null;
}
function resumoValor(v){
 if(v===null||v===undefined||v==='')return 'Sem preenchimento';
 return typeof v==='object'?JSON.stringify(v):String(v);
}
function comparar(original,local,remoto){
 const base=iniciar(original),atual=iniciar(remoto),novo=structuredClone(atual),divergencias=[];
 for(const secao of ['comando','acompanhamento','responsavel']){
   const get=x=>secao==='responsavel'?{responsavel:x.responsavel}:x[secao];
   const b=get(base),a=get(atual),r=get(local);
   for(const k of new Set([...Object.keys(b),...Object.keys(a),...Object.keys(r)])){
    if(k==='historico'||igual(b[k],r[k])||igual(a[k],r[k]))continue;
    if(!igual(a[k],b[k]))divergencias.push({secao,k,servidor:a[k],rascunho:r[k]});
    else if(secao==='responsavel')novo.responsavel=r[k];else novo[secao][k]=r[k];
   }
 }
 return {novo,divergencias};
}
export default function FichaComando({linha,itens,acervo,sessao,agora,cadastros,aoFechar,aoSalvar,aoDocumentos,aoEditar,secaoInicial=0}){
 const [base,setBase]=useState(linha.item),[r,setR]=useState(()=>iniciar(linha.item));
 const [aba,setAba]=useState(secaoInicial),[ocupado,setOcupado]=useState(false),[erro,setErro]=useState(''),[descartar,setDescartar]=useState(null);
 const [conflito,setConflito]=useState(null),[rev,setRev]=useState(0);
 const vivo=useRef(true),trava=useRef(false),topo=useRef(null);
 useEffect(()=>{vivo.current=true;return()=>{vivo.current=false}},[]);
 const c=r.comando,a=r.acompanhamento, alterada=!igual(r,iniciar(base)),hoje=agora.slice(0,10);
 const bloqueada=!!base.origemPesquisa&&!podeAbrir('calendario-empresa',sessao);
 const atualizar=patch=>setR(x=>({...x,comando:{...x.comando,...patch}}));
 const acompanhar=patch=>setR(x=>({...x,acompanhamento:{...x.acompanhamento,...patch}}));
 const sair=acao=>{if(trava.current)return;if(alterada){setDescartar(()=>acao);return}acao()};
 const trocar=i=>{setAba(i);topo.current?.closest('dialog')?.scrollTo(0,0)};
 const campo=(k,nome,tipo='text',opcoes=null)=>{
  const props={value:c[k]??'',onChange:e=>atualizar({[k]:k==='uf'?e.target.value.toUpperCase():e.target.value}),
   disabled:!!base.origemPesquisa?.[k]&&['item','processo','lote'].includes(k)};
  return <label key={k}><span>{nome}</span>{opcoes?<select {...props}><option value="">A confirmar</option>{lista(opcoes)}</select>:
   tipo==='area'?<textarea rows="3" maxLength={2000} {...props}/>:tipo==='valor'||tipo==='numero'||tipo==='inteiro'?
   <Decimal valor={c[k]} casas={tipo==='valor'?2:tipo==='inteiro'?0:4} mudar={v=>atualizar({[k]:v})}/>:
   <input type={tipo} maxLength={k==='uf'?2:tipo==='url'?4096:1000} {...props}/>}
   {tipo==='url'&&<LinkSeguro href={c[k]}>Abrir link</LinkSeguro>}</label>;
 };
 const seletor=(k,nome,o)=>campo(k,nome,'select',o);
 const enviar=async e=>{
  e.preventDefault();
  if(trava.current||bloqueada||conflito||!alterada)return;
  setErro('');
  if(temErro(r))return setErro('Há um número inválido. Revise os valores nos campos da ficha, do preço e das ordens.');
  if(base.origemPesquisa?.pendente&&!a.prazoAcao)return setErro('Informe a data da ação interna para manter o agendamento a conferir.');
  const aviso=erroPreparacao(a);
  if(aviso)return setErro(aviso);
  const comando={...c};delete comando.historico;
  const status=statusComando(c.etapa);
  const acompanhamento={...a,valorContratado:a.valorContratado??0};
  let esperado;
  try{
   esperado=validarComando(comando,base.comando,{status,statusAnterior:base.status,origemPesquisa:base.origemPesquisa,acompanhamento,autor:'',em:''});
  }catch(err){setErro(err.message);return}
  trava.current=true;setOcupado(true);
  try{
   const salvo=await salvarAtivo({id:base.id,nome:base.nome,tipo:'licitacao',responsavel:r.responsavel.trim(),status,acompanhamento,comando},base.atualizadoEm??'');
   if(!vivo.current)return;
   if(salvo?.id!==base.id||salvo.comando?.versao!==1||salvo.comando?.etapa!==comando.etapa||salvo.status!==status||
    Object.keys(esperado).some(k=>k!=='historico'&&!equivalentes(esperado[k],salvo.comando[k])))
     throw new Error('O servidor não confirmou todos os campos desta versão.');
   aoSalvar(salvo);
  }catch(err){
    if(!vivo.current)return;
    const incerto=!err.status||err.status===409||err.status>=500;
    if(incerto)setConflito({});
    setErro((err.message||'Não foi possível salvar.')+(incerto?' Seu rascunho foi mantido. Releia a ficha antes de tentar de novo.':''));
  }finally{if(vivo.current){trava.current=false;setOcupado(false)}}
 };
 async function reler(){
  if(trava.current)return;
  trava.current=true;setOcupado(true);
  try{
   const atual=(await listarAtivos()).find(x=>x.tipo==='licitacao'&&x.id===base.id);
   if(!vivo.current)return;
   if(!atual)throw new Error('Ficha indisponível. A edição não será reenviada.');
   const {novo,divergencias}=comparar(base,r,atual);
   setConflito({atual,novo,divergencias,escolhas:{}});
   setErro('');
  }catch(e){if(vivo.current)setErro(e.message)}
  finally{if(vivo.current){trava.current=false;setOcupado(false)}}
 }
 function conciliar(){
  const {novo,atual,divergencias,escolhas}=conflito;
  const final=structuredClone(novo);
  divergencias.forEach(({secao,k,rascunho},i)=>{
   if(escolhas[i]!=='local')return;
   if(secao==='responsavel')final.responsavel=rascunho;else final[secao][k]=rascunho;
  });
  setBase(atual);setR(final);setRev(x=>x+1);setConflito(null);setErro('');
  if(igual(final,iniciar(atual)))aoSalvar(atual,'A versão lida já contém as alterações selecionadas.');
 }
 const checks=a.checklist||[];
 const alteraCheck=(i,patch)=>acompanhar({checklist:checks.map((v,n)=>n===i?{...v,...patch}:v)});
 const delta=diferencaPublicada(c);
 const ordemDados=itens.map(x=>x.id===base.id?base:x);
 const provisoria=aba===3?montarCarteira(ordemDados.map(x=>x.id===base.id?{...base,...r,status:statusComando(c.etapa)}:x),{agora,cadastros,acervo}).find(l=>l.item.id===base.id):null;
 const alertaDoc=linha.doc.alerta||'Requisitos vinculados conferidos na última leitura.';
 return <JanelaFormulario classe="lc-drawer" titulo={base.nome} ocupado={ocupado} aoFechar={()=>sair(aoFechar)} consulta>
  <div ref={topo} className="lc-context">{linha.orgao} · {c.processo||'Identificar processo'} · {c.item?'Item '+c.item:c.lote?'Lote '+c.lote:'Definir recorte'}</div>
  <nav className="lc-subnav" aria-label="Seções da ficha">{secoes.map((s,i)=><button type="button" key={s} aria-pressed={aba===i} onClick={()=>trocar(i)}>{s}</button>)}</nav>
  {bloqueada&&<p className="lc-warn">Consulta em leitura. A edição desta ficha vinculada requer acesso ao Calendário da empresa.</p>}
  {erro&&<p role="alert" className="lc-error">{erro}</p>}
  {conflito&&<section className="lc-box">
   {!conflito.atual?<button type="button" className="lc-btn" disabled={ocupado} onClick={reler}>Reler e comparar</button>:<>
    <h3>Revisão da versão atual</h3><p>Campos sem conflito preservam as edições das duas versões. Revise os campos alterados pelos dois lados.</p>
    {conflito.divergencias.map(({k,servidor,rascunho},i)=><label key={k+i}>{k}
     <small>No servidor · {resumoValor(servidor)}</small><small>Seu rascunho · {resumoValor(rascunho)}</small>
     <select value={conflito.escolhas[i]||''} onChange={e=>setConflito({...conflito,escolhas:{...conflito.escolhas,[i]:e.target.value}})}>
     <option value="">Escolha uma versão</option><option value="local">Usar rascunho</option><option value="atual">Manter servidor</option></select></label>)}
    <button type="button" className="lc-btn" onClick={conciliar} disabled={conflito.divergencias.some((_,i)=>!conflito.escolhas[i])}>Reunir alterações para revisar</button>
   </>}
  </section>}
  <form onSubmit={enviar}>
   <fieldset key={rev} disabled={ocupado||bloqueada||!!conflito||!!descartar}>
    {aba===0&&<>
     <h3>Quem vai fazer o quê</h3>
     <div className="lc-grid">
      <label>Etapa<select value={c.etapa} onChange={e=>atualizar({etapa:e.target.value})}>{lista(ETAPAS)}</select></label>
      <label>Responsável<input value={r.responsavel} maxLength={160} onChange={e=>setR({...r,responsavel:e.target.value})}/></label>
      <label>Prazo da ação interna<input type="date" value={a.prazoAcao||''} onChange={e=>acompanhar({prazoAcao:e.target.value})}/></label>
      <label className="lc-wide">Próxima ação<input maxLength={500} value={a.proximaAcao||''} onChange={e=>acompanhar({proximaAcao:e.target.value})}/></label>
      <label className="lc-wide">Decisão e justificativa<textarea rows="2" value={a.decisao||''} maxLength={2000} onChange={e=>acompanhar({decisao:e.target.value})}/></label>
     </div>
     <h3>Escopo que a Impresilk pode atender</h3>
     <div className="lc-grid">
      {campo('processo','Processo')}{campo('item','Item')}{campo('lote','Lote')}{campo('codigoItem','Código da planilha')}
      {seletor('natureza','Participação',{disputa:'Disputa de preço',credenciamento:'Credenciamento'})}
      {seletor('criterio','Critério',{unitario:'Preço por item',lote:'Por lote',global:'Preço global',desconto:'Desconto',outro:'Outro'})}
      {campo('produto','Produto ou serviço')}{campo('material','Material')}{campo('espessura','Espessura')}{campo('acabamento','Acabamento')}
      {seletor('instalacao','Inclui instalação?',simNao)}{campo('quantidade','Quantidade de referência','numero')}
      {campo('totalPublicado','Total publicado do item (R$)','numero')}{campo('municipio','Município de execução')}{campo('uf','UF')}
      {campo('distanciaKm','Distância por trecho (km)','numero')}{campo('diasEntrega','Entrega em dias','inteiro')}{campo('prazoPagamento','Condição de pagamento')}
      {campo('dataBase','Data de captação','date')}{campo('fonteEdital','Edital atualizado','url')}{campo('portalUrl','Sala de participação','url')}
      {campo('driveUrl','Pasta no Drive','url')}
     </div>
     {!!delta&&<p className="lc-error">Diferença de {reais(Math.abs(delta))} entre o total publicado e a quantidade × referência. Fora da soma automática.</p>}
     <p className="lc-muted">Registre uma ficha por item ou pelo lote indivisível. Use o valor do recorte. A estimativa geral do edital fica no cadastro original.</p>
     <button type="button" className="lc-btn" onClick={()=>sair(()=>aoEditar(base))}>Editar dados originais e anexos</button>
    </>}
    {aba===1&&<>
      <h3>Calendário do processo · Brasília</h3><p className="lc-muted">Confira o aviso e a sala. As datas abaixo alimentam os alertas internos desta ficha. O agendamento original continua em {dataBR(base.validade)} {base.hora||''}.</p>
      <div className="lc-grid">{Object.entries(DATAS).map(([k,l])=>campo(k,l,'datetime-local'))}
       {campo('retificacaoEm','Última retificação','datetime-local')}{campo('conferidoEm','Edital conferido em','datetime-local')}
      </div>
      <h3>Comprovante de envio</h3><div className="lc-grid">{campo('envioEm','Enviado em','datetime-local')}{campo('protocolo','Protocolo')}{campo('comprovanteUrl','Link do comprovante','url')}</div>
      <p className="lc-muted">O envio é feito na sala oficial. Este registro documenta o que a equipe já fez.</p>
    </>}
    {aba===2&&<>
     <h3>Portal, documentos e capacidade</h3>
     <div className="lc-note"><FolderOpen size={19}/><span>{alertaDoc}</span>{aoDocumentos&&<button type="button" className="lc-btn" onClick={()=>sair(()=>aoDocumentos(base.id))}>Ver kit do edital</button>}</div>
     <div className="lc-grid">
      <label>Cadastro do portal<select value={c.cadastroId||''} onChange={e=>atualizar({cadastroId:e.target.value})}><option value="">A vincular</option>
       {c.cadastroId&&!cadastros?.some(p=>p.id===c.cadastroId)&&<option value={c.cadastroId}>Vínculo indisponível</option>}
       {cadastros?.map(p=><option key={p.id} value={p.id}>{p.nome} · {p.situacao}</option>)}</select></label>
      {seletor('habilitacao','Habilitação',{pendente:'Em análise',apta:'Apta',impedida:'Impedida'})}{campo('habilitacaoConfirmadaEm','Habilitação conferida em','date')}
      {seletor('loteCompleto','Exige o lote inteiro?',simNao)}{seletor('coberturaLote','Atende todo o lote?',{pendente:'A verificar',ok:'Sim',impede:'Não'})}
      {seletor('exclusividade','Enquadramento e preferência',req)}{seletor('atestado','Atestado técnico',req)}{seletor('visita','Visita ou medição',req)}
      {seletor('amostra','Amostra',req)}{seletor('garantiaExigida','Garantia',req)}
      {campo('distribuicao','Distribuição das ordens','area')}{campo('impedimento','Impedimento em aberto','area')}{campo('observacoes','Riscos e observações','area')}
     </div>
     <h3>Checklist de preparação</h3>
     {checks.map((x,i)=><div className="lc-check" key={x.id||i}><input aria-label={'Concluído '+(i+1)} type="checkbox" checked={!!x.feito} onChange={e=>alteraCheck(i,{feito:e.target.checked})}/>
      <input aria-label={'Tarefa '+(i+1)} value={x.texto} maxLength="300" onChange={e=>alteraCheck(i,{texto:e.target.value})}/>
      <button type="button" className="lc-btn" aria-label={'Remover tarefa '+(i+1)} onClick={()=>acompanhar({checklist:checks.filter((_,n)=>n!==i)})}><Trash2 size={16}/></button></div>)}
     <button type="button" className="lc-btn" disabled={checks.length>=30} onClick={()=>acompanhar({checklist:[...checks,{id:crypto.randomUUID(),texto:'',feito:false}]})}><Plus size={16}/> Adicionar requisito</button>
    </>}
    {aba===3&&<PrecoSilk comando={c} onChange={atualizar} bloqueios={provisoria?.restricoes||[]}/>}
    {aba===4&&<>
     <h3>Desfecho do item ou lote</h3>
     <div className="lc-grid">
      {seletor('situacaoResultado','Evidência',{preliminar:'Preliminar',homologado:'Homologado',anulado:'Anulado'})}
      {campo('resultadoEm','Data do resultado','date')}{campo('fonteResultado','Fonte do resultado','url')}
      {campo('vencedor','Vencedor publicado')}{campo('cnpjVencedor','CNPJ do vencedor')}{campo('colocacao','Nossa posição','inteiro')}
      {campo('precoOfertado','Nossa oferta unitária (R$)','numero')}{campo('precoVencedor','Preço vencedor unitário (R$)','numero')}
      {campo('valorVencedor','Total homologado do recorte (R$)','valor')}
      {seletor('motivoPerda','Motivo da perda',Object.fromEntries([...perdas,...(c.motivoPerda?[c.motivoPerda]:[])].map(x=>[x,x])))}
      {campo('licao','O que fazer diferente','area')}
      <label>Resumo do resultado<textarea maxLength="2000" value={a.resultado||''} onChange={e=>acompanhar({resultado:e.target.value})}/></label>
     </div><p className="lc-muted">Atualize também a etapa em Decisão. A taxa considera somente disputas com desfecho homologado, data, fonte e identificação do item ou lote.</p>
    </>}
    {aba===5&&<>
      <h3>Instrumento e vigência</h3>
      <div className="lc-grid">{seletor('tipoContrato','Instrumento',{ata:'Ata de registro de preços',contrato:'Contrato',empenho:'Empenho'})}{campo('contrato','Número do instrumento')}{campo('inicio','Início','date')}{campo('fim','Fim da vigência','date')}{campo('valorAta','Teto registrado em ata (R$)','valor')}
       <label>Total contratado neste recorte (R$)<Decimal valor={a.valorContratado??null} casas={2} mudar={v=>acompanhar({valorContratado:v})}/></label>
      </div><p className="lc-muted">O teto da ata é potencial. Informe como contratado apenas o valor formalizado. Instrumentos compartilhados exigem rateio.</p>
      <ExecucaoLicitacao item={base} comando={c} onChange={atualizar} sessao={sessao} hoje={hoje} itens={ordemDados}/>
    </>}
    {aba===6&&<>
      <h3>Mudanças de etapa</h3>{!(c.historico?.length)&&<p className="lc-empty">Ainda não houve mudança de etapa registrada nesta versão.</p>}
      {[...(c.historico||[])].reverse().map((x,i)=><article className="lc-box" key={i}><strong>{ETAPAS[x.de]||'Início'} → {ETAPAS[x.para]}</strong><p>{x.autor} · {new Date(x.em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} BRT</p></article>)}
    </>}
   </fieldset>
   <footer className="lc-footer">
     {descartar?<><strong>Descartar as alterações desta ficha?</strong><button type="button" className="lc-btn" onClick={()=>setDescartar(null)}>Continuar editando</button><button type="button" className="lc-btn" onClick={descartar}>Descartar</button></>:<>
      <span>{alterada?'Rascunho em edição':'Registro interno'} · sem envio externo</span>
      <button className="lc-btn" type="button" disabled={ocupado} onClick={()=>sair(aoFechar)}>Fechar</button>
      {!bloqueada&&<button className="lc-btn lc-primary" type="submit" disabled={!alterada||!!conflito||ocupado}>{ocupado?<Check size={16}/>:<Save size={16}/>} {ocupado?'Aguarde…':'Salvar ficha'}</button>}
     </>}
   </footer>
  </form>
 </JanelaFormulario>;
}
function equivalentes(a,b){
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equivalentes(a[k],b[k]));
}
