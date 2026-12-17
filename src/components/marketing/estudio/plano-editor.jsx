import { useEffect, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { diaValido } from '../../../lib/calc/marketing-canais.js';
import { opcoesDePessoa } from '../FormAcao.jsx';
import { nomeDoMes } from '../derivar.js';
import {
  MARCOS, SETORES, cargaCompleta, dataTexto, expediente, janelaEdicao,
  novaTrilha, replanejar, resumoCarga,
} from './plano-modelo.js';

const campos = {
  produto: 'Produto e foco', publico: 'Público', problema: 'Pergunta de compra',
  objetivo: 'Objetivo do mês', oferta: 'Oferta ou próximo passo', provas: 'Provas a conferir',
  destino: 'Canal de destino', indicador: 'Indicador', revisao: 'Revisão mensal', fontes: 'Fontes das sugestões',
};

function Numero({ titulo, valor, alterar, desativado = false }) {
  return <label>{titulo}
    <input type="number" min="0" max="99999999" step="0.01" inputMode="decimal"
      value={valor ?? ''} placeholder="A definir" disabled={desativado}
      onChange={e => alterar(e.target.value === '' ? null : e.target.valueAsNumber)} />
  </label>;
}

function Capacidade({ plano, alterar, gestao }) {
  const [folga, setFolga] = useState('');
  function carga(k, campo, valor) {
    alterar({ pcp: false, cargas: { ...plano.cargas, [k]: { ...plano.cargas[k], [campo]: valor } } });
  }
  return <section className="mp-grupo">
    <h3>Capacidade e expediente</h3>
    <div className="mp-cargas">
      {Object.entries(SETORES).map(([k, nome]) => <fieldset key={k}>
        <legend>{nome}</legend>
        <Numero titulo="Demanda (h)" valor={plano.cargas[k].demanda} alterar={v => carga(k, 'demanda', v)} />
        <Numero titulo="Disponível (h)" valor={plano.cargas[k].disponivel} alterar={v => carga(k, 'disponivel', v)} />
        <strong>{resumoCarga(plano.cargas[k])}</strong>
      </fieldset>)}
    </div>
    <label className="mp-check">
      <input type="checkbox" checked={plano.pcp} disabled={!gestao || !cargaCompleta(plano)}
        onChange={e => alterar({ pcp: e.target.checked })} />
      Registrei a confirmação do PCP para esta carga
    </label>
    <p className="mk-muted">A gestão registra a conferência com as três áreas. Ao mudar datas ou horas já validadas, salve a revisão e confirme novamente. Nenhum prazo é reservado aqui.</p>
    <div className="mk-row">
      <label>Dia sem expediente<input type="date" min="2000-01-01" max="2100-12-31" value={folga} onChange={e => setFolga(e.target.value)} /></label>
      <button className="mk-quiet" type="button" disabled={!diaValido(folga) || plano.folgas.includes(folga) || plano.folgas.length >= 100}
        onClick={() => { alterar({ folgas: [...plano.folgas, folga].sort() }); setFolga(''); }}>Adicionar exceção</button>
      {plano.folgas.map(f => <button type="button" className="mk-quiet" key={f} aria-label={'Remover exceção de ' + dataTexto(f)}
        onClick={() => alterar({ folgas: plano.folgas.filter(d => f !== d) })}>{dataTexto(f)} <X size={14} /></button>)}
    </div>
    <p className="mk-muted">Segunda a sexta no horário de São Paulo. Informe os feriados confirmados para as etapas deste plano, inclusive as de outros meses. Antecipamos o preparo e adiamos a revisão quando necessário.</p>
  </section>;
}

function DatasTrilha({ trilha, alterar, edicoes, acoes, gestao, folgas }) {
  const fontes = [
    ...acoes.filter(a => a.grupo === 'Comercial').map(a => ({
      origem: 'planejamento', id: a.id, nome: 'Calendário · ' + a.titulo,
      data: a.periodo === 'data' ? a.dataInicio : '', preparacao: a.preparacaoInicio || '',
    })),
    ...edicoes.map(e => ({ origem: 'campanhas', id: e.id, nome: 'Edição · ' + e.nome, edicao: e })),
  ];
  const chave = f => f.origem + ':' + f.id;
  const valor = trilha.origemId ? trilha.origem + ':' + trilha.origemId : '';
  const fonte = fontes.find(f => chave(f) === valor);
  const calendario = fonte?.origem === 'planejamento';
  const divergente = calendario && (fonte.data !== trilha.data || fonte.preparacao !== trilha.preparacao);
  function vincular(chaveNova) {
    const f = fontes.find(item => chave(item) === chaveNova);
    alterar({
      origem: f?.origem || 'editorial', origemId: f?.id || '',
      // Uma janela de vendas nunca determina o dia de publicação.
      data: f?.data ?? (calendario ? '' : trilha.data), preparacao: f?.preparacao || '',
    });
  }
  const mudarMarco = (id, patch) => alterar({
    marcos: trilha.marcos.map(m => m.id === id ? { ...m, ...patch } : m),
  });
  return <div className="mp-grupo">
    <div className="mk-fields">
      <label>Nome da frente editorial
        <input required maxLength={120} value={trilha.titulo} onChange={e => alterar({ titulo: e.target.value })} />
      </label>
      <label>Vínculo de origem
        <select value={valor} onChange={e => vincular(e.target.value)}>
          <option value="">Pauta independente</option>
          {valor && !fonte && <option value={valor} disabled>Vínculo a conferir na origem</option>}
          {fontes.map(f => <option key={chave(f)} value={chave(f)}>{f.nome}</option>)}
        </select>
      </label>
      <label>Data de distribuição (D)
        <input type="date" min="2000-01-01" max="2100-12-31" value={trilha.data} onChange={e => alterar({ data: e.target.value })} />
      </label>
      <label>Início do preparo, se já definido
        <input type="date" min="2000-01-01" max="2100-12-31" value={trilha.preparacao} onChange={e => alterar({ preparacao: e.target.value })} />
      </label>
    </div>
    {!trilha.data && <p className="mk-muted">Data a confirmar. Deixe em branco até definir o dia da distribuição.</p>}
    {divergente && <div className="mp-atencao">O calendário indica preparo em {dataTexto(fonte.preparacao)} e evento em {dataTexto(fonte.data)}. Confira as diferenças antes de salvar.{' '}
      <button type="button" className="mk-quiet" onClick={() => vincular(valor)}>Usar datas da origem</button>
    </div>}
    {fonte?.edicao && <p className="mp-atencao">Vendas de {dataTexto(fonte.edicao.desde)} a {dataTexto(fonte.edicao.ate)}. {janelaEdicao(trilha.data, fonte.edicao)}. Os pedidos permanecem na origem.</p>}
    {trilha.data && trilha.preparacao > trilha.data && <p className="mp-atencao">O preparo começa depois da distribuição. Confira o cronograma.</p>}
    <h4>Etapas desta frente</h4>
    <p className="mk-muted">Os dias são relativos a D. Nas feiras, reserve meses para a captação. Fixe uma data para preservá-la ao recalcular. Uma etapa concluída conserva o dia registrado.</p>
    {trilha.marcos.map(m => <div key={m.id} className="mp-marco">
      <strong>{MARCOS[m.id]}</strong>
      <label>D ± dias
        <input aria-label={'Dias relativos de ' + MARCOS[m.id]} disabled={m.manual || m.concluido || m.id === 'distribuicao' || (m.id === 'objetivo' && !!trilha.preparacao)}
          type="number" min="-365" max="365" step="1" required value={m.deslocamento}
          onChange={e => mudarMarco(m.id, { deslocamento: e.target.value === '' ? '' : e.target.valueAsNumber, aprovado: false })} />
      </label>
      <label>Data
        <input type="date" aria-label={'Data de ' + MARCOS[m.id]} min="2000-01-01" max="2100-12-31" disabled={!m.manual || m.concluido}
          value={m.data} onChange={e => mudarMarco(m.id, { data: e.target.value, aprovado: false })} />
      </label>
      <div>
        {m.id !== 'distribuicao' && <label className="mp-check">
          <input type="checkbox" disabled={m.concluido} checked={m.manual} onChange={e => mudarMarco(m.id, { manual: e.target.checked })} />Fixar
        </label>}
        <label className="mp-check">
          <input type="checkbox" disabled={!m.data} checked={m.concluido} onChange={e => mudarMarco(m.id, { concluido: e.target.checked })} />Concluída
        </label>
        {m.id === 'aprovacao' && <label className="mp-check">
          <input type="checkbox" disabled={!gestao || !m.data} checked={m.aprovado} onChange={e => mudarMarco(m.id, { aprovado: e.target.checked })} />Plano aprovado
        </label>}
      </div>
      {m.data && !expediente(m.data, folgas) && <small className="mp-atencao">Fora do expediente. Conferir.</small>}
    </div>)}
    <p className="mk-muted">O aceite do plano não autoriza a publicação das peças.</p>
  </div>;
}

export default function EditorPlano({ plano, gestao, pessoas, edicoes, acoes, confirmar, fechar, ocupado, trilhaInicial }) {
  const modal = useRef(null);
  const [rascunho, setRascunho] = useState(plano);
  const [revisando, setRevisando] = useState(false);
  const [erro, setErro] = useState('');
  const [trilhaId, setTrilhaId] = useState(trilhaInicial || plano.trilhas[0].id);
  const { plano: proximo, mudancas } = replanejar(plano, rascunho);
  const selecionada = proximo.trilhas.find(t => t.id === trilhaId) || proximo.trilhas[0];
  const alterar = patch => {
    setErro('');
    setRascunho({ ...proximo, ...patch });
  };
  useEffect(() => {
    const el = modal.current;
    el.showModal();
    if (trilhaInicial) el.querySelector('#mp-datas')?.scrollIntoView();
    return () => el.close();
  }, [trilhaInicial]);

  function adicionar() {
    const t = novaTrilha(plano.mes + '-' + (proximo.trilhas.length + 1), 'Nova frente');
    alterar({ trilhas: [...proximo.trilhas, t] });
    setTrilhaId(t.id);
  }

  async function gravar(e) {
    e.preventDefault();
    if (ocupado) return;
    if (proximo.trilhas.some(t => !t.titulo.trim() || t.marcos.some(m => !Number.isInteger(m.deslocamento) || Math.abs(m.deslocamento) > 365))) {
      setErro('Confira os nomes e os dias relativos de cada frente.');
      return;
    }
    if (mudancas.length && !revisando) {
      setRevisando(true);
      modal.current.scrollTop = 0;
      return;
    }
    if (await confirmar(proximo)) fechar();
    else setErro('Não foi possível salvar. O rascunho continua aqui. Confira o acesso e a versão do plano.');
  }

  return <dialog ref={modal} className="mp-editor" onCancel={e => { e.preventDefault(); if (!ocupado) fechar(); }} aria-labelledby="mp-titulo">
    <form onSubmit={gravar}>
      <header className="mk-row">
        <h2 id="mp-titulo" className="mk-title">{revisando ? 'Conferir mudanças' : 'Plano de ' + nomeDoMes(plano.mes)}</h2>
        <button className="mk-quiet" onClick={fechar} type="button" disabled={ocupado} aria-label="Fechar sem salvar"><X size={17} /></button>
      </header>
      {revisando ? <section className="mp-grupo">
        <h3>{mudancas.length} {mudancas.length === 1 ? 'alteração' : 'alterações'} no plano</h3>
        <p>As datas concluídas ou fixadas ficam preservadas ao recalcular. Mudanças exigem nova conferência dos marcos afetados e da carga validada pelo PCP.</p>
        {mudancas.map(m => <div key={m.id} className="mp-diff"><strong>{m.titulo}</strong><span>{m.de} → {m.para}</span></div>)}
        <p className="mk-muted">Somente os marcos editoriais serão alterados. O calendário original, a carteira e as publicações permanecem intactos.</p>
      </section> : <fieldset className="mk-list" disabled={ocupado}>
        <section className="mp-grupo">
          <h3>Estratégia</h3>
          <div className="mk-fields">
            {Object.entries(campos).map(([k, rotulo]) => <label key={k}>{rotulo}
              <textarea maxLength={500} rows={2} value={proximo[k]} onChange={e => alterar({ [k]: e.target.value })} />
            </label>)}
            <label>Responsável
              <select value={proximo.responsavel} onChange={e => alterar({ responsavel: e.target.value })}>
                <option value="">A definir</option>
                {opcoesDePessoa(pessoas, proximo.responsavel).map(p => <option value={p.idPessoa} key={p.idPessoa}>{p.nome}</option>)}
              </select>
            </label>
            <Numero titulo="Meta do indicador" valor={proximo.meta} desativado={!gestao} alterar={v => alterar({ meta: v })} />
            {gestao && <Numero titulo="Verba aprovada (R$)" valor={proximo.verba} alterar={v => alterar({ verba: v })} />}
          </div>
        </section>
        <Capacidade plano={proximo} alterar={alterar} gestao={gestao} />
        <section className="mp-grupo" id="mp-datas">
          <h3>Frentes e prazos</h3>
          <div className="mk-row">
            {proximo.trilhas.map(t => <button type="button" key={t.id} className="mk-quiet" aria-pressed={t.id === selecionada.id}
              onClick={() => setTrilhaId(t.id)}>{t.titulo || 'Sem nome'}</button>)}
            <button type="button" className="mk-quiet" onClick={adicionar} disabled={proximo.trilhas.length >= 12}><Plus size={14} /> Frente</button>
          </div>
          <DatasTrilha trilha={selecionada} acoes={acoes} edicoes={edicoes} gestao={gestao} folgas={proximo.folgas}
            alterar={patch => alterar({ trilhas: proximo.trilhas.map(t => t.id === selecionada.id ? { ...t, ...patch } : t) })} />
        </section>
      </fieldset>}
      <footer>
        {erro && <p role="alert" className="mp-atencao">{erro}</p>}
        <div className="mk-row">
          <button type="button" className="mk-quiet" disabled={ocupado} onClick={revisando ? () => setRevisando(false) : fechar}>{revisando ? 'Voltar ao plano' : 'Cancelar'}</button>
          <button type="submit" disabled={ocupado} className="mk-primary"><Check size={15} />{revisando ? 'Confirmar e salvar' : mudancas.length ? 'Conferir mudanças' : 'Salvar plano'}</button>
        </div>
      </footer>
    </form>
  </dialog>;
}
