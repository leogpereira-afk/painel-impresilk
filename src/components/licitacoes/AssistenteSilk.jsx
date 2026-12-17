import {useMemo,useState} from 'react';
import {ArrowUpRight,Clock3} from 'lucide-react';
import Silk from '../Silk.jsx';
import {orientarSilk} from '../../lib/licitacoes-inteligencia.mjs';
import './inteligencia-silk.css';

const perguntas={
  Todas:'Por onde começar?',
  Bloqueios:'O que impede avançar?',
  Prazos:'Qual prazo acompanhar?',
  Conferir:'O que falta comprovar?',
  Preço:'Que preço revisar?',
  Credenciamento:'Como avaliar a adesão?',
  Execução:'E depois de ganhar?',
  Perdas:'O que aprender?',
};

function prazoBR(prazo) {
  const [dia,hora]=prazo.split('T');
  return dia.split('-').reverse().join('/')+(hora?' às '+hora.slice(0,5)+' BRT':'');
}

function Orientacao({sugestao,aoAbrir}) {
  const {linha:l,acao,evidencia,url,rotulo,grupo}=sugestao;
  const c=l.comando;
  const avisos=[...new Set([...(l.bloqueios||[]),...(l.pendencias||[])])].filter(s=>s&&s!==evidencia);
  return <article className="lc-box li4-bloco li4-card" data-prioridade={l.prioridade}>
    <div className="li4-linha">
      <span className="li4-prioridade">{l.prioridade} · {grupo}</span>
      {l.prazo&&<span className="li4-relogio"><Clock3 size={15} aria-hidden="true"/>{l.tipoPrazo||'Prazo'} · {prazoBR(l.prazo)}</span>}
    </div>
    <div>
      <h3>{acao}</h3>
      <p><strong>{l.produto}</strong> · {[l.orgao,l.processo,c.lote&&'lote '+c.lote,c.item&&'item '+c.item,
        c.codigoItem&&'cód. '+c.codigoItem].filter(Boolean).join(' · ')}</p>
    </div>
    <div className="li4-evidencia">
      <strong>Base da sugestão</strong>
      <p>{evidencia}</p>
      {l.item.acompanhamento?.proximaAcao&&<p><strong>Ação registrada pela equipe</strong> · {l.item.acompanhamento.proximaAcao}</p>}
      {avisos.length>0&&<details><summary>Outros pontos da ficha · {avisos.length}</summary>
        <ul>{avisos.map(s=><li key={s}>{s}</li>)}</ul>
      </details>}
    </div>
    <div className="li4-linha">
      <span>{l.rotulo} · {l.item.responsavel||'Responsável a definir'}</span>
      <div className="li4-links">
        {url&&<a href={url} target="_blank" rel="noopener noreferrer">{rotulo} <ArrowUpRight size={16} aria-hidden="true"/></a>}
        <button type="button" className="lc-btn" onClick={()=>aoAbrir(l.item)}>Abrir ficha</button>
      </div>
    </div>
  </article>;
}

export default function AssistenteSilk({linhas=[],todas=linhas,hoje,aoAbrir}) {
  const [grupo,escolher]=useState('Todas');
  const [limite,limitar]=useState(8);
  const sugestoes=useMemo(()=>orientarSilk(linhas,hoje),[linhas,hoje]);
  const contar=g=>g==='Todas'?sugestoes.length:sugestoes.filter(s=>s.grupo===g).length;
  const atual=contar(grupo)?grupo:'Todas';
  const fila=sugestoes.filter(s=>atual==='Todas'||s.grupo===atual);
  return <div className="li4">
    <section className="lc-box li4-bloco">
      <div className="li4-cabecalho">
        <Silk decorative portrait/>
        <div>
          <h3>Silk · próximos passos</h3>
          <p>Uma orientação por ficha, em ordem de prioridade e prazo. As regras usam o que a equipe registrou, sem consultar portais, enviar propostas ou prever vitórias.</p>
        </div>
      </div>
      <div className="li4-botoes" role="group" aria-label="Perguntas para o Silk">
        {Object.entries(perguntas).map(([k,pergunta])=>{
          const n=contar(k);
          return n>0&&<button type="button" key={k} aria-pressed={atual===k} onClick={()=>{escolher(k);limitar(8);}}>
            {pergunta} <span>{n}</span></button>;
        })}
      </div>
      <p role="status">{fila.length?`${Math.min(fila.length,limite)} de ${fila.length} orientações · ${linhas.length} de ${todas.length} fichas no recorte`:
        'Sem fichas neste recorte. Revise os filtros ou cadastre uma oportunidade.'}</p>
    </section>
    <div className="li4-dupla">
      {fila.slice(0,limite).map(s=><Orientacao key={s.linha.item.id} sugestao={s} aoAbrir={aoAbrir}/>)}
    </div>
    {fila.length>limite&&<button className="lc-btn" type="button" onClick={()=>limitar(limite+8)}>Mostrar mais {Math.min(8,fila.length-limite)}</button>}
  </div>;
}
