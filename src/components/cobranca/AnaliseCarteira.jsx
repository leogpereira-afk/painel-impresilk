import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { dataLonga, moedaCheia, numero, pct, rotuloMes } from '../../lib/format.js';
import './analise.css';

const indicadores = [
  { chave: 'vencido', nome: 'Vencido em aberto', campo: 'titulos', unidade: 'título' },
  { chave: 'faturar', nome: 'A faturar', campo: 'entregas', unidade: 'entrega' },
  { chave: 'recuperado', nome: 'Recebido em atraso', campo: 'recebimentos', unidade: 'crédito' },
];
const periodos = { mes: 'Mês', semestre: 'Semestre', ano: 'Ano' };
const modos = { valores: 'Valores', quantidades: 'Quantidades', tabela: 'Tabela' };
const dinheiro = n => Number.isFinite(n) ? moedaCheia(n) : '—';
const quantidade = (n, unidade) => Number.isFinite(n) ? numero(n) + ' ' + unidade + (n === 1 ? '' : 's') : '—';
const prazo = n => quantidade(n, 'dia');
const parcial = (r, chave) => r.parciais?.[chave] && Number.isFinite(r[chave]);
const seta = <ArrowRight aria-hidden="true" size={15} />;

function Opcoes({ opcoes, valor, mudar, titulo }) {
  return <div className="caa-opcoes" role="group" aria-label={titulo}>
    {Object.entries(opcoes).map(([k, label]) => <button type="button" key={k}
      aria-pressed={valor === k} onClick={() => mudar(k)}>{label}</button>)}
  </div>;
}

function Legenda({ indicador, quantidades = false }) {
  return <span className={'caa-legenda caa-' + indicador.chave}>
    <i aria-hidden="true" />{quantidades ? indicador.unidade + 's' : indicador.nome}
  </span>;
}

const fora = (r, k) => r.foraDoFiltro || (k === 'faturar' && r.exclusivo) || (k === 'recuperado' && r.semCredito);
const campo = (r, i) => fora(r, i.chave) ? 'Fora do filtro' : quantidade(r[i.campo], i.unidade);

function variacao({ atual, anterior }, k) {
  if (fora(atual, k) || fora(anterior, k)) return 'Fora do filtro';
  if (atual.parciais?.[k] || anterior.parciais?.[k] || !Number.isFinite(atual[k]) || !Number.isFinite(anterior[k])) {
    return 'Sem comparação';
  }
  const a = Math.round(atual[k] * 100), b = Math.round(anterior[k] * 100);
  if (a === b) return 'Mesmo valor';
  if (!b) return 'Anterior zerado';
  const p = (a - b) / b * 100;
  if (Math.abs(p) < 0.1) return (p > 0 ? 'Alta' : 'Queda') + ' menor que 0,1%';
  return (p > 0 ? '+' : '') + pct(p, 1) + ' no recorte';
}

function Comparativo({ comparacao, periodo, aoPeriodo }) {
  const { atual, anterior, rotulo, anteriorRotulo } = comparacao;
  return <section className="caa-bloco" aria-label="Comparar períodos">
    <div className="caa-cabecalho">
      <div>
        <h2>Comparar períodos</h2>
        <p className="caa-descricao">{rotulo} e {anteriorRotulo}</p>
      </div>
      <Opcoes titulo="Período de comparação" valor={periodo} opcoes={periodos} mudar={aoPeriodo} />
    </div>
    <div className="caa-comparativo" aria-live="polite">
      {indicadores.map(i => <div key={i.chave} className="ca2-card caa-indicador">
        <Legenda indicador={i} />
        <strong>{dinheiro(atual[i.chave])}{parcial(atual, i.chave) && <small> parcial</small>}</strong>
        <p>Anterior <b>{dinheiro(anterior[i.chave])}{parcial(anterior, i.chave) && ' parcial'}</b></p>
        <small>{variacao(comparacao, i.chave)}</small>
      </div>)}
    </div>
    <p className="caa-descricao">{atual.exclusivo
      ? 'O recorte considera apenas os títulos que continuam vencidos, agrupados pela data de vencimento.'
      : 'Os saldos de hoje estão agrupados por vencimento e por entrega. Cada crédito após o vencimento entra na data do recebimento, mesmo quando paga só parte do título.'}</p>
  </section>;
}

