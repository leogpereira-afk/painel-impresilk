import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ArrowRight, Landmark, Factory } from 'lucide-react';
import { useApp } from '../../config/store.jsx';
import { aoMudarSessao, getToken, podeAbrir } from '../../lib/sessao.js';
import { enderecoDe, meusSistemas } from '../../lib/entradaUnica.js';
import { compararMubi, compararPCP, resumirCarteira } from '../../lib/licitacoes-execucao.mjs';
import { getOrdensServico, getRecebiveis, getUltimaAtualizacao } from '../../services/mubi.js';
import { lerVendasEmAberto } from '../../services/permutas.js';
import { lerProducao } from '../../services/agenda.js';
import './DinheiroLicitacoes.css';

const fmt = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
const moeda = v => Number.isFinite(v) ? fmt.format(v) : '—';
const data = s => s ? s.split('-').reverse().join('/') : '—';
const carimbo = s => Number.isFinite(Date.parse(s)) ? new Date(s).toLocaleString('pt-BR', {
  timeZone:'America/Sao_Paulo', dateStyle:'short', timeStyle:'short',
}) : 'sem data confirmada';
const campos = [
  ['solicitado','Solicitado'], ['executado','Executado'], ['faturado','Faturado'],
  ['recebido','Recebido'], ['custoReal','Custo real'], ['margem','Margem da execução'],
];

export function ResumoFinanceiro({ resumo }) {
  const n = resumo.linhas.length;
  const completas = resumo.linhas.filter(l => l.parado != null).length;
  return <div className="lf-resumo">
    <div className="lf-destaque">
      <div><span>Dinheiro parado {completas < n && '· parcial'}</span>
        <strong>{moeda(resumo.parado)}</strong>
        <small>{completas} de {n} ordens com saldo calculável</small>
      </div>
      <div><span>A faturar</span><strong>{moeda(resumo.aFaturar)}</strong><small>Após adiantamentos</small></div>
      <div><span>Vencido</span><strong>{moeda(resumo.vencido)}</strong><small>Até ontem em Brasília</small></div>
      <div><span>A receber</span><strong>{moeda(resumo.aReceber)}</strong><small>Inclui o vencido</small></div>
    </div>
    <dl className="lf-metricas">{campos.map(([k,t]) => <div key={k}><dt>{t}</dt>
      <dd>{k === 'margem' ? resumo.margem == null ? '—' : resumo.margem.toLocaleString('pt-BR')+'%' : moeda(resumo[k])}</dd>
    </div>)}</dl>
    {resumo.excluidas > 0 && <p className="lc-warn">{resumo.excluidas} ordem(ns) fora da soma por identificação repetida. Resolva o vínculo antes de consolidar.</p>}
    {resumo.parcial && <p className="lc-muted">Soma parcial por indicador. O traço indica dado pendente. Só ordens com os dois saldos entram em dinheiro parado.</p>}
    <details className="lf-regra"><summary>Como chegamos aos valores</summary>
      <p>Os totais vêm das ordens preenchidas na ficha. Por ordem, o saldo a faturar é o executado menos o maior entre o faturado e o recebido. O saldo a receber é o faturado menos o recebido. Saldos negativos ficam em zero.</p>
      <p>Dinheiro parado soma o saldo a faturar e a parcela a receber já vencida. Não há compensação entre ordens. A margem compara o executado com o custo real e só aparece com ambos preenchidos em todas as ordens válidas.</p>
    </details>
  </div>;
}

function Atalhos() {
  const sistemas = meusSistemas();
  const links = [['pcp', 'PCP'], ['compras','Compras'], ['dre','DRE']].filter(([id]) => sistemas.includes(id) && enderecoDe(id));
  return links.length ? <div className="lf-atalhos"><span>Abrir sistema</span>
    {links.map(([id,nome]) => <a key={id} href={enderecoDe(id)} rel="noopener noreferrer" target="_blank">{nome}<ArrowUpRight size={14} aria-hidden="true"/></a>)}
  </div> : null;
}

