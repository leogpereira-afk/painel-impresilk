import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {
  Activity,AlertCircle,AlertTriangle,ArrowUpRight,Check,ChevronDown,ChevronRight,
  CircleCheck,Cloud,Database,DatabaseBackup,HardDrive,History,Monitor,RefreshCw,Settings2
} from 'lucide-react';
import {CabecalhoDaArea,IconeDoSistema} from '../components/AreaSistemas.jsx';
import {useApp} from '../config/store.jsx';
import {ehDirecao} from '../lib/sessao.js';
import {nomeCompletoSis,ENDERECO_DIRETO} from '../lib/sistemas.js';
import {quandoBR,quandoCurto} from '../lib/backup-situacao.mjs';
import {consultarMedicao} from '../services/armazenamento.js';
import {
  PADRAO,INDISPONIVEL,bytes,numero,percentual,nivel,limitesValidos,medirAparelho,
  desempenhoLocal,reunirSituacao,porSistema,tendencia
} from '../lib/armazenamento.js';
import './armazenamento.css';

const abas=[['salvamentos','Salvamentos',Cloud],['espaco','Espaço e histórico',Database],['copias','Backups',DatabaseBackup],['desempenho','Desempenho',Activity]];
const tabelas={
  painel_ordens:'Ordens de serviço',diario_material_partes:'Materiais do Diário',
  painel_cache:'Cache do Painel',pcp_demandas:'Demandas do PCP',registros:'Registros do RH'
};
const categorias={pdf:'PDF',imagem:'Imagens',video:'Vídeos',outros:'Outros anexos'};
const sistemas=id=>id==='outros'?'Outros no projeto':nomeCompletoSis(id);
const pct=v=>v==null?INDISPONIVEL:numero(v)+'%';
const horario=v=>quandoBR(v)||INDISPONIVEL;
const ms=n=>n==null?INDISPONIVEL:numero(n)+' ms';
const tempo=v=>v?horario(new Date(v).toISOString()):INDISPONIVEL;
const plural=(n,um,outro)=>numero(n)+' '+(n===1?um:outro);
const lerPreferencias=chave=>{
  try{const v=JSON.parse(localStorage.getItem(chave));if(limitesValidos(v))return v}catch{/* Somente nesta aba. */}
  return PADRAO;
};

function Barra({valor,tom='normal'}){
  if(valor==null)return null;
  return <div aria-hidden="true" className={'arm-barra arm-'+tom}><i style={{width:Math.min(valor,100)+'%'}}/></div>;
}
function Selo({tom,children}){
  return <span className={'arm-selo arm-'+tom}>{children}</span>;
}
function Cartao({icone:Icone,nome,valor,nota,uso,tom,abrir}){
  return <button className={'arm-cartao arm-'+tom} type="button" onClick={abrir}>
    <span className="arm-cartao-nome"><Icone size={17} aria-hidden="true"/>{nome}<ChevronRight size={15} aria-hidden="true"/></span>
    <strong>{valor}</strong>
    <span className="arm-nota">{nota}</span>
    <Barra valor={uso} tom={tom}/>
  </button>;
}
function Limites({atuais,gravar}){
  const [a,setA]=useState(atuais.atencao),[c,setC]=useState(atuais.critico),[aviso,avisar]=useState('');
  return <details className="arm-limites">
    <summary><Settings2 size={16}/>Alertas</summary>
    <form onSubmit={e=>{
      e.preventDefault();
      const op={atencao:Number(a),critico:Number(c)};
      if(!limitesValidos(op)){avisar('Use valores de 1 a 100. A atenção precisa vir antes do nível crítico.');return}
      avisar(gravar(op)?'Alertas salvos neste navegador.':'Alertas aplicados apenas nesta aba.');
    }}>
      <strong>Ocupação do disco e do navegador</strong>
      <p>Os avisos aparecem nesta tela. Nenhum arquivo é apagado e nenhum plano é alterado.</p>
      <div><label>Atenção (%)<input type="number" min="1" max="99" required value={a} onChange={e=>{setA(e.target.value);avisar('')}}/></label>
      <label>Crítico (%)<input type="number" min="2" max="100" required value={c} onChange={e=>{setC(e.target.value);avisar('')}}/></label></div>
      <button className="arm-btn arm-primario">Aplicar limites</button>
      {aviso&&<p role="status">{aviso}</p>}
    </form>
  </details>;
}

