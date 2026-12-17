import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { pdfOrganograma, pintar, pngOrganograma } from './arquivo-vetorial.mjs';
import { prepararPaginas } from './paginas-organograma.mjs';
import { medirProjecao } from './mapa-exportacao.mjs';
import { recortarLinhas } from './visoes-pessoais.mjs';
import './impressao.css';

const proximoQuadro = () => new Promise(resolve => requestAnimationFrame(resolve));
const vazio = {};
function informacoes({ caixas, tracos }, data) {
  const setores = caixas.map(c => c.setor);
  const pessoas = setores.flatMap(s => s.equipe);
  const indicadores = [...caixas, ...pessoas].flatMap(o => o.indicadores || []);
  return [
    'Setores', tracos.length > 0 && 'ligações', pessoas.some(p => p.funcao) && 'lideranças',
    pessoas.some(p => p.nome) && 'nomes', pessoas.some(p => p.foto) && 'fotos',
    pessoas.some(p => p.cargo) && 'cargos', setores.some(s => s.grupos.length) && 'equipes',
    setores.some(s => s.quantidade != null) && 'quantidades',
    setores.some(s => s.lotacao != null) && 'lotação prevista',
    setores.some(s => s.cobertura > 0) && 'cobertura', setores.some(s => s.vagas > 0) && 'vagas',
    data && 'data do RH', ...new Set(indicadores.map(i => i.nome.split(' · ')[0].toLowerCase())),
  ].filter(Boolean).join(', ') + '.';
}

function Pagina({ paginas }) {
  const ref = useRef(null);
  const [indice, ir] = useState(0);
  const [ampliar, mudarZoom] = useState(false);
  const i = Math.min(paginas.length - 1, indice);
  const pagina = paginas[i];
  useLayoutEffect(() => {
    pintar(ref.current, pagina, Math.min(ampliar ? 3 : 2, 2500 / pagina.w));
  }, [pagina, ampliar]);
  return (
    <>
      <div className="ovx-folha" data-ampliar={ampliar}>
        <canvas ref={ref} aria-label={'Prévia da página ' + (i + 1)} />
      </div>
      <div className="ovx-paginacao">
        <button aria-label="Página anterior" disabled={i === 0} onClick={() => ir(i - 1)}><ChevronLeft /></button>
        <span aria-live="polite">{i + 1} de {paginas.length}</span>
        <button aria-label="Próxima página" disabled={i === paginas.length - 1} onClick={() => ir(i + 1)}><ChevronRight /></button>
        <button onClick={() => mudarZoom(!ampliar)} aria-pressed={ampliar}>
          {ampliar ? <ZoomOut /> : <ZoomIn />}{ampliar ? 'Ajustar' : 'Ampliar'}
        </button>
      </div>
    </>
  );
}

