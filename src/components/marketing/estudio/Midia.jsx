import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Plus,ArrowUpRight,ShieldCheck,Search} from 'lucide-react';
import {useFontesMarketing} from '../dados/useFontesMarketing.js';
import DadosGoogleAds from '../dados/DadosGoogleAds.jsx';
import {ligacoesNaAba} from '../../../lib/calc/marketing-dados-canal.js';
import {linhaDaConexao} from '../../../lib/calc/marketing-conexoes.js';
import {reais,numero,dataCurta,mesRotulo} from './base.js';

const destinos=[
 ['Fachadas','acm para fachada','Frente, lateral e cidade','Fachada em ACM em Montes Claros','Envie fotos da sua loja. Confira o que entra no painel, nas letras e na instalação.'],
 ['Letras','letras para fachada externa','Marca, tamanho, foto e luz','Letras-caixa para sua fachada','Mostre o local e a sua marca. A equipe avalia tamanho, iluminação e montagem.'],
 ['Portas','porta pivotante em ACM','Vão, abertura e piso'],['Placas e totens','placa de loja com LED','Ponto de instalação e visibilidade'],
 ['Impressão','lona para fachada comercial','Área, iluminação e estrutura'],['Veículos','adesivação de veículos','Modelo, ano e quantidade'],
 ['DTF UV','personalização de kits','Item, prazo e quantidade'],['Eventos','comunicação para estande','Planta, área útil e datas']
];
const status={sugestao:'Sugestão',revisar:'Em revisão',aprovada:'Aprovada internamente',arquivar:'Arquivada'};
const retorno=n=>n==null?'Sem medição':numero(n)+'×';