function Linhas({itens}){
  return <dl className="arm-dl">{itens.map(([titulo,v])=><div key={titulo}><dt>{titulo}</dt><dd>{v??INDISPONIVEL}</dd></div>)}</dl>;
}
function TituloSistema({id,children}){
  return <span className="arm-sistema"><span className="arm-icone"><IconeDoSistema sistema={id} size={17}/></span>
    <span><strong>{sistemas(id)}</strong>{children}</span></span>;
}
function Registros({resumo,m,local,sync,tentar,conexao}){
  return <section className="arm-painel" aria-label="Situação dos salvamentos">
    <div className="arm-topo-painel"><div><h3>Salvamentos por sistema</h3><p>Abra uma linha para conferir a origem e o que fazer.</p></div>
      <Selo tom={conexao?'ok':'atencao'}>{conexao?'Com conexão':'Sem conexão'}</Selo></div>
    <div className="arm-grid arm-legenda" aria-hidden="true"><span>Sistema</span><span>Em fila local</span><span>Último registro no banco</span><span>Backup</span><span/></div>
    {resumo.itens.map(({id,copia,fila,erro,conflito,pendente})=>{
      const painel=id==='painel',momento=m.alteracoes?.[id];
      const aviso=conflito?'Conflito de edição':erro?'Falha ao salvar':painel&&sync.status==='salvando'?'Salvando':pendente?'Aguardando sincronização':'';
      const origem=fila?.reserva?'Fila reserva do PCP no IndexedDB':fila?.parcial?'Leitura parcial. A reserva do PCP não pôde ser verificada.':painel?'Regras gerais desta sessão':id==='dre'?'Fila da conta correspondente neste navegador':['pcp','compras','brief'].includes(id)?'Fila persistida deste navegador':'Fila privada do aplicativo';
      return <details className="arm-linha" key={id}>
        <summary className="arm-grid">
          <TituloSistema id={id}>{aviso&&<small className={erro||conflito?'arm-erro':'arm-atencao'}>{aviso}</small>}</TituloSistema>
          <span className="arm-fila"><small>Fila local</small>{fila?.quantidade==null?'Sem leitura':plural(fila.quantidade,'item','itens')}</span>
          <span className="arm-hora" title={horario(momento)}><small>Banco</small>{quandoCurto(momento)||INDISPONIVEL}</span>
          <Selo tom={copia.tom}>{copia.texto}</Selo><ChevronDown className="arm-seta" size={16} aria-hidden="true"/>
        </summary>
        <div className="arm-detalhe">
          <Linhas itens={[
            ['Origem da fila',origem],['Última alteração observada',horario(momento)],
            ['Última cópia válida',horario(copia.valida)],
            ['Edição pendente mais antiga',fila?.maisAntiga?tempo(fila.maisAntiga):fila?.quantidade===0?'Sem item nesta fila':INDISPONIVEL],
            ['Conflitos identificados',fila?.conflitos==null?INDISPONIVEL:numero(fila.conflitos)],
            [painel?'Configuração confirmada nesta sessão':'Sincronização deste navegador',tempo(painel?sync.confirmadoEm:local.sync?.[id])]
          ]}/>
          {painel&&<p>As edições do Diário e os e-mails ainda abertos ficam no editor. Consulte os rascunhos na própria caixa de e-mail.</p>}
          {aviso&&<p role="status">{painel?'Mantenha a aba aberta e confira a edição nas configurações.':'Abra o sistema neste aparelho com a conta responsável e confira a fila antes de reenviar.'}</p>}
          {painel?<div className="arm-acoes">
            {erro&&!conflito&&<button type="button" className="arm-btn arm-primario" onClick={tentar}>Tentar salvar de novo</button>}
            <Link to="/configuracoes" className="arm-link">Conferir configurações<ChevronRight size={15}/></Link>
          </div>:ENDERECO_DIRETO[id]&&<a className="arm-link" href={ENDERECO_DIRETO[id]} target="_blank" rel="noopener noreferrer">Abrir {sistemas(id)}<ArrowUpRight size={15}/></a>}
        </div>
      </details>;
    })}
    <div className="arm-rodape">
      <p>O horário do banco mostra a alteração mais recente na tabela de registros. Para confirmar um envio específico, confira o item no sistema de origem.</p>
      <p>As filas locais são parciais. Outras abas, aparelhos ou perfis podem ter edições pendentes. “Sem leitura” indica que esta tela não consegue contar os itens.</p>
    </div>
  </section>;
}
function Variacao({m,campo,dias,sistema}){
  const t=tendencia(m,dias,campo,sistema);
  if(!t)return <span>{dias} dias · Sem histórico suficiente</span>;
  return <span title={t.dia+' · '+bytes(t.anterior)+' para '+bytes(t.atual)}>{dias} dias · {t.diferenca>0?'+':t.diferenca<0?'−':''}{bytes(Math.abs(t.diferenca))}
    {t.percentual!=null?' ('+pct(Math.abs(t.percentual))+ (t.diferenca<0?' a menos':t.diferenca>0?' a mais':'')+')':''}</span>;
}
function Composicao({m,modo}){
  const banco=modo==='banco',linhas=porSistema(banco?m.tabelas:m.objetos);
  const total=banco?m.bancoBytes:m.arquivosBytes;
  return <section className="arm-painel">
    <div className="arm-topo-painel"><div><h3>{banco?'Banco de dados':'Arquivos na nuvem'}</h3><p>{banco?'Projeto compartilhado · PostgreSQL':'Objetos ativos · Supabase Storage'}</p></div><strong>{bytes(total)}</strong></div>
    <div className="arm-chips">{[7,30].map(d=><Variacao key={d} m={m} campo={modo} dias={d}/>)}</div>
    {linhas.map(({id,total:uso,quantidade,indices,maior,itens})=>{
      const fracao=percentual(uso,total);
      return <details className="arm-linha" key={id}>
        <summary className="arm-comp">
          <strong>{sistemas(id)}</strong><span>{bytes(uso)}</span>
          <ChevronDown className="arm-seta" size={15}/><Barra valor={fracao}/>
          <small>{plural(quantidade,banco?'tabela':'arquivo',banco?'tabelas':'arquivos')}{fracao==null?'':' · '+pct(fracao)}{banco?' · índices '+bytes(indices):maior?' · maior '+bytes(maior):''}</small>
        </summary>
        <div className="arm-detalhe">
          {!banco&&<div className="arm-chips">{[7,30].map(d=><Variacao key={d} m={m} campo="arquivos" dias={d} sistema={id}/>)}</div>}
          {itens.map((item,i)=><div className="arm-par" key={i}>
            <span>{banco?(item.tabela?(tabelas[item.tabela]||'Registros'):'Demais tabelas'):
              (item.pasta||'Outras pastas')+(item.quantidade?' · '+categorias[item.tipo]:'')}
              <small>{banco?(item.tabela||plural(item.quantidade,'tabela','tabelas'))+' · índices '+bytes(item.indices):
                plural(item.quantidade,'arquivo ativo','arquivos ativos')+(item.maior?' · maior '+bytes(item.maior):'')}</small>
            </span><strong>{item.sem_medida?INDISPONIVEL:bytes(item.bytes)}</strong>
          </div>)}
        </div>
      </details>;
    })}
    <div className="arm-rodape"><p>{banco?'As tabelas públicas incluem seus índices. Outros esquemas e estruturas internas também ocupam espaço no banco.':'Versões anteriores e exclusões ficam fora do total de arquivos ativos. Os nomes de arquivos permanecem privados.'}</p></div>
  </section>;
}
function Espaco({m,local,registrar,ocupado}){
  const hoje=m.historico.find(x=>x.dia===m.dia);
  const disco=m.infra?.disco,plano=m.plano;
  const soma=k=>m.objetos.reduce((n,r)=>n+(r[k]||0),0);
  return <>
    <section className="arm-painel">
      <div className="arm-topo-painel"><div><h3>Histórico de uso</h3>
        <p>{hoje?'Medição registrada em '+horario(hoje.coletado_em)+'.':'Registre o total de hoje para comparar com os próximos períodos.'} Uma amostra por dia, no horário de Brasília.</p>
      </div><button type="button" className="arm-btn" onClick={registrar} disabled={!!hoje||ocupado}>
          {hoje?<Check size={16}/>:<History size={16}/>}{hoje?'Registrado hoje':'Registrar medição'}</button></div>
      {!!m.historico.length&&<details className="arm-linha"><summary className="arm-simples">Datas de referência<ChevronDown className="arm-seta" size={16}/></summary>
        <div className="arm-detalhe">{m.historico.map(h=><div key={h.dia} className="arm-par"><span>{horario(h.coletado_em)}</span><span>Banco {bytes(h.banco_bytes)} · Arquivos {bytes(h.arquivos_bytes)}</span></div>)}</div></details>}
    </section>
    <div className="arm-dupla"><Composicao m={m} modo="banco"/><Composicao m={m} modo="arquivos"/></div>
    <section className="arm-painel">
      <div className="arm-topo-painel"><div><h3>Disco do servidor</h3><p>O banco, os registros de transações e o sistema operacional compartilham este volume.</p></div></div>
      <Linhas itens={[['Espaço do volume',bytes(disco?.capacidade)],['Uso do disco',bytes(disco?.usado)],['Disponível',bytes(disco?.livre)],['Medição do Supabase',horario(m.infra?.coletadoEm)]]}/>
      <div className="arm-rodape"><p>O disco montado pode ter capacidade útil diferente da provisionada pelo provedor. Consulte o painel de infraestrutura para conferir o plano.</p></div>
    </section>
    <section className="arm-painel">
      <div className="arm-topo-painel"><div><h3>Franquia de arquivos da organização</h3><p>{plano?'Média de uso do ciclo · referência de '+horario(plano.coletadoEm):'Referência do plano indisponível para este ciclo.'}</p></div></div>
      {plano&&<Linhas itens={[['Franquia do ciclo',numero(plano.franquiaGB)+' GB'],['Média do ciclo',numero(plano.mediaGB)+' GB'],['Proporção da franquia',pct(percentual(plano.mediaGB,plano.franquiaGB))],['Margem na média',numero(Math.max(0,plano.franquiaGB-plano.mediaGB))+' GB']]}/>}
      <div className="arm-rodape">{plano&&<p>Ciclo de {plano.de.split('-').reverse().join('/')} a {plano.ate.split('-').reverse().join('/')}</p>}<p>A franquia é compartilhada entre os projetos. A cobrança considera o uso ao longo do ciclo. Este valor não representa espaço livre em disco.</p>
        <p>{plural(soma('versoes'),'versão anterior','versões anteriores')} · {bytes(soma('bytes_versoes'))} · {plural(soma('excluidos'),'marca de exclusão','marcas de exclusão')} · {plural(soma('sem_medida'),'objeto sem medida','objetos sem medida')}.</p>
      </div>
    </section>
    <section className="arm-painel">
      <div className="arm-topo-painel"><div><h3>Este aparelho</h3><p>Estimativa do navegador para o endereço compartilhado dos sistemas · {horario(local.coletadoEm)}</p></div></div>
      <Linhas itens={[['Uso do site',bytes(local.uso)],['Cota estimada',bytes(local.cota)],['Margem estimada',bytes(local.livre)],['Cache do site',bytes(local.cache)],['Bases locais (IndexedDB)',bytes(local.bases)],['Rascunhos do Layout',numero(local.pranchas)]]}/>
      <div className="arm-rodape"><p>O cache e as bases fazem parte do uso do site. A cota estimada pode mudar e não mede o espaço livre do computador. Preserve as cópias locais até confirmar os envios.</p></div>
    </section>
  </>;
}
function Copias({m,resumo}){
  return <section className="arm-painel">
    <div className="arm-topo-painel"><div><h3>Cópias por sistema</h3><p>Última tentativa e última cópia válida no histórico do Painel.</p></div>
      <Link className="arm-btn" to="/backups">Gerenciar backups<ChevronRight size={16}/></Link></div>
    {resumo.itens.map(({id,copia})=>{
      const b=m.backups?.[id];
      return <details key={id} className="arm-linha">
        <summary className="arm-resumo"><TituloSistema id={id}><small>Última válida · {horario(copia.valida)}</small></TituloSistema>
          <Selo tom={copia.tom}>{copia.texto}</Selo><ChevronDown className="arm-seta" size={16}/></summary>
        <div className="arm-detalhe"><Linhas itens={[
          ['Última tentativa',horario(b?.em)],['Última cópia válida',horario(copia.valida)],['Registros informados',numero(b?.registros)],
          ['Arquivos informados',numero(b?.arquivos)],['Coleções fora da cópia',numero(b?.fora)],['Tamanho da cópia',bytes(b?.bytes)],['Destino',b?'Repositório privado do Hub':INDISPONIVEL],
          ['Retenção confirmada',INDISPONIVEL],['Último teste de restauração',INDISPONIVEL]
        ]}/><p>Uma cópia concluída não comprova a recuperação de todos os anexos. Confira a cobertura em Backups.</p></div>
      </details>;
    })}
  </section>;
}
function Desempenho({m,leitura,sync}){
  const ram=m.infra?.ram;
  return <section className="arm-painel">
    <div className="arm-topo-painel"><div><h3>Desempenho desta aba</h3><p>Medições locais da última consulta. Os tempos variam com o dispositivo e a rede.</p></div></div>
    <Linhas itens={[['Primeiro conteúdo visível',ms(leitura.conteudo)],['Documento carregado',ms(leitura.abertura)],['Consulta da Central',ms(leitura.tempo)],['Tempo na função',ms(m.tempoMs)],
      ['Última gravação de regras',ms(sync.duracaoMs)],['Interação observada antes da consulta',ms(leitura.interacao)],['Respostas HTTP com erro nesta aba',numero(leitura.erros)],['Memória JavaScript estimada',bytes(leitura.memoria)],
      ['RAM usada no servidor',bytes(ram?.usado)],['RAM disponível no servidor',bytes(ram?.livre)],['RAM total no servidor',bytes(ram?.capacidade)]]}/>
    <div className="arm-rodape"><p>A memória JavaScript cobre apenas parte do uso do navegador. A RAM do servidor é uma medida independente. A interação considera eventos de pelo menos 16 ms. O navegador pode limitar as medições.</p></div>
  </section>;
}