function Previa({ setores, setoresExpandidos = setores, campos = vazio, dataRH, mapaRef, renderMapa, fechar }) {
  const dialogo = useRef(null);
  const medicao = useRef(null);
  const [modo, trocarModo] = useState('atual');
  const [escolha, selecionar] = useState([]);
  const [papel, definirPapel] = useState('A3');
  const [orientacao, orientar] = useState('auto');
  const [formato, formatar] = useState('PDF');
  const [dividir, paginar] = useState(false);
  const [relatorio, anexar] = useState(false);
  const [resultado, concluir] = useState(null);
  const [baixando, aguardar] = useState(false);
  const [falha, avisar] = useState('');
  const pdf = formato === 'PDF';
  const data = campos.datas ? dataRH : '';
  const atual = modo === 'atual';
  const [temMapa] = useState(() => !!mapaRef?.current?.querySelector('[data-ramo], [data-cartao]'));
  const usarTela = atual && temMapa;

  const lista = useMemo(() => {
    if (modo === 'atual') return setores;
    if (modo === 'inteiro') return setoresExpandidos;
    return recortarLinhas(setoresExpandidos.filter(s => escolha.includes(s.id)), campos);
  }, [campos, escolha, modo, setores, setoresExpandidos]);

  useLayoutEffect(() => {
    const el = dialogo.current;
    el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    let cancelar = false;
    async function medir() {
      try {
        await document.fonts?.ready;
        // Deixa o observador da árvore posicionar os fios depois dos cartões.
        await proximoQuadro();
        await proximoQuadro();
        await proximoQuadro();
        if (cancelar) return;
        const mapa = usarTela ? mapaRef.current : medicao.current;
        const modelo = await medirProjecao(mapa, lista, campos, usarTela);
        if (!cancelar) concluir({ lista, campos, modo, modelo });
      } catch {
        if (!cancelar) concluir({ lista, campos, modo, erro: 'Sem desenho neste recorte. Ajuste o mapa ou escolha outros setores.' });
      }
    }
    if (lista.length) medir();
    return () => { cancelar = true; };
  }, [lista, campos, mapaRef, usarTela, modo]);

  // Não disponibilizar o arquivo anterior, nem por um quadro, após trocar o recorte.
  const recorte = resultado?.lista === lista && resultado.campos === campos && resultado.modo === modo ? resultado : null;
  const modelo = recorte?.modelo;
  const paginas = useMemo(() => modelo && prepararPaginas(modelo, {
    campos, papel, orientacao, dividir: pdf && dividir, relatorio: pdf && relatorio, dataRH: data,
  }), [modelo, campos, papel, orientacao, pdf, dividir, relatorio, data]);
  async function baixar() {
    if (!paginas || baixando) return;
    aguardar(true);
    avisar('');
    try {
      const arquivo = pdf ? pdfOrganograma(paginas) : await pngOrganograma(paginas[0]);
      if (!dialogo.current?.open) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(arquivo);
      link.download = 'organograma-impresilk.' + formato.toLowerCase();
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      avisar('Não foi possível gerar o arquivo. Tente outro formato ou papel.');
    } finally {
      aguardar(false);
    }
  }
  return (
    <dialog ref={dialogo} className="ovx" onCancel={e => { e.stopPropagation(); fechar(); }} aria-labelledby="ovx-titulo">
      <div className="ovx-topo">
        <h2 id="ovx-titulo">Exportar organograma</h2>
        <button aria-label="Fechar prévia" onClick={fechar}><X /></button>
      </div>
      <div className="ovx-corpo">
        <fieldset className="ovx-opcoes" disabled={baixando}>
          <label>Conteúdo
            <select value={modo} onChange={e => trocarModo(e.target.value)}>
              <option value="atual">Como estou vendo</option>
              <option value="inteiro">Mapa inteiro expandido</option>
              <option value="selecao">Somente setores selecionados</option>
            </select>
          </label>
          {modo === 'selecao' ? (
            <div className="ovx-setores" role="group" aria-label="Incluir setores">
              {setoresExpandidos.map(s => (
                <label key={s.id}>
                  <input type="checkbox" checked={escolha.includes(s.id)}
                    onChange={e => selecionar(e.target.checked ? [...escolha, s.id] : escolha.filter(id => id !== s.id))} />
                  {s.nome}
                </label>
              ))}
            </div>
          ) : <p>{atual && temMapa
            ? 'O recorte inclui os cartões visíveis por inteiro e as ligações entre eles.'
            : 'O desenho inclui os setores permitidos pela visão, mesmo fora da tela.'}</p>}
          <label>Formato
            <select value={formato} onChange={e => formatar(e.target.value)}>
              <option value="PDF">PDF vetorial</option><option value="PNG">PNG em alta resolução</option>
            </select>
          </label>
          <div className="ovx-dupla">
            <label>Papel
              <select value={papel} onChange={e => definirPapel(e.target.value)}><option>A3</option><option>A4</option></select>
            </label>
            <label>Orientação
              <select value={orientacao} onChange={e => orientar(e.target.value)}>
                <option value="auto">Automática</option><option value="paisagem">Paisagem</option><option value="retrato">Retrato</option>
              </select>
            </label>
          </div>
          {pdf && <>
            <label>Páginas
              <select value={dividir ? 'dividir' : 'unica'} onChange={e => paginar(e.target.value === 'dividir')}>
                <option value="unica">Ajustar em uma página</option>
                <option value="dividir">Mapa geral e detalhes ampliados</option>
              </select>
            </label>
            <label className="ovx-anexo">
              <input type="checkbox" checked={relatorio} onChange={e => anexar(e.target.checked)} />
              Anexar lotação e equipes
            </label>
          </>}
          {modelo && <div className="ovx-resumo"><strong>Dados incluídos</strong><p>{informacoes(modelo, data)}</p></div>}
        </fieldset>
        <div className="ovx-previa">
          {paginas ? <Pagina key={[modo, papel, orientacao, formato, dividir, relatorio].join('/')} paginas={paginas} /> :
            <p role="status">{!lista.length ? 'Escolha ao menos um setor.' : recorte?.erro || 'Preparando prévia…'}</p>}
        </div>
      </div>
      <div className="ovx-fim">
        {falha && <span role="alert">{falha}</span>}
        <button onClick={fechar}>Cancelar</button>
        <button className="ovx-baixar" disabled={!paginas || baixando} onClick={baixar}>
          <Download />{baixando ? 'Gerando…' : 'Baixar ' + formato}
        </button>
      </div>
      {!usarTela && lista.length > 0 && (
        <div className="ov ovx-medicao" ref={medicao} aria-hidden="true" inert="">{renderMapa?.(lista)}</div>
      )}
    </dialog>
  );
}

export function Imprimir(props) {
  const [aberto, abrir] = useState(false);
  return (
    <>
      <button type="button" className="ov-btn" aria-haspopup="dialog" title="Salvar em PDF ou PNG" onClick={() => abrir(true)}>
        <Download /> Exportar
      </button>
      {aberto && createPortal(<Previa {...props} fechar={() => abrir(false)} />, document.fullscreenElement || document.body)}
    </>
  );
}
