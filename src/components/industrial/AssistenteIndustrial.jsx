import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, FileSearch, MessageCircle, Send, ShieldCheck, TriangleAlert } from 'lucide-react';
import { confirmarRequisitos, lerManualIndustrial, responderIndustrial } from '../../lib/assistente-industrial.mjs';
import './assistente-industrial.css';

const exemplos = [
  'Quem está homologado?', 'Quais certificados vencem em 60 dias?',
  'Quem pode trabalhar em altura?', 'Tenho equipe de 5 pessoas amanhã?',
  'Qual treinamento priorizar?', 'Quanto precisamos investir?',
  'Quais clientes estão sem equipe?',
];

function Consulta({ dados }) {
  const [texto, editar] = useState('');
  const [pergunta, enviar] = useState('');
  const [ampliar, expandir] = useState(false);
  const resposta = pergunta ? responderIndustrial(pergunta, dados) : null;
  const perguntar = valor => { enviar(valor.trim()); editar(''); expandir(false); };
  return <div className="iah-consulta">
    <form onSubmit={e => { e.preventDefault(); if (texto.trim()) perguntar(texto); }}>
      <input aria-label="Pergunta sobre a equipe" type="text" maxLength={240} autoComplete="off"
        value={texto} onChange={e => editar(e.target.value)} placeholder="Pergunte sobre a equipe ou os prazos"/>
      <button type="submit" disabled={!texto.trim()} aria-label="Consultar"><Send size={17}/></button>
    </form>
    <div aria-live="polite">
      {resposta && <section className="iah-resposta">
        <small>{pergunta}</small>
        <h4>{resposta.titulo}</h4>
        {!!resposta.linhas.length && <ul>{resposta.linhas.slice(0, ampliar ? undefined : 8).map((linha, i) =>
          <li key={i}>{linha}</li>)}</ul>}
        {resposta.linhas.length > 8 && <button className="iah-link" onClick={() => expandir(!ampliar)} type="button">
          {ampliar ? 'Mostrar menos' : 'Ver todos os resultados (' + resposta.linhas.length + ')'}</button>}
        {resposta.nota && <p>{resposta.nota}</p>}
        <small>{resposta.fonte}</small>
      </section>}
    </div>
    <div className="iah-atalhos">
      <strong>Consultas rápidas</strong>
      {exemplos.map(frase => <button type="button" key={frase} onClick={() => perguntar(frase)}>
        {frase}<ArrowUpRight size={15}/>
      </button>)}
    </div>
  </div>;
}

function Trecho({ citacao }) {
  return <blockquote className="iah-trecho">
    <b>Pág. {citacao.pagina}{citacao.tipo && ' · ' + citacao.tipo}</b>
    <span>{citacao.trecho}</span>
    {citacao.ressalva && <small>Confira possíveis condições ou dispensas neste trecho.</small>}
  </blockquote>;
}