function Propostas({dados,mes,gestao,editar,ocupado,salvar}){
 const [item,set]=useState(null);
 const itens=dados.recomendacoes.filter(r=>r.mes===mes);
 const abrir=(titulo='')=>set({id:crypto.randomUUID(),mes,titulo,prazo:'',status:'sugestao',risco:'',evidencia:'',responsavel:'',resultado:''});
 const fixo=!gestao&&itens.some(i=>i.id===item?.id&&i.status==='aprovada');
 async function enviar(e){
   e.preventDefault();
   const lista=dados.recomendacoes.filter(i=>i.id!==item.id);
   if(await salvar({recomendacoes:[...lista,item]})) set(null);
 }
 return <div className="mk-box mk-list">
  <div className="mk-split"><div><h3 className="mk-title">Decisões de mídia</h3><p className="mk-muted">Aprovar uma proposta registra a decisão interna. A conta de anúncios permanece intacta.</p></div>
   {editar&&!item&&<button className="mk-primary" onClick={()=>abrir()}><Plus size={16}/>Nova proposta</button>}</div>
  {!item&&itens.map(i=><button key={i.id} className="mk-project" onClick={()=>set(i)}><strong>{i.titulo}</strong><span>{i.responsavel}<small>{dataCurta(i.prazo)}</small></span><span className="mk-tag">{status[i.status]}</span><ArrowUpRight size={15}/></button>)}
  {!item&&!itens.length&&<p className="mk-muted">Nenhuma decisão registrada no mês. Investigue volume e intenção antes de sugerir mudanças.</p>}
  {item&&<form className="mk-list" onSubmit={enviar}>
    <fieldset disabled={fixo||!editar||ocupado} className="mk-fields">
    {Object.entries({titulo:'O que testar',evidencia:'Evidência, período e volume',risco:'Risco e efeito esperado',responsavel:'Quem vai revisar',prazo:'Data de revisão',resultado:'Resultado observado'}).map(([k,l])=><label key={k}>{l}
     <input type={k==='prazo'?'date':'text'} maxLength={500} value={item[k]} required={k!=='resultado'} onChange={e=>set({...item,[k]:e.target.value})}/></label>)}
    <label>Decisão<select value={item.status} onChange={e=>set({...item,status:e.target.value})}>{Object.entries(status).map(([k,l])=><option disabled={!gestao&&k==='aprovada'} key={k} value={k}>{l}</option>)}</select></label>
    </fieldset>
    <div className="mk-row">{editar&&!fixo&&<button className="mk-primary" disabled={ocupado}>Salvar proposta</button>}<button className="mk-quiet" type="button" onClick={()=>set(null)}>Fechar</button></div>
  </form>}
  <details><summary>Plano de pesquisa e páginas de destino</summary><div className="mk-list">
   <p>Comece avaliando fachadas e letras-caixa em grupos separados. Diferencie onde a pessoa pesquisou da cidade da instalação. Vagas, cursos e material avulso exigem revisão antes de qualquer exclusão.</p>
   <div className="mk-duo">{destinos.slice(0,2).map(d=><article key={d[0]} className="mk-box mk-list"><span className="mk-muted">Sugestão de anúncio</span><strong>{d[3]}</strong><p>{d[4]}</p>
    {editar&&!item&&<button className="mk-quiet" onClick={()=>abrir('Avaliar grupo de pesquisa · '+d[0])}>Preparar proposta</button>}</article>)}</div>
   <div className="mk-scroll"><table><thead><tr><th>Destino</th><th>Busca a investigar</th><th>O que solicitar</th></tr></thead>
    <tbody>{destinos.map(([nome,intencao,info],i)=><tr key={nome}><th><a target="_blank" rel="noreferrer" href={'https://impresilk.com.br/?page_id='+(237+i)}>{nome} ↗</a></th><td>{intencao}</td><td>{info}</td></tr>)}</tbody></table></div>
  </div></details>
 </div>;
}
function Falha({erro,recarregar,carregando}){
 return erro?<p className="mk-notice" role="alert">Última leitura sem confirmação. {erro} <button className="mk-quiet" onClick={recarregar}>Tentar novamente</button></p>:carregando?<p role="status">Consultando a última coleta…</p>:null;
}
export function Ads(props){
 const {mes,k,base,dados,hoje,gestao,painel,navegar,previa}=props;
 const [campanha,filtrar]=useState('');
 const fonte=useFontesMarketing({fontes:['google_ads']});
 const l=fonte.retrato?ligacoesNaAba('site',fonte.retrato.porFonte).find(x=>x.fonte==='google_ads'):null;
 const verba=dados.planos[mes]?.verba;
 const manuais=painel.acoes.filter(a=>a.prazo?.startsWith(mes)&&a.investimento!=null);
 const despesa=manuais.length?manuais.reduce((s,x)=>s+(Number(x.investimento)||0),0):null;
 const ads=k?.linhas.find(x=>x.canal==='google_ads');
 const campanhas=[...new Set((base?.gastosCampanhas||[]).filter(x=>x.data?.startsWith(mes)).map(x=>x.campanhaAdsId))];
 const gastos=((campanha?base?.gastosCampanhas:base?.gastos)||[]).filter(x=>x.canal==='google_ads'&&x.data?.startsWith(mes)&&x.data<=k.ate&&(!campanha||x.campanhaAdsId===campanha)).sort((a,b)=>a.data.localeCompare(b.data));
 const dias=new Date(Date.UTC(+mes.slice(0,4),+mes.slice(-2),0)).getUTCDate();
 const projecao=ads?.comparavel&&k.ate>=mes+'-01'&&Number(k.ate.slice(-2))<dias?k.gasto*dias/Number(k.ate.slice(-2)):null;
 return <div className="mk-list">
  <div className="mk-split"><h2 className="mk-title">Google Ads · {mesRotulo(mes)}</h2><span className="mk-tag"><ShieldCheck size={15}/> Somente leitura da conta</span></div>
  {k&&<><div className="mk-kpis">{[['Custo da mídia',reais(k.gasto),'Somente Google Ads'],['Pedidos qualificados',numero(ads?.qualificadosCoorte),'Captados no mês'],['Custo por orçamento',reais(k.custo),'Por primeiro envio'],['Retorno atribuído',retorno(k.roas),'Venda líquida / gasto']].map(([t,v,s])=><div className="mk-kpi" key={t}><span>{t}</span><strong>{v}</strong><small>{s}</small></div>)}</div>
   <div className="mk-duo">
    <section className="mk-box mk-list"><h3 className="mk-title">Investimento da conta</h3>
    {[[gestao?'Verba mensal aprovada':'Verba restrita',gestao?verba:null],['Gasto observado',k.gasto],['Despesas manuais por prazo',despesa],['Projeção linear de fechamento',projecao]].map(([t,v])=><div className="mk-split" key={t}><span>{t}</span><strong>{v==null?'—':reais(v)}</strong></div>)}
    <small>Projeção pela média diária apenas em mês aberto com cobertura. Despesas internas e valores do GA4 ficam fora da conta da mídia.</small></section>
    <section className="mk-box mk-list"><h3 className="mk-title">Da impressão à venda</h3>
     {[['Impressões',ads?.impressoes],['Cliques',ads?.cliques],['Conversas recebidas',ads?.conversas],['Pedidos aceitos',ads?.pedidos],['O.S. aprovadas no mês',ads?.vendas]].map(([t,v])=><div className="mk-split" key={t}><span>{t}</span><b>{numero(v)}</b></div>)}
     <button className="mk-quiet" onClick={()=>navegar('resultados','google_ads')}>Conferir origem e vendas <ArrowUpRight size={15}/></button>
    </section>
   </div>
   {!ads?.comparavel&&<p className="mk-notice">Cobertura do custo a conferir. Indicadores que dependem de uma base comparável ficam indisponíveis.</p>}
   <details className="mk-box"><summary>Gasto diário · {gastos.length} registros</summary>
    <div className="mk-list"><small>Até {dataCurta(k.ate)}. Dias ausentes ficam sem medição. Campanhas com gasto permanecem mesmo se encerradas.</small>
    {!!campanhas.length&&<label>Campanha por ID<select value={campanha} onChange={e=>filtrar(e.target.value)}><option value="">Conta inteira</option>{campanhas.map(id=><option key={id}>{id}</option>)}</select></label>}
    <div className="mk-scroll"><table><thead><tr><th>Dia</th><th>Gasto</th><th>Impressões</th><th>Cliques</th></tr></thead><tbody>{gastos.map((r,i)=><tr key={i}><th>{dataCurta(r.data)}</th><td>{reais(r.valor)}</td><td>{numero(r.impressoes)}</td><td>{numero(r.cliques)}</td></tr>)}</tbody></table></div></div>
   </details></>}
  <Propostas {...props}/>
  <section className="mk-box mk-list"><h3 className="mk-title mk-row"><Search size={16}/> Campanhas, anúncios e termos de busca</h3>
   <p className="mk-muted">A coleta abaixo usa o período indicado na própria fonte. Local da busca, dispositivo e destino dependem do detalhamento disponível. {previa?'Amostra isolada, sem consulta à conta.':''}</p>
   <Falha {...fonte}/>{l?<DadosGoogleAds ligacao={l} hoje={hoje}/>:<p>Sem detalhamento da conta.</p>}
   <div className="mk-row"><Link to="/marketing?v=site&sub=dados" className="mk-quiet">Conferir Site e GA4</Link><Link className="mk-quiet" to="/marketing?v=facebook&sub=dados">Meta Ads</Link><button className="mk-quiet" onClick={()=>navegar('conexoes')}>Ver conexões</button></div>
  </section>
 </div>;
}