function temParcial(m) {
  return m.recorteParcial || indicadores.some(i => !fora(m, i.chave) && m.parciais[i.chave]);
}

function estado(m) {
  if (m.foraDoFiltro) return 'Fora do filtro';
  const notas = [];
  if (m.emAndamento) notas.push('Mês em curso');
  if (m.recorteParcial) notas.push('Período parcial de ' + dataLonga(m.inicioRecorte) + ' a ' + dataLonga(m.ate));
  if (indicadores.every(i => m[i.chave] == null)) notas.push('Sem cobertura');
  else if (!m.recorteParcial && temParcial(m)) notas.push('Dados parciais');
  return notas.join(' · ');
}

function TabelaMeses({ mensal, aoMes }) {
  return <table className="caa-tabela" role="table" aria-label="Valores e quantidades por mês, do mais recente ao mais antigo">
    <thead role="rowgroup"><tr role="row">
      <th scope="col">Mês</th>
      {indicadores.map(i => <th key={i.chave} scope="col">{i.nome}</th>)}
      <th scope="col">Prazo médio até o crédito</th>
    </tr></thead>
    <tbody role="rowgroup">
      {[...mensal].reverse().map(m => <tr role="row" key={m.mes}>
        <th scope="row" role="rowheader">
          <button type="button" aria-label={'Filtrar ' + rotuloMes(m.mes)} onClick={() => aoMes(m.mes)}>
            {rotuloMes(m.mes)} {seta}
          </button>
          <small>{estado(m)}</small>
        </th>
        {indicadores.map(i => <td role="cell" key={i.chave}>
          <span aria-hidden="true">{i.nome}</span>
          <b>{dinheiro(m[i.chave])}</b>
          <small>{campo(m, i)}{parcial(m, i.chave) && ' · parcial'}</small>
        </td>)}
        <td role="cell"><span aria-hidden="true">Prazo médio até o crédito</span><b>{prazo(m.tempoResolucao)}</b></td>
      </tr>)}
    </tbody>
  </table>;
}

function Barras({ mensal, quantidades, selecionado, selecionar }) {
  const valor = (m, i) => m[quantidades ? i.campo : i.chave];
  const descrever = (m, i) => i.nome + ' ' + (fora(m, i.chave) ? 'fora do filtro' : valor(m, i) == null ? 'indisponível'
    : (quantidades ? quantidade(m[i.campo], i.unidade) : dinheiro(m[i.chave])) + (parcial(m, i.chave) ? ' parcial' : ''));
  const maior = Math.max(0, ...mensal.flatMap(m => indicadores.map(i => valor(m, i) ?? 0)));
  return <>
    <div className="caa-chaves">
      {indicadores.map(i => <Legenda key={i.chave} indicador={i} quantidades={quantidades} />)}
      {mensal.some(m => m.foraDoFiltro) && <span>× Fora do filtro</span>}
      {mensal.some(temParcial) && <span>* Parcial</span>}
      {maior > 0 && <span>Máximo de {quantidades ? numero(maior) : dinheiro(maior)}</span>}
    </div>
    <div className="caa-serie" role="group" aria-label="Selecione um mês para ver o detalhe">
      {mensal.map(m => {
        const texto = [rotuloMes(m.mes), estado(m), ...indicadores.map(i => descrever(m, i))].filter(Boolean).join(' · ');
        return <button type="button" key={m.mes} className="caa-mes" onClick={() => selecionar(m.mes)}
          aria-pressed={m.mes === selecionado} aria-label={texto} title={texto}>
          <span className="caa-barras" aria-hidden="true">
            {indicadores.map(i => {
              const n = valor(m, i);
              return <i key={i.chave} className={'caa-' + i.chave} data-ausente={n == null}
                style={n > 0 ? { height: n / maior * 100 + '%', minHeight: '2px' } : undefined} />;
            })}
          </span>
          <span>{rotuloMes(m.mes).slice(0, 3)}{m.foraDoFiltro ? ' ×' : temParcial(m) ? ' *' : ''}</span>
        </button>;
      })}
    </div>
  </>;
}