// Uma consulta devolve apenas o recorte necessário ao componente. A referência de
// sessão, o recorte e o mês impedem reutilizar dados após logout ou outro vínculo.
function Consulta({ linhas, hoje, fonte, corte, aoVincular, mes }) {
  const [estado, setEstado] = useState(null);
  const controle = useRef(null);
  const token = getToken();
  const mubi = fonte === 'Mubi';
  const alvo = linhas.map(l => l.ordem);
  const chave = JSON.stringify([hoje, corte, fonte, mes, alvo.map(o => [o.id,o.osId,o.osNumero,o.pcpId,o.pcpMes])]);
  const visivel = estado && token === estado.token && chave === estado.chave ? estado : null;
  useEffect(() => {
    const cancelar = () => { controle.current?.abort(); controle.current = null; };
    const sair = aoMudarSessao(() => { cancelar(); setEstado(null); });
    return () => { sair(); cancelar(); };
  }, [chave, token]);

  async function consultar() {
    if (token !== getToken()) return;
    controle.current?.abort();
    const atual = new AbortController();
    controle.current = atual;
    const mostrar = dados => {
      if (atual === controle.current && token === getToken()) setEstado({ chave, token, ...dados });
    };
    mostrar({ carregando:true });
    const prazo = setTimeout(() => {
      mostrar({ erro:'A consulta demorou. Tente de novo.' });
      atual.abort();
    }, 25000);
    atual.signal.addEventListener('abort', () => clearTimeout(prazo), { once:true });
    try {
      if (mubi) {
        const [ordens, recebiveis, resposta] = await Promise.all([
          getOrdensServico(), getRecebiveis(), lerVendasEmAberto({ signal: atual.signal }),
        ]);
        if (atual.signal.aborted || token !== getToken()) return;
        const atualizadoEm = getUltimaAtualizacao('contas-atrasadas', recebiveis);
        const ordensEm = getUltimaAtualizacao('produtos', ordens);
        mostrar({ dados:compararMubi(alvo, { ordens, recebiveis, resposta, atualizadoEm, ordensEm, hoje, corte }),
          legenda:'Títulos ' + carimbo(atualizadoEm) + ' · O.S. ' + carimbo(ordensEm) + ' · Corte ' + data(corte) });
      } else {
        const agenda = await lerProducao(mes);
        if (atual.signal.aborted || token !== getToken()) return;
        mostrar({ dados:alvo.map(o => compararPCP(o,agenda)),
          legenda:'Agenda consultada em ' + carimbo(agenda.consultadoEm) + '. Ausência na agenda não comprova entrega.' });
      }
    } catch (e) {
      if (!atual.signal.aborted) mostrar({ erro:[401,403].includes(e?.status)
        ? 'Sem permissão para esta consulta.' : 'Fonte indisponível. Tente novamente.' });
    } finally {
      clearTimeout(prazo);
    }
  }
  return <div className="lf-consulta">
    <button type="button" className="lc-btn" disabled={visivel?.carregando || !alvo.length} onClick={consultar}>
      {mubi ? <Landmark aria-hidden="true" size={16}/> : <Factory aria-hidden="true" size={16}/>}
      {visivel?.carregando ? 'Consultando…' : mubi ? 'Comparar com o Mubi' : 'Consultar PCP'}
    </button>
    <div aria-live="polite">
      {visivel?.erro && <p className="lc-warn">{visivel.erro}</p>}
      {visivel?.dados && <>
        <p className="lc-muted">{visivel.legenda} · Brasília</p>
        {visivel.dados.map((r,i) => {
          const o = alvo[i], l = linhas[i];
          return <div className="lf-retrato" key={o.id}>
            <strong>{o.osNumero ? 'O.S. '+o.osNumero : 'Ordem '+(o.numero || 'sem número')}</strong>
            {r.motivo ? <span>{r.motivo}</span> : <span>{r.status}{!mubi && r.data && ' · Programada para '+data(r.data)}</span>}
            {r.candidato && (aoVincular
              ? <button type="button" className="lc-btn" onClick={() => aoVincular(o.id, mubi ? 'osId' : 'pcpId', r.candidato)}>Usar ID {r.candidato}</button>
              : <span>Abra a ordem para vincular.</span>)}
            {mubi && !r.motivo && <div>
              <div className="lf-par">
                <span>Parado no Mubi <b>{moeda(r.parado)}</b></span>
                <span>Na ficha <b>{moeda(l.parado)}</b></span>
                {r.parado != null && l.parado != null && r.parado !== l.parado &&
                  <span className="lc-warn">Diferença de {moeda(Math.abs(r.parado-l.parado))}</span>}
              </div>
              <p>A faturar após entrega {moeda(r.aFaturar)} · Vencido {moeda(r.vencido)}</p>
              <p>Recebido com sinal {moeda(r.recebido)} · Títulos em aberto {moeda(r.aberto)}</p>
              {r.quantidade > 0 && <details><summary>Títulos vencidos ({r.quantidade})</summary>
                {r.titulos.map(t => <p key={t.id}>Nº {t.id} · {data(t.vencimento)} · {moeda(t.valor)}</p>)}
              </details>}
              {r.aviso && <span className="lc-warn">{r.aviso}</span>}
            </div>}
          </div>;
        })}
      </>}
    </div>
  </div>;
}