export function Conexoes({hoje,painel,gestao,previa,base}){
 const fonte=useFontesMarketing({leve:true});
 const lista=(fonte.retrato?.lista||[]).map(f=>linhaDaConexao(f,painel.papel,hoje)).filter(Boolean);
 return <div className="mk-list"><div className="mk-split"><h2 className="mk-title">Conexões da Impresilk</h2><span className="mk-tag">{previa?'Ambiente de revisão':'Leitura dos canais'}</span></div>
  <div className="mk-box mk-list"><p>Confira a identidade de cada conta e a última leitura válida. A leitura de métricas não concede autorização para publicar, responder ou investir.</p>
   <div className="mk-scroll"><table><thead><tr><th>Capacidade</th><th>Como funciona nesta versão</th></tr></thead><tbody>
    <tr><th>Comercial e O.S.</th><td>{base?'Leitura da carteira e conciliação interna':'Carteira indisponível para esta sessão'}</td></tr>
    <tr><th>Instagram e Facebook</th><td>Foto, carrossel e vídeo com comprovação por rede</td></tr>
    <tr><th>Comentários e mensagens</th><td>Registro manual e encaminhamento interno</td></tr>
    <tr><th>Mídia paga</th><td>Leitura e propostas internas, sem alterações nas contas</td></tr>
    <tr><th>Conversões externas</th><td>Envio desativado</td></tr>
   </tbody></table></div>
  </div>
  <Falha {...fonte}/><div className="mk-duo">{lista.map(i=><div key={i.fonte} className="mk-box mk-list">
   <div className="mk-split"><h3 className="mk-title">{i.nome}</h3><span className="mk-tag">{i.situacao.rotulo}</span></div>
   {gestao&&<strong>{i.conta||'Conta a confirmar'}</strong>}<p>{i.coleta||'Sem coleta confirmada'}</p>
   <p className="mk-muted">{i.detalhe||i.situacao.texto}</p>
   {i.partes.lista.map((p,j)=><small key={j}>{[p.rotulo,p.motivo].filter(Boolean).join(' · ')}</small>)}
   {gestao&&<Link to={'/configuracoes?secao=marketing&fonte='+encodeURIComponent(i.fonte)} className="mk-quiet">Conferir conexão <ArrowUpRight size={14}/></Link>}
  </div>)}</div>
  {!lista.length&&!fonte.carregando&&<p className="mk-notice">Nenhuma fonte disponível nesta leitura. Verifique a configuração com a gestão.</p>}
 </div>;
}