function ResumoMes({ mes, aoMes }) {
  return <div className="caa-resumo" aria-live="polite">
    <div>
      <strong>{rotuloMes(mes.mes)}</strong>
      <small>{estado(mes)}</small>
    </div>
    {indicadores.map(i => <div key={i.chave}>
      <small>{i.nome}</small>
      <strong>{dinheiro(mes[i.chave])}</strong>
      <small>{campo(mes, i)}{parcial(mes, i.chave) && ' · parcial'}</small>
    </div>)}
    <button type="button" className="ca2-btn" onClick={() => aoMes(mes.mes)}>Filtrar mês {seta}</button>
  </div>;
}

const paginaLinhas = 10;
const tipos = {
  vencido: ['Vencido', 'Venceu em', 'de atraso'],
  faturar: ['A faturar', 'Entrega em', 'desde a entrega'],
  recuperado: ['Recebido em atraso', 'Crédito em', 'até o crédito'],
};
const normalizar = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function Linhas({ linhas }) {
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(0);
  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    return linhas.filter(l => !termo || normalizar([l.cliente, ...l.os, ...l.nomes].join(' ')).includes(termo))
      .sort((a, b) => b.centavos - a.centavos || a.data.localeCompare(b.data));
  }, [linhas, busca]);
  const paginas = Math.ceil(filtradas.length / paginaLinhas);
  const atual = Math.max(0, Math.min(pagina, paginas - 1));
  const inicio = atual * paginaLinhas;
  if (!linhas.length) return <p className="caa-descricao">Sem títulos, entregas ou créditos identificados neste recorte.</p>;
  return <div className="caa-detalhes">
    <div className="caa-cabecalho">
      <label>Cliente, O.S. ou vendedor
        <input type="search" value={busca} onChange={e => { setBusca(e.target.value); setPagina(0); }} />
      </label>
      <span role="status" className="caa-descricao">
        {filtradas.length > 0
          ? (inicio + 1) + ' a ' + Math.min(inicio + paginaLinhas, filtradas.length) + ' de ' + quantidade(filtradas.length, 'registro')
          : 'Nenhum registro corresponde à busca.'}
      </span>
    </div>
    <ul>
      {filtradas.slice(inicio, inicio + paginaLinhas).map((l, i) => {
        const [nome, data, tempo] = tipos[l.tipo];
        return <li className="caa-linha" key={inicio + i}>
          <div>
            <b>{l.cliente || 'Cliente sem identificação'}</b>
            <small>{l.os.length ? 'O.S. ' + l.os.join(', ') : 'Sem O.S. vinculada'} · {l.nomes.join(' e ') || 'Sem vendedor'}</small>
          </div>
          <div><b>{data} {dataLonga(l.data)}</b><small>{prazo(l.dias)} {tempo}</small></div>
          <div><b>{dinheiro(l.valor)}</b><small className={'caa-' + l.tipo}>{nome}</small></div>
        </li>;
      })}
    </ul>
    {paginas > 1 && <div className="caa-paginas">
      <button type="button" className="ca2-btn" disabled={!atual} onClick={() => setPagina(atual - 1)}>
        <ChevronLeft size={15} aria-hidden="true" /> Anterior
      </button>
      <button type="button" className="ca2-btn" disabled={atual + 1 >= paginas} onClick={() => setPagina(atual + 1)}>
        Próxima <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>}
  </div>;
}

function Detalhe({ linhas, contexto, children }) {
  const [aberto, setAberto] = useState(false);
  return <details className="caa-abrir" onToggle={e => setAberto(e.currentTarget.open)}>
    <summary aria-label={'Clientes e O.S. de ' + contexto}>
      <ChevronDown size={16} aria-hidden="true" /> Clientes e O.S.
    </summary>
    {aberto && <>
      {children}
      <Linhas linhas={linhas} />
    </>}
  </details>;
}