function Manual({ unidade, podeEditar, aoAdicionar }) {
  const [leitura, definirLeitura] = useState(null);
  const [progresso, atualizar] = useState('');
  const [erro, avisar] = useState('');
  const [sucesso, informar] = useState('');
  const [selecionados, marcar] = useState([]);
  const [revisao, revisar] = useState(null);
  const [salvando, salvar] = useState(false);
  const controlador = useRef(null);
  useEffect(() => () => controlador.current?.abort(), []);
  useEffect(() => { revisar(null); marcar([]); informar(''); }, [unidade?.id, podeEditar]);
  const disponivel = podeEditar && !!unidade && typeof aoAdicionar === 'function' && !salvando;
  async function ler(arquivo) {
    if (!arquivo) return;
    controlador.current?.abort();
    const controle = new AbortController();
    controlador.current = controle;
    definirLeitura(null); atualizar('Abrindo manual…'); avisar(''); informar(''); marcar([]); revisar(null);
    try {
      const resultado = await lerManualIndustrial(arquivo, controle.signal, (p, n) => atualizar('Lendo página ' + p + ' de ' + n));
      if (!controle.signal.aborted) definirLeitura({ ...resultado, arquivo:arquivo.name });
    } catch (e) {
      if (!controle.signal.aborted) avisar(e instanceof RangeError ? e.message :
        'Não foi possível ler o PDF. Confira se o arquivo está íntegro e sem senha.');
    } finally {
      if (!controle.signal.aborted) atualizar('');
    }
  }
  function alterar(codigo, ativo) {
    revisar(null); avisar(''); informar('');
    marcar(anteriores => ativo ? [...anteriores, codigo] : anteriores.filter(c => c !== codigo));
  }
  const confirmados = confirmarRequisitos({ unidade, analise:leitura, selecionados, revisao, podeEditar:disponivel });
  async function aplicar() {
    if (!confirmados.length) return;
    salvar(true); avisar('');
    try {
      const resposta = await aoAdicionar(unidade.id, confirmados);
      if (resposta === false) throw new Error();
      informar('Requisitos enviados à ficha da unidade. Confira a confirmação de salvamento no painel.');
      revisar(null); marcar([]);
    } catch {
      avisar('Não foi possível confirmar a atualização. Confira a ficha antes de repetir.');
    } finally { salvar(false); }
  }
  return <section className="iah-manual">
    <label className="iah-arquivo"><FileSearch size={21}/>
      <span><strong>Selecionar manual em PDF</strong><small>Até 20 MB e 250 páginas com texto</small></span>
      <input type="file" accept=".pdf,application/pdf" disabled={salvando}
        onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ''; ler(arquivo); }}/>
    </label>
    <small>O PDF fica no navegador. Cada indicação precisa de revisão antes de entrar na ficha.</small>
    {progresso && <div role="status">{progresso} <button type="button" className="iah-link"
      onClick={() => { controlador.current?.abort(); atualizar(''); }}>Cancelar</button></div>}
    {!!erro && <p className="iah-aviso" role="alert">{erro}</p>}
    {leitura && <>
      <div><strong>{leitura.arquivo}</strong>
        <small>{leitura.total} pág. · {leitura.nrs.length} NRs identificadas por código</small></div>
      {!!leitura.semTexto.length && <p className="iah-aviso"><TriangleAlert size={15}/> Sem texto legível nas páginas {leitura.semTexto.join(', ')}. Confira as imagens no original.</p>}
      {!leitura.nrs.length && <p>Não identifiquei códigos de NR no texto. Consulte o documento original antes de definir os requisitos.</p>}
      {leitura.nrs.map(item => {
        const existe = unidade?.requisitos?.includes(item.codigo);
        return <div className="iah-requisito" key={item.codigo}>
          <label><input type="checkbox" disabled={!disponivel || existe || !item.aceito}
            checked={!!existe || selecionados.includes(item.codigo)} onChange={e => alterar(item.codigo,e.target.checked)}/>
            <strong>{item.codigo}</strong>
            {existe ? 'Já cadastrada' : !item.aceito ? 'Avaliar fora do catálogo' : 'Revisar aplicabilidade'}
          </label>
          <Trecho citacao={item.referencias[0]}/>
          {item.codigo === 'NR-35' && <small>A simulação com NR-35 também confere o registro de autorização para altura.</small>}
          {item.ocorrencias > 1 && <details>
            <summary>Outras menções ({item.ocorrencias - 1}) <ChevronDown size={13}/></summary>
            {item.referencias.slice(1).map((r,i) => <Trecho key={i} citacao={r}/>)}
            {item.ocorrencias > item.referencias.length && <p>Exibindo as oito primeiras menções. Consulte o restante no PDF.</p>}
          </details>}
        </div>;
      })}
      {!!leitura.destaques.length && <details className="iah-destaques">
        <summary>Prazos e documentos citados ({leitura.totalDestaques}) <ChevronDown size={13}/></summary>
        <small>Confira o contexto no manual. As datas não são cadastradas automaticamente.</small>
        {leitura.destaques.map((d,i) => <Trecho key={i} citacao={d}/>)}
        {leitura.totalDestaques > leitura.destaques.length && <p>Exibindo os 60 primeiros trechos.</p>}
      </details>}
      {sucesso && <p role="status">{sucesso}</p>}
      {leitura.nrs.length > 0 && (!podeEditar ? <p>Seu perfil pode consultar o manual.</p> :
        !unidade ? <p>Selecione uma unidade acima para revisar os requisitos.</p> :
        <div className="iah-confirmacao">
          <strong>{unidade.nome} · {unidade.unidade}</strong>
          <small>Marque somente requisitos gerais da unidade. Use o simulador para exigências que dependem do serviço.</small>
          {!!selecionados.length && <label>
            <input type="checkbox" checked={confirmados.length > 0} disabled={salvando}
              onChange={e => revisar(e.target.checked ? { unidadeId:unidade.id, arquivo:leitura, codigos:[...selecionados].sort() } : null)}/>
            Conferi os trechos e confirmo a exigência de {selecionados.join(', ')} nesta unidade.
          </label>}
          <button type="button" disabled={!confirmados.length} onClick={aplicar}><ShieldCheck size={16}/>
            {salvando ? 'Atualizando…' : 'Adicionar à unidade (' + selecionados.length + ')'}</button>
        </div>)}
    </>}
  </section>;
}

export default function AssistenteIndustrial(props) {
  const { unidades = [], podeEditar, aoAdicionar } = props;
  const [modo, selecionar] = useState('consultas');
  const [id, escolher] = useState(unidades.length === 1 ? unidades[0].id : '');
  const unidade = unidades.find(u => u.id === id);
  return <div className="iah-painel">
    <div className="iah-abas" role="group" aria-label="Modos do assistente">
      <button type="button" aria-pressed={modo === 'consultas'} onClick={() => selecionar('consultas')}><MessageCircle size={16}/>Consultar</button>
      <button type="button" aria-pressed={modo === 'manual'} onClick={() => selecionar('manual')}><FileSearch size={16}/>Ler manual</button>
    </div>
    <label className="iah-unidade">Indústria e unidade
      <select value={unidade?.id || ''} onChange={e => escolher(e.target.value)}>
        <option value="">{modo === 'manual' ? 'Escolha a unidade' : 'Todas as unidades'}</option>
        {unidades.map(u => <option key={u.id} value={u.id}>{u.nome} · {u.unidade}</option>)}
      </select>
    </label>
    <div hidden={modo !== 'consultas'}><Consulta dados={{ ...props, unidadeId:unidade?.id || '' }}/></div>
    <div hidden={modo !== 'manual'}>
      <Manual unidade={unidade} podeEditar={podeEditar} aoAdicionar={aoAdicionar}/>
    </div>
    <small className="iah-nota">Análise local por regras e termos. A liberação definitiva cabe à unidade e à equipe de segurança.</small>
  </div>;
}
