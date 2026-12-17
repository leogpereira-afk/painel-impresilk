import { useId, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Pencil,
  Check,
  ChevronRight,
  Link2,
  Link2Off,
  MousePointer2,
  Search,
  X,
} from 'lucide-react';
import { normalizar } from './organograma-motor.mjs';
import { caminhoSetor } from './vinculos.mjs';
import { listarVinculos } from './multivinculos.mjs';
import { proposta, motivoEscolha, iniciarVinculo } from './proposta-vinculo.mjs';
import { CaminhosAdicionais, igualVinculo, PontaPrincipal, rotuloVinculo } from './LinhasAdicionais.jsx';
import { conexoes } from './conexoes.mjs';
import { cartao } from './mapa.mjs';
import './ligacoes-mapa.css';

function BuscaSetor({ setores, origem, escolher, modo, estrutura }) {
  const [busca, buscar] = useState('');
  const [aberta, abrir] = useState(false);
  const lista = setores
    .filter((s) => normalizar(s.nome).includes(normalizar(busca)))
    .map((s) => ({
      ...s,
      motivo: origem ? motivoEscolha(estrutura, modo, s.id) : '',
    }))
    .sort((a, b) => Number(!!a.motivo) - Number(!!b.motivo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const nome = !origem
    ? 'Buscar setor de origem'
    : modo.relacao === 'lateral'
      ? 'Buscar parceiro'
      : 'Buscar superior';
  return (
    <div
      className="ov-vx-busca"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) abrir(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const itens = [...e.currentTarget.querySelectorAll('input,button:not(:disabled)')];
        itens[itens.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
      }}
    >
      <Search />
      <input
        type="search"
        placeholder={nome}
        aria-label={nome}
        value={busca}
        autoComplete="off"
        onFocus={() => abrir(true)}
        onClick={() => abrir(true)}
        onChange={(e) => {
          buscar(e.target.value);
          abrir(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && aberta && lista[0] && !lista[0].motivo) {
            e.preventDefault();
            escolher(lista[0].id);
          }
        }}
      />
      {aberta && (
        <div className="ov-vx-opcoes">
          {!lista.length && <small>Nenhum setor encontrado.</small>}
          {lista.map((s) => (
            <button key={s.id} disabled={!!s.motivo} onClick={() => escolher(s.id)}>
              {s.nome}
              {s.motivo && <small>{s.motivo}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TipoRelacao({ modo, mudar, origem }) {
  const principal = modo.anterior?.tipo === 'principal';
  return (
    <>
      {!principal && (
        <label className="ov-vl-tipo">
          <span>Tipo de vínculo</span>
          <select
            aria-label="Tipo de vínculo"
            value={modo.relacao}
            onChange={(e) => mudar({ ...modo, relacao: e.target.value })}
          >
            {!origem.pai && !modo.anterior && <option value="principal">Chefia principal</option>}
            <option value="funcional">Chefia funcional</option>
            <option value="lateral">Colaboração lateral</option>
          </select>
        </label>
      )}
      {modo.relacao !== 'principal' && (
        <label className="ov-vl-descricao">
          <span>Descrição opcional</span>
          <input
            aria-label="Descrição opcional"
            maxLength={120}
            value={modo.descricao || ''}
            placeholder="Ex. Apoio nas entregas"
            onChange={(e) => mudar({ ...modo, descricao: e.target.value })}
          />
        </label>
      )}
    </>
  );
}

function Vinculo({ vinculo: v, porId, link, mudar, editar, rotulos, marcado }) {
  const de = porId.get(v.origemId),
    para = porId.get(v.destinoId);
  const base = { id: v.origemId, relacao: v.tipo, anterior: v, descricao: v.descricao };
  const alterar = v.tipo === 'principal' ? 'Trocar superior principal' : 'Editar vínculo';
  const nome = de.nome + ' e ' + para.nome;
  return (
    <div className="ov-vl-item" data-marcado={marcado || undefined}>
      <div className="ov-vx-relacao">
        {rotulos && <span data-tipo={v.tipo}>{rotuloVinculo[v.tipo]}</span>}
        {link(de)}
        <span>{v.tipo === 'lateral' ? '↔' : '→'}</span>
        {link(para)}
        {rotulos && v.descricao && <small>{v.descricao}</small>}
      </div>
      {editar && (
        <div className="ov-vl-acoes">
          <button
            className="ov-btn"
            aria-label={alterar + ' entre ' + nome}
            onClick={() =>
              mudar(
                v.tipo === 'principal'
                  ? { ...base, tipo: 'destino' }
                  : { ...base, tipo: 'previa', pai: v.destinoId }
              )
            }
          >
            <Pencil />
            {alterar}
          </button>
          <button
            className="ov-vx-soltar"
            aria-label={'Remover vínculo entre ' + nome}
            onClick={() => mudar({ ...base, tipo: 'previa', pai: '' })}
          >
            <Link2Off />
            Remover vínculo
          </button>
        </div>
      )}
    </div>
  );
}

export function Faixa({
  modo,
  setores,
  estrutura,
  foco,
  edicao,
  mudar,
  escolher,
  apontar,
  voltar,
  confirmar,
  aviso,
  rotulos = true,
}) {
  const porId = new Map(setores.map((s) => [s.id, s]));
  const origem = porId.get(modo?.id);
  const superior = porId.get(origem?.pai);
  const destino = porId.get(modo?.pai);
  const anterior = modo?.anterior;
  const trilha = rotulos ? caminhoSetor(setores, foco) : [];
  const tipo = modo?.tipo;
  const listando = tipo === 'lista' || tipo === 'linha';
  const vinculos =
    listando && origem
      ? listarVinculos(setores)
          .filter((v) => v.origemId === origem.id || v.destinoId === origem.id)
          .sort((a, b) => Number(igualVinculo(b, modo.selecao)) - Number(igualVinculo(a, modo.selecao)))
      : [];
  const motivo = tipo === 'previa' ? motivoEscolha(estrutura, modo) : '';
  const semDestino =
    tipo === 'destino' && setores.every((s) => motivoEscolha(estrutura, modo, s.id))
      ? 'Não há outro destino válido para esse tipo de vínculo.'
      : '';
  const acao = useRef(null);
  useEffect(() => {
    if (!tipo) return;
    const el = acao.current;
    el.focus({ preventScroll: true });
    const pos = el.getBoundingClientRect();
    if (pos.top < 0 || pos.bottom > window.innerHeight) el.scrollIntoView({ block: 'start' });
  }, [tipo, modo?.id]);
  const link = (s) => (
    <button
      key={s.id}
      className="ov-vx-pulo"
      onClick={() => {
        mudar(null);
        apontar(s.id);
      }}
    >
      {s.nome}
    </button>
  );
  return (
    <div
      ref={acao}
      className="ov-vx-faixa"
      data-etapa={tipo || 'livre'}
      tabIndex={-1}
      aria-label="Ligações entre setores"
      role="group"
    >
      {!modo && (
        <>
          {voltar && (
            <button
              className="ov-vx-voltar"
              onClick={voltar}
              title="Voltar ao setor anterior"
              aria-label="Voltar ao setor anterior"
            >
              <ArrowLeft />
            </button>
          )}
          {trilha.length ? (
            <nav className="ov-vx-caminho" aria-label="Caminho do setor">
              {trilha.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && <ChevronRight />}
                  {link(s)}
                </span>
              ))}
            </nav>
          ) : (
            <span className="ov-vx-dica">
              <MousePointer2 />
              {edicao
                ? 'Mova pelo título. Clique no elo para gerenciar ou arraste um ponto até outro cartão.'
                : 'Selecione uma linha para ver os setores ligados.'}
            </span>
          )}
        </>
      )}
      {listando && origem && (
        <>
          {modo.ids?.length > 1 && (
            <label className="ov-vx-multiplas">
              <span>{modo.ids.length} ligações neste trecho</span>
              <select
                className="ov-vx-trecho"
                aria-label="Ligações neste trecho"
                value={origem.id}
                onChange={(e) => mudar({ ...modo, id: e.target.value })}
              >
                {modo.ids.map((id) => {
                  const s = porId.get(id);
                  return (
                    s && (
                      <option key={id} value={id}>
                        {s.nome} → {porId.get(s.pai)?.nome}
                      </option>
                    )
                  );
                })}
              </select>
            </label>
          )}
          <div className="ov-vx-titulo">
            <b>Vínculos de {origem.nome}</b>
            <small>
              {vinculos.length
                ? (vinculos.length === 1 ? '1 vínculo' : vinculos.length + ' vínculos') +
                  ' · Selecione o nome para localizar o setor.'
                : 'Nenhum vínculo.'}
            </small>
          </div>
          {edicao && (
            <button className="ov-primary" onClick={() => mudar(iniciarVinculo(origem))}>
              <Link2 />
              Adicionar vínculo
            </button>
          )}
          {vinculos.length > 0 && (
            <div className="ov-vl-lista" key={origem.id}>
              {vinculos.map((v) => (
                <Vinculo
                  key={JSON.stringify(v)}
                  vinculo={v}
                  porId={porId}
                  link={link}
                  mudar={mudar}
                  editar={edicao}
                  rotulos={rotulos}
                  marcado={
                    igualVinculo(modo.selecao, v) ||
                    (tipo === 'linha' && v.tipo === 'principal' && v.origemId === origem.id)
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
      {(tipo === 'origem' || tipo === 'destino') && (
        <>
          <div className="ov-vx-titulo" aria-live="polite">
            <b>
              {!origem
                ? 'Qual setor você quer conectar?'
                : (anterior?.tipo === 'principal' ? 'Trocar superior principal de ' : 'Conectar ') +
                  origem.nome}
            </b>
            <small>
              {aviso ||
                semDestino ||
                (origem && superior
                  ? 'Chefia principal atual · ' + superior.nome
                  : 'Selecione um cartão ou busque pelo nome.')}
            </small>
          </div>
          {origem && <TipoRelacao modo={modo} mudar={mudar} origem={origem} />}
          <BuscaSetor
            key={origem?.id || 'busca'}
            setores={setores}
            estrutura={estrutura}
            modo={modo}
            origem={origem}
            escolher={escolher}
          />
        </>
      )}
      {tipo === 'previa' && origem && (
        <>
          <div className="ov-vx-titulo" aria-live="polite">
            <b>
              {destino ? (anterior ? 'Alterar vínculo' : 'Adicionar vínculo') : 'Remover vínculo'} ·{' '}
              {rotuloVinculo[modo.relacao]}
            </b>
            <small>
              {origem.nome} {modo.relacao === 'lateral' ? '↔' : '→'}{' '}
              {destino?.nome || porId.get(anterior?.destinoId)?.nome}
            </small>
            {anterior && destino && (
              <small>
                Anterior · {rotuloVinculo[anterior.tipo]} com {porId.get(anterior.destinoId)?.nome}
              </small>
            )}
            <small>
              {motivo ||
                (modo.relacao !== 'principal'
                  ? 'A chefia principal será mantida.'
                  : destino
                    ? 'A equipe e os subordinados serão mantidos.'
                    : 'O setor ficará sem chefia principal.')}
            </small>
          </div>
          {destino && (
            <>
              <TipoRelacao modo={modo} mudar={mudar} origem={origem} />
              <button className="ov-btn" onClick={() => mudar({ ...modo, tipo: 'destino', pai: undefined })}>
                Trocar destino
              </button>
            </>
          )}
          <button className="ov-primary" disabled={!!motivo || !edicao} onClick={confirmar}>
            <Check />
            Confirmar
          </button>
        </>
      )}
      {modo && (
        <button className="ov-vx-cancelar" onClick={() => mudar(null)}>
          <X />
          {listando ? 'Fechar' : 'Cancelar'}
        </button>
      )}
    </div>
  );
}

export function Linhas({ setores, mapa, tam, foco, modo, mudar, arrasto, puxando, caminho, rotulos = true }) {
  const seta = 'ov-mapa-' + useId().replace(/:/g, '');
  const caixas = useMemo(
    () =>
      setores.map((s) => ({
        ...(arrasto?.id === s.id ? arrasto : mapa[s.id]),
        id: s.id,
        w: cartao.w,
        h: cartao.h,
      })),
    [setores, mapa, arrasto]
  );
  const previa = modo?.tipo === 'previa';
  const atual = modo?.id || foco;
  const destinos = useMemo(() => conexoes(setores, mapa), [setores, mapa]);
  const linhaProposta = useMemo(
    () =>
      previa && modo.relacao === 'principal' && modo.pai
        ? conexoes(
            setores.map((s) => (s.id === modo.id ? { ...s, pai: modo.pai } : s)),
            mapa
          )[modo.id]
        : '',
    [previa, modo, mapa, setores]
  );
  const ativos = setores.filter((s) => destinos[s.id]);
  const origem = puxando && mapa[puxando.id];
  const visual = (s) => {
    const tocado = arrasto && (arrasto.id === s.id || arrasto.id === s.pai);
    const filho = arrasto?.id === s.id ? arrasto : mapa[s.id];
    const pai = arrasto?.id === s.pai ? arrasto : mapa[s.pai];
    const classe =
      previa && modo.anterior?.tipo === 'principal' && s.id === modo.id
        ? 'ov-vx-antiga'
        : s.id === atual || s.pai === atual
          ? 'ativo'
          : atual
            ? 'ov-vx-tenue'
            : '';
    return (
      <path
        key={s.id}
        data-linha={s.id}
        data-origem={s.id}
        data-destino={s.pai}
        data-tipo="principal"
        markerStart={'url(#' + seta + ')'}
        d={tocado ? caminho(pai, filho) : destinos[s.id]}
        className={classe}
      />
    );
  };
  const selecionavel = !arrasto && !puxando && (!modo || modo.tipo === 'linha' || modo.tipo === 'lista');
  const porta = puxando?.face || [cartao.w - 20, 19];
  return (
    <svg
      className="ov-wires"
      width={tam.width}
      height={tam.height}
      role="group"
      aria-label="Ligações no mapa"
    >
      <PontaPrincipal id={seta} />
      {ativos.filter((s) => s.id !== atual && s.pai !== atual).map(visual)}
      {ativos.filter((s) => s.id === atual || s.pai === atual).map(visual)}
      {linhaProposta && <path d={linhaProposta} className="ov-vx-proposta" />}
      {origem && (
        <path
          d={'M' + (origem.x + porta[0]) + ' ' + (origem.y + porta[1]) + ' L' + puxando.x + ' ' + puxando.y}
          className="ov-vx-proposta"
        />
      )}
      {selecionavel &&
        ativos.map((s) => {
          const abrir = (ids) => mudar({ tipo: 'linha', id: s.id, ids });
          return (
            <path
              key={s.id}
              d={destinos[s.id]}
              data-elo={s.id}
              className="ov-vx-toque"
              role="button"
              tabIndex={0}
              aria-label={
                s.nome + (rotulos ? ' responde a ' : ' → ') + setores.find((p) => p.id === s.pai)?.nome
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  abrir([s.id]);
                }
              }}
              onClick={(e) => {
                // Várias linhas podem ocupar o mesmo trecho. Não escolher silenciosamente a última.
                const ids = document
                  .elementsFromPoint(e.clientX, e.clientY)
                  .filter((el) => el.ownerSVGElement === e.currentTarget.ownerSVGElement && el.dataset.elo)
                  .map((el) => el.dataset.elo);
                abrir([...new Set([s.id, ...ids])]);
              }}
            >
              {rotulos && (
                <title>
                  {s.nome} → {setores.find((p) => p.id === s.pai)?.nome} · Chefia principal
                </title>
              )}
            </path>
          );
        })}
      <CaminhosAdicionais
        setores={setores}
        caixas={caixas}
        foco={atual}
        rotulos={rotulos}
        previa={previa && modo.pai ? proposta(modo) : null}
        removendo={previa && modo.anterior}
        selecionar={selecionavel ? (v) => mudar({ tipo: 'lista', id: v.origemId, selecao: v }) : null}
      />
    </svg>
  );
}