function Visao({dados,sync,tentar,conexao,registrar,ocupado,limites,aba,ir}){
  const {m,local,leitura}=dados;
  const resumo=reunirSituacao(m,local,sync);
  const disco=m.infra?.disco;
  const usoDisco=percentual(disco?.usado,disco?.capacidade),usoAparelho=percentual(local.uso,local.cota);
  const emDia=resumo.itens.filter(i=>i.copia.tom==='ok').length;
  const alertas=[
    ['Disco do servidor',usoDisco],['Cota deste navegador',usoAparelho]
  ].filter(([,p])=>p!=null&&p>=limites.atencao);
  const falhas=resumo.falhas.filter(i=>i.erro||i.conflito).map(i=>sistemas(i.id)).join(', ');
  const copias=resumo.falhas.filter(i=>i.copia.tom==='erro').map(i=>sistemas(i.id)).join(', ');
  const nomes=resumo.avisos.map(i=>sistemas(i.id)).join(', ');
  const gravacoes=[sync.confirmadoEm,...Object.values(local.sync)].filter(Number.isFinite);
  const antiga=resumo.maisAntiga;
  const lista=useRef(null);
  function abrir(destino){
    ir(destino);
    lista.current?.focus({preventScroll:true});
    lista.current?.scrollIntoView({block:'start'});
  }
  return <>
    {m.exemplo&&<div className="arm-aviso arm-atencao">Prévia com dados fictícios</div>}
    <div className="arm-alertas" role="status">
      {falhas&&<button type="button" className="arm-aviso arm-erro" onClick={()=>abrir('salvamentos')}><AlertCircle size={17}/><span><strong>Falha ou conflito ao salvar</strong> · {falhas}</span><ChevronRight size={16}/></button>}
      {copias&&<button type="button" className="arm-aviso arm-erro" onClick={()=>abrir('copias')}><AlertCircle size={17}/><span><strong>Backup com falha ou incompleto</strong> · {copias}</span><ChevronRight size={16}/></button>}
      {alertas.map(([nome,p])=><button type="button" key={nome} onClick={()=>abrir('espaco')} className={'arm-aviso arm-'+nivel(p,limites)}><AlertTriangle size={17}/>{nome} · {pct(p)} em uso. Conferir espaço<ChevronRight size={16}/></button>)}
      {nomes&&<button type="button" className="arm-aviso arm-atencao" onClick={()=>abrir('copias')}><AlertTriangle size={17}/><span><strong>Verificar backups</strong> · {nomes}</span><ChevronRight size={16}/></button>}
    </div>
    <div className="arm-cartoes">
      <Cartao icone={Cloud} nome="Fila neste aparelho" uso={null} tom={resumo.espera?'atencao':'normal'}
        valor={resumo.espera==null?INDISPONIVEL:plural(resumo.espera,'pendência','pendências')}
        nota={resumo.contadas+' de '+resumo.itens.length+' sistemas com leitura'} abrir={()=>abrir('salvamentos')}/>
      <Cartao icone={HardDrive} nome="Disco do servidor" valor={disco?.livre==null?INDISPONIVEL:bytes(disco.livre)+' livres'}
        nota={usoDisco==null?'Sem medição do volume':pct(usoDisco)+' usados de '+bytes(disco.capacidade)} uso={usoDisco} tom={nivel(usoDisco,limites)} abrir={()=>abrir('espaco')}/>
      <Cartao icone={Database} nome="Arquivos na nuvem" valor={bytes(m.arquivosBytes)}
        nota={plural(m.objetos.reduce((n,r)=>n+r.quantidade,0),'arquivo ativo','arquivos ativos')} tom="normal" abrir={()=>abrir('espaco')}/>
      <Cartao icone={Monitor} nome="Neste navegador" valor={bytes(local.uso)} uso={usoAparelho} tom={nivel(usoAparelho,limites)}
        nota={usoAparelho==null?'Cota estimada indisponível':pct(usoAparelho)+' de '+bytes(local.cota)+' estimados'} abrir={()=>abrir('espaco')}/>
    </div>
    <div className="arm-breve">
      <span>Última sincronização conhecida neste navegador · <b>{gravacoes.length?tempo(Math.max(...gravacoes)):INDISPONIVEL}</b></span>
      {resumo.espera>0&&<span>Pendência mais antiga · <b>{tempo(antiga)}</b>{antiga?' ('+plural(Math.max(0,Math.floor((Date.now()-antiga)/6e4)),'minuto','minutos')+')':''}</span>}
      <button type="button" onClick={()=>abrir('copias')}><DatabaseBackup size={15}/>{emDia} de {resumo.itens.length} backups em dia<ChevronRight size={15}/></button>
    </div>
    <div className="arm-abas" role="group" aria-label="Detalhes de armazenamento" tabIndex={-1} ref={lista}>
      {abas.map(([id,titulo,Icone])=><button key={id} type="button" aria-pressed={aba===id} onClick={()=>ir(id)}><Icone size={16}/>{titulo}</button>)}
    </div>
    {aba==='salvamentos'&&<Registros resumo={resumo} m={m} local={local} sync={sync} tentar={tentar} conexao={conexao}/>}
    {aba==='espaco'&&<Espaco m={m} local={local} registrar={registrar} ocupado={ocupado}/>}
    {aba==='copias'&&<Copias m={m} resumo={resumo}/>}
    {aba==='desempenho'&&<Desempenho m={m} leitura={leitura} sync={sync}/>}
  </>;
}