export function AnaliseCarteira({ analise, periodo = 'mes', aoPeriodo, aoMes }) {
  const [modo, setModo] = useState('valores');
  const [escolhido, setEscolhido] = useState('');
  const { mensal, comparacao, avisos, linhas } = analise;
  const mes = mensal.find(m => m.mes === escolhido) || mensal.at(-1);
  const registros = useMemo(() => (linhas || []).filter(l => l.data.startsWith(mes?.mes)), [linhas, mes]);
  if (!mes || !comparacao) return <p role="status" className="ca2-sutil">{avisos[0] || 'Sem data de referência para a análise.'}</p>;
  return <div className="caa-painel">
    <Comparativo comparacao={comparacao} periodo={periodo} aoPeriodo={aoPeriodo} />
    <section className="ca2-card caa-bloco" aria-label="Análise dos últimos 12 meses">
      <div className="caa-cabecalho">
        <div>
          <h2>Últimos 12 meses</h2>
          <p className="caa-descricao">{dataLonga(mensal[0].de)} a {dataLonga(mensal.at(-1).ate)} · {modo === 'tabela' ? 'Filtre pelo mês' : 'Selecione um mês para detalhar'}</p>
        </div>
        <Opcoes opcoes={modos} valor={modo} mudar={setModo} titulo="Exibição da série mensal" />
      </div>
      {modo === 'tabela' ? <TabelaMeses mensal={mensal} aoMes={aoMes} /> : <>
        <Barras mensal={mensal} quantidades={modo === 'quantidades'} selecionado={mes.mes} selecionar={setEscolhido} />
        <ResumoMes mes={mes} aoMes={aoMes} />
        <div className="caa-rodape">
          <Detalhe key={mes.mes} linhas={registros} contexto={rotuloMes(mes.mes)} />
          {!fora(mes, 'recuperado') && <p className="caa-descricao">Prazo médio até o crédito <b>{prazo(mes.tempoResolucao)}</b></p>}
        </div>
      </>}
      <p className="caa-descricao">{!analise.semCredito && 'O prazo conta dias corridos do vencimento até cada crédito.'}
        {avisos.length > 0 && <> O traço indica dado indisponível. {avisos.join(' ')}</>}
      </p>
    </section>
  </div>;
}

const saldo = v => Math.round(v.vencido * 100) + Math.round(v.faturar * 100);

function BaseTaxa({ v }) {
  return <div className="caa-base">
    <div><small>Vendas elegíveis{v.parcialVendas && v.vendido != null && ' · parcial'}</small><b>{dinheiro(v.vendido)}</b><small>{v.baseVendas}</small></div>
    <div><small>Vencido dessas vendas</small><b>{dinheiro(v.vencidoVendas)}</b></div>
    <div><small>Atraso médio por título</small><b>{prazo(v.mediaDias)}</b></div>
    <div><small>Prazo médio até o crédito</small><b>{prazo(v.tempoResolucao)}</b></div>
    {v.taxaMotivo && <p className="caa-descricao">{v.taxaMotivo}</p>}
  </div>;
}

const colunasCobranca = [
  ['Vencido em aberto', v => dinheiro(v.vencido)],
  ['Títulos', v => v.titulos == null ? '—' : numero(v.titulos)],
  ['Clientes', v => v.clientes == null ? '—' : numero(v.clientes)],
  ['Atraso médio', v => prazo(v.mediaDias)],
];