export function ComparativoOrdens({ linhas, sessao, hoje, aoVincular }) {
  const { config } = useApp();
  const [escolhido, setMes] = useState('');
  const pode = id => !!sessao && podeAbrir(id, sessao);
  if (!pode('licitacoes')) return null;
  const mubi = pode('contas-atrasadas') && ['produtos','permutas','campanhas'].some(pode);
  const pcp = pode('agenda');
  const validas = linhas.filter(l => !l.excluida);
  const ERP = validas.filter(l => l.ordem.osNumero);
  const agenda = validas.filter(l => l.ordem.pcpMes && (l.ordem.osNumero || l.ordem.pcpId));
  const meses = [...new Set(agenda.map(l => l.ordem.pcpMes))].sort().reverse();
  const mes = meses.includes(escolhido) ? escolhido : meses[0];
  return <div className="lf-fontes">
    <div className="lf-topo"><strong>Consulta aos sistemas</strong><Atalhos/></div>
    {(!mubi && !pcp) ? <p className="lc-muted">Consultas restritas a quem tem acesso ao Comercial ou à Agenda do PCP.</p> :
      <p className="lc-muted">Só leitura. Os valores consultados não se somam às ordens. Para localizar um ID use o número exato da O.S.</p>}
    {mubi && (ERP.length ? <Consulta fonte="Mubi" linhas={ERP} hoje={hoje} corte={config?.parametros?.dataCorteAtrasados} aoVincular={aoVincular}/>
      : <span>O Mubi precisa do número da O.S. em uma ordem sem conflito.</span>)}
    {pcp && (mes ? <div>
      {meses.length > 1 && <label>Mês do PCP <select value={mes} onChange={e => setMes(e.target.value)}>
        {meses.map(m => <option key={m} value={m}>{m.split('-').reverse().join('/')}</option>)}
      </select></label>}
      <Consulta fonte="PCP" linhas={agenda.filter(l => l.ordem.pcpMes === mes)} hoje={hoje} mes={mes} aoVincular={aoVincular}/>
    </div> : <span>O PCP precisa do mês e do ID ou número da O.S.</span>)}
  </div>;
}

const filtros = [
  ['todas','Todas', () => true], ['atrasadas','Vencidas', l => l.vencido > 0],
  ['faturar','A faturar', l => l.aFaturar > 0], ['revisar','Pendências', l => l.pendencias.length > 0],
];

export default function DinheiroLicitacoes({ itens = [], selecionados = [], sessao, hoje, aoAbrir }) {
  const [filtro,setFiltro] = useState('todas');
  const carteira = resumirCarteira(itens, selecionados, hoje);
  const lista = carteira.linhas.filter(filtros.find(f => f[0] === filtro)[2])
    .sort((a,b) => (b.vencido || 0) - (a.vencido || 0) || (b.aFaturar || 0) - (a.aFaturar || 0));
  return <section className="lf-shell lc-box">
    <div className="lf-topo"><h3>Execução e recebimento</h3><span className="lc-badge">Ordens da ficha · {data(hoje)}</span></div>
    {!carteira.linhas.length ? <>
      <div className="lc-empty">Nenhuma ordem neste recorte. Abra uma ficha para registrar uma solicitação. Atas e valores homologados não geram recebimentos.</div>
      <Atalhos/>
    </> : <>
      <ResumoFinanceiro resumo={carteira}/>
      <div className="lf-topo"><strong>Fila de acompanhamento</strong>
        <div className="lf-filtros">{filtros.map(([k,n,aceita]) =>
          <button type="button" key={k} className="lc-btn" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
            {n} · {carteira.linhas.filter(aceita).length}
          </button>)}</div>
      </div>
      <p className="lc-muted">O filtro da fila muda a lista e as consultas abaixo. Os totais do recorte permanecem no topo.</p>
      {lista.length ? <>
        <div className="lc-scroll lf-tabela" tabIndex={0} role="region" aria-label="Ordens por saldo vencido. Role para ver todas as colunas.">
          <table className="lc-table">
            <thead><tr><th>Ficha e ordem</th><th>Vencimento</th><th>A faturar</th><th>A receber</th><th>Vencido</th><th>Próxima ação</th></tr></thead>
            <tbody>{lista.map((l,i) => <tr key={l.item.id + ':' + i}>
              <td><b>{l.item.nome}</b><small>Ordem {l.ordem.numero || '—'} · O.S. {l.ordem.osNumero || '—'}</small></td>
              <td>{data(l.ordem.vencimentoEm)}</td><td>{moeda(l.aFaturar)}</td><td>{moeda(l.aReceber)}</td>
              <td className={l.vencido > 0 ? 'lf-vencido' : ''}>{moeda(l.vencido)}</td>
              <td><button type="button" className="lc-btn" onClick={() => aoAbrir(l.item)}>{l.acao}<ArrowRight size={14} aria-hidden="true"/></button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <ComparativoOrdens linhas={lista} sessao={sessao} hoje={hoje}/>
      </> : <p className="lc-empty">Não há ordens nesta etapa da fila.</p>}
    </>}
  </section>;
}