export default function Armazenamento({sessao}){
  const {syncConfig,tentarSalvarConfig}=useApp();
  const [params,definir]=useSearchParams();
  const aba=abas.find(([id])=>params.get('visao')===id)?.[0]||'salvamentos';
  const [conexao,conectar]=useState(()=>navigator.onLine!==false);
  const [dados,exibir]=useState(null),[ocupado,aguardar]=useState(true),[erro,falhou]=useState(''),[aviso,anunciar]=useState('');
  const usuario=sessao?.usuario,direcao=ehDirecao(sessao);
  const chave='painel:alertas-espaco:'+encodeURIComponent(usuario||'');
  const [limites,alterar]=useState(()=>lerPreferencias(chave));
  const atual=useRef(null),interacao=useRef(null);
  const consultar=useCallback(async(registrar=false,atualizar=false)=>{
    if(!direcao||atual.current)return;
    const ref=new AbortController();
    atual.current=ref;
    aguardar(true);falhou('');anunciar('');
    const inicio=performance.now(),timer=setTimeout(()=>ref.abort(),12000);
    try{
      const m=await consultarMedicao({registrar,atualizar,signal:ref.signal});
      if(atual.current!==ref)return;
      if(ref.signal.aborted)throw Error();
      const duracao=Math.round(performance.now()-inicio);
      const local=await medirAparelho(usuario);
      if(atual.current!==ref)return;
      if(ref.signal.aborted)throw Error();
      exibir({m,local,leitura:{...desempenhoLocal(),tempo:duracao,interacao:interacao.current}});
      if(registrar)anunciar(m.registrou?'Medição de hoje registrada.':m.historico.some(h=>h.dia===m.dia)?'Já existe uma medição de hoje.':'Registro sem confirmação. Atualize para conferir.');
      else if(atualizar)anunciar('Consulta atualizada.');
    }catch(e){
      if(atual.current!==ref)return;
      exibir(null);
      falhou(ref.signal.aborted?'A consulta demorou mais de 12 segundos. Tente novamente.':
        /^(O acesso da Direção|Medição indisponível)/.test(e?.message)?e.message:'Não foi possível consultar o servidor. Confira a conexão e tente de novo.');
    }finally{
      clearTimeout(timer);
      if(atual.current===ref){atual.current=null;aguardar(false)}
    }
  },[direcao,usuario]);
  useEffect(()=>{
    const rede=()=>conectar(navigator.onLine!==false);
    window.addEventListener('online',rede);
    window.addEventListener('offline',rede);
    let obs;
    if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('event')){
      try{
        obs=new PerformanceObserver(itens=>{
          for(const e of itens.getEntries())if(e.interactionId&&e.duration>0)interacao.current=Math.round(e.duration);
        });
        obs.observe({type:'event',durationThreshold:16});
      }catch{obs?.disconnect()}
    }
    consultar();
    return ()=>{
      atual.current?.abort();atual.current=null;obs?.disconnect();
      window.removeEventListener('online',rede);
      window.removeEventListener('offline',rede);
    };
  },[consultar]);
  if(!direcao)return null;
  return <div className="area-sistemas arm-area">
    <CabecalhoDaArea ativa="armazenamento" sessao={sessao}/>
    <section className="arm-central" aria-label="Armazenamento e salvamentos" aria-busy={ocupado}>
      <div className="arm-cab">
        <div><h2>Armazenamento e salvamentos</h2><p>
          {dados?'Coleta de '+horario(dados.m.coletadoEm)+' · Brasília'+(dados.m.cache?' · Reutilizada por até 2 min':''):'Resumo da Direção'}
        </p></div>
        <div className="arm-acoes">
          {dados&&<Limites atuais={limites} gravar={v=>{alterar(v);try{localStorage.setItem(chave,JSON.stringify(v));return true}catch{return false}}}/>}
          <button type="button" className="arm-btn arm-primario" disabled={ocupado} onClick={()=>consultar(false,true)}>
            <RefreshCw size={16}/>{ocupado?'Consultando…':erro?'Tentar novamente':'Atualizar'}
          </button>
        </div>
      </div>
      {erro&&<div role="alert" className="arm-aviso arm-erro"><AlertCircle size={18}/>{erro}</div>}
      {aviso&&<div role="status" className={'arm-aviso '+(aviso.startsWith('Registro sem')?'arm-atencao':'arm-ok')}>{aviso.startsWith('Registro sem')?<AlertTriangle size={16}/>:<CircleCheck size={16}/>}{aviso}</div>}
      {!conexao&&<div role="status" className="arm-aviso arm-atencao"><AlertTriangle size={17}/>Sem conexão. Preserve as edições e atualize a consulta quando voltar à internet.</div>}
      {dados&&<Visao dados={dados} sync={syncConfig||{}} tentar={tentarSalvarConfig} conexao={conexao} ocupado={ocupado}
        registrar={()=>consultar(true,true)} limites={limites} aba={aba} ir={id=>definir({visao:id})}/>}
    </section>
  </div>;
}