function Vendedor({ v, maior, aoVendedor, exclusivo }) {
  const percentagem = n => (maior && n > 0 ? Math.round(n * 100) / maior * 100 : 0) + '%';
  return <article className="ca2-card caa-vendedor" aria-label={v.nome}>
    <div className="caa-colunas">
      <div>
        <h3>{v.nome}</h3>
        {v.dinheiroParado != null && <div className="caa-total">
          {v.parciais.faturar || v.parciais.vencido ? 'Subtotal' : 'Saldo'} <b>{dinheiro(v.dinheiroParado)}</b>
        </div>}
        <small>
          {!exclusivo && quantidade(v.clientes, 'cliente') + ' · '}
          {v.semContato != null ? numero(v.semContato) + ' sem contato' : 'Contatos indisponíveis'}
          {v.semContato != null && v.semDiario > 0 && ' · ' + numero(v.semDiario) + ' sem histórico disponível'}
        </small>
        <div className="caa-proporcao" aria-hidden="true">
          <i style={{ width: percentagem(v.vencido) }} /><i style={{ width: percentagem(v.faturar) }} />
        </div>
      </div>
      {exclusivo ? colunasCobranca.map(([titulo, formatar]) => <div key={titulo}>
        <span>{titulo}</span><strong>{formatar(v)}</strong>
        {titulo === 'Vencido em aberto' && parcial(v, 'vencido') && <small>parcial</small>}
      </div>) : <>
      {indicadores.map(i => <div key={i.chave}>
        <span className={'caa-' + i.chave}>{i.nome}</span>
        <strong>{dinheiro(v[i.chave])}</strong>
        <small>{quantidade(v[i.campo], i.unidade)}
          {i.chave === 'vencido' && v.mediaDias != null && ' · ' + prazo(v.mediaDias) + ' em média'}
          {parcial(v, i.chave) && ' · parcial'}
        </small>
      </div>)}
      <div>
        <span>Vencido / vendas</span>
        <strong>{v.taxa == null ? '—' : pct(v.taxa, 2)}</strong>
        <small>{v.taxa == null ? 'Sem comparação' : 'O.S. vinculadas'}</small>
      </div>
      </>}
    </div>
    <div className="caa-rodape">
      <Detalhe linhas={v.linhas} contexto={v.nome}>{!exclusivo && <BaseTaxa v={v} />}</Detalhe>
      {(v.titulos > 0 || v.entregas > 0) && <button type="button" className="ca2-btn" aria-label={'Abrir carteira de ' + v.nome}
        onClick={() => aoVendedor(v.chave)}>Abrir carteira {seta}</button>}
    </div>
  </article>;
}

export function Vendedores({ analise, aoVendedor }) {
  const registros = analise.porVendedor;
  const exclusivo = analise.exclusivo;
  if (!analise.comparacao || analise.vendedoresDisponiveis === false) {
    return <p role="status" className="ca2-card caa-descricao">{analise.avisos[0] || 'Vendedores indisponíveis.'}</p>;
  }
  const maior = registros.reduce((max, v) => Math.max(max, saldo(v)), 0);
  return <section className="caa-painel" aria-label="Carteira por vendedor">
    <div>
      <h2>Carteira por vendedor</h2>
      <p className="caa-descricao">{exclusivo ? 'Só títulos vencidos no filtro selecionado.' : 'As barras mostram o vencido e o saldo a faturar.'} Títulos compartilhados aparecem uma só vez, em um grupo separado.</p>
      {analise.periodoCreditos && <p className="caa-descricao">Créditos no período de {analise.periodoCreditos}.</p>}
    </div>
    {registros.length > 0 ? <>
      <details className="caa-notas">
        <summary><ChevronDown size={16} aria-hidden="true" /> Como ler os indicadores</summary>
        <p>Clientes e contatos consideram quem tem títulos vencidos. Um mesmo cliente pode aparecer em mais de uma carteira. O atraso médio é por título. {!exclusivo && 'Os créditos após o vencimento podem ser parciais e não comprovam a quitação.'}</p>
        {!exclusivo && <p>O percentual compara o vencido das O.S. vinculadas com todas as vendas elegíveis aprovadas no período, inclusive as já quitadas. O vencido total também inclui títulos fora dessa base.</p>}
        <p>Confira os valores usados e os prazos em “Clientes e O.S.”. Um traço indica informação indisponível ou falta de base para comparar.</p>
      </details>
      <div className="caa-vendedores">
        <div className="caa-colunas caa-rotulos" aria-hidden="true">
          <span>Vendedor</span>
          {exclusivo ? colunasCobranca.map(([titulo]) => <span key={titulo}>{titulo}</span>) : <>
            {indicadores.map(i => <span key={i.chave} className={'caa-' + i.chave}>{i.nome}</span>)}
            <span>Vencido / vendas</span>
          </>}
        </div>
        {registros.map(v => <Vendedor key={v.chave} v={v} exclusivo={exclusivo} maior={maior} aoVendedor={aoVendedor} />)}
      </div>
    </> : <p role="status" className="ca2-card caa-descricao">Nenhuma carteira de vendedor identificada neste recorte.</p>}
  </section>;
}
