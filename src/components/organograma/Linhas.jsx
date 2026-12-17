import { ResultadoPessoa, TotalSetor } from './IndicadoresCartoes.jsx';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Crown,
  GripVertical,
  Link2,
  Move,
  Pencil,
  Plus,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import { useArrasteLinhas } from './arraste-linhas.js';
import { assinatura, moverNaLinha, pendenciasDaTroca, trocarLinhas } from './linhas.mjs';
import { funcaoChefia } from './chefia.mjs';
import { combina } from './estrutura.mjs';
import { Lotacao } from './CartaoRH.jsx';
import { sugerida, origem as origemRH } from './cadastro.mjs';
import { Iniciais } from './Detalhe.jsx';
import { IconeSetor } from './Setor.jsx';
import { normalizar } from './organograma-motor.mjs';
import './linhas.css';

function Pessoa({ p, setor, ativa, marca, pegar, escolher, bloqueado }) {
  const chefia = funcaoChefia(setor, p);
  const funcao = chefia === 'Líder' && setor.id === 'diretoria' && p.cargo === 'Diretor' ? 'Diretor' : chefia;
  const grupo = setor.equipes?.find((g) => g.membros.includes(p.id))?.nome;
  const detalhe = [funcao || p.cargo, grupo].filter(Boolean).join(' · ');
  const origem = { tipo: 'pessoa', id: p.id, setor: setor.id, nome: p.nome, foto: p.foto };
  return (
    <button
      type="button"
      className="ov-ficha-linha"
      data-linha-pessoa={p.id}
      aria-label={'Mover ' + p.nome}
      aria-description={setor.nome + ' · ' + detalhe}
      aria-pressed={ativa}
      data-marca={marca}
      data-chefia={funcao || undefined}
      title={[p.nome, p.cargo, funcao, grupo, sugerida(p) && origemRH(p)].filter(Boolean).join(' · ')}
      disabled={bloqueado}
      onPointerDown={(e) => pegar(e, origem)}
      onClick={() => escolher(origem)}
    >
      <Iniciais nome={p.nome} foto={p.foto} />
      <span className="ov-identificacao">
        <b>
          {p.nome}
          {sugerida(p) && <i className="rh-sugestao" aria-label="Setor proposto" title={origemRH(p)} />}
        </b>
        <small>
          {funcao && <Crown aria-hidden="true" />}
          {detalhe}
        </small>
        <ResultadoPessoa id={p.rhId} />
      </span>
      <span className="ov-pega">
        <GripVertical aria-hidden="true" />
      </span>
    </button>
  );
}

export default function CartoesSetores({
  estado,
  setores,
  aoAutomatico,
  gerenciarVinculos,
  editar,
  salvando,
  envio,
  servico,
  children,
}) {
  const [busca, buscar] = useState('');
  const [escolha, selecionar] = useState(null);
  const [ultimo, memorizar] = useState(null);
  const [aviso, avisar] = useState('');
  const [erro, falha] = useState('');
  const assinaturaAtual = useMemo(() => assinatura(estado), [estado]);
  const podeDesfazer = ultimo?.depois === assinaturaAtual;
  const bloqueado = salvando || !!envio?.erro;
  const porId = useMemo(() => new Map(setores.map((s) => [s.id, s])), [setores]);
  const termo = normalizar(busca);
  const encontrados = termo ? setores.filter((s) => combina(s, termo)) : setores;
  // Buscar aproxima a origem sem remover os demais destinos.
  const ordem = termo ? [...encontrados, ...setores.filter((s) => !encontrados.includes(s))] : setores;

  function limpar() {
    selecionar(null);
    falha('');
    avisar('');
  }
  useEffect(() => {
    if (!escolha) return;
    const cancelar = (e) => {
      if (e.key === 'Escape') selecionar(null);
    };
    window.addEventListener('keydown', cancelar);
    return () => window.removeEventListener('keydown', cancelar);
  }, [escolha]);
  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => avisar(''), 4500);
    return () => clearTimeout(timer);
  }, [aviso]);

  function soltar(origem, { setor, antes = '' }) {
    if (bloqueado) return;
    limpar();
    const destino = porId.get(setor);
    if (!destino || origem.base !== assinaturaAtual) {
      falha('O quadro mudou. Escolha o cartão novamente.');
      return;
    }
    const em = new Date().toISOString();
    const troca = origem.tipo === 'setor';
    try {
      const novo = troca
        ? trocarLinhas(estado, origem.id, setor, em)
        : moverNaLinha(estado, origem.id, setor, antes, em);
      if (novo === estado) return;
      const transferir = !troca && setor !== origem.setor;
      const perdas = transferir ? pendenciasDaTroca(estado, origem.id, setor) : [];
      const oculta = transferir && servico?.temCoberturaOculta?.(origem.id);
      if (oculta) perdas.push('cobertura de pessoa fora do organograma');
      if (
        perdas.length &&
        !window.confirm(
          'Mover ' +
            origem.nome +
            ' para ' +
            destino.nome +
            '?\n\nA transferência remove do organograma estes vínculos da pessoa: ' +
            perdas.join(', ') +
            '. O RH permanece intacto.' +
            (oculta ? ' Essa transferência não pode ser desfeita aqui.' : '')
        )
      )
        return;
      aoAutomatico(novo);
      memorizar(oculta ? null : { antes: estado, depois: assinatura(novo) });
      avisar(
        troca
          ? 'Cartões trocados. Hierarquia preservada.'
          : transferir
            ? origem.nome + ' → ' + destino.nome
            : 'Ordem da equipe atualizada.'
      );
      if (troca) buscar('');
    } catch (e) {
      falha(e.message);
    }
  }
  function desfazer() {
    if (!podeDesfazer || bloqueado) return;
    limpar();
    const entrada = { em: new Date().toISOString(), acao: 'Troca desfeita nos cartões' };
    aoAutomatico({ ...ultimo.antes, historico: [entrada, ...estado.historico] });
    memorizar(null);
    avisar('Troca desfeita.');
  }
  const { arraste, pegar, fantasma, eventos } = useArrasteLinhas(soltar, limpar, bloqueado);
  const iniciar = (e, origem) => pegar(e, { ...origem, base: assinaturaAtual });
  const ativa = arraste?.origem || escolha;
  const troca = ativa?.tipo === 'setor';
  const alvo = arraste?.alvo;
  const selecionarCartao = (origem) => {
    if (escolha?.tipo === 'pessoa' && origem.tipo === 'pessoa' && origem.id !== escolha.id) {
      // No toque e no teclado, ocupar a posição do cartão escolhido, nos dois sentidos.
      const ids = porId.get(origem.setor).equipe.map((p) => p.id);
      const destino = ids.indexOf(origem.id);
      const antes = ids.indexOf(escolha.id) < destino ? ids[destino + 1] || '' : origem.id;
      return soltar(escolha, { setor: origem.setor, antes });
    }
    limpar();
    if (escolha?.tipo !== origem.tipo || escolha?.id !== origem.id)
      selecionar({ ...origem, base: assinaturaAtual });
  };
  const acao = troca ? 'Trocar com ' : 'Mover para ';
  return (
    <div className="ov-linhas">
      <div className="ov-mapbar">
        <label className="ov-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar setor ou pessoa"
            placeholder="Buscar setor ou pessoa"
            value={busca}
            onChange={(e) => buscar(e.target.value)}
          />
        </label>
        <div className="ov-ferramentas-linhas">
          <button
            type="button"
            className="ov-btn"
            aria-label="Desfazer troca"
            disabled={!podeDesfazer || bloqueado}
            onClick={desfazer}
          >
            <Undo2 />
            Desfazer
          </button>
          <button
            type="button"
            className="ov-btn"
            onClick={() => {
              limpar();
              editar('setores');
            }}
            disabled={bloqueado}
          >
            <Plus />
            Novo setor
          </button>
          {children}
        </div>
      </div>
      <div className="ov-hint ov-instrucao-linhas" aria-live="polite">
        {escolha ? (
          <>
            <ArrowRight aria-hidden="true" />
            <span>
              <strong>{escolha.nome}</strong> ·{' '}
              {troca
                ? 'Escolha o cartão para trocar de lugar.'
                : 'Escolha o setor de destino ou a nova posição.'}
            </span>
            <button className="ov-btn" onClick={limpar}>
              <X />
              Cancelar
            </button>
          </>
        ) : (
          <>
            <Move aria-hidden="true" />
            <span>
              Arraste uma pessoa para outro cartão ou toque nela e escolha o setor. Para trocar os cartões de
              lugar, arraste pelo título.
            </span>
          </>
        )}
        {termo && (
          <strong role="status">
            {encontrados.length ? 'Resultados no início · ' + encontrados.length : 'Nenhum resultado'}
          </strong>
        )}
      </div>
      {erro && (
        <p role="alert" className="ov-warn">
          {erro}
        </p>
      )}
      <div className="ov-quadro-linhas" {...eventos} data-arrastando={!!arraste || undefined}>
        {ordem.map((s) => {
          const inicio = { tipo: 'setor', id: s.id, setor: s.id, nome: s.nome };
          const selecionado = troca && ativa.id === s.id;
          const podeReceber = !!escolha && escolha.setor !== s.id;
          return (
            <section
              key={s.id}
              aria-label={s.nome}
              className="ov-linha-setor"
              data-linha-setor={s.id}
              data-area={s.area}
              data-encontrado={(!!termo && encontrados.includes(s)) || undefined}
              data-alvo={alvo?.setor === s.id || undefined}
            >
              <button
                className="ov-nome-linha"
                type="button"
                aria-label={'Mover cartão de ' + s.nome}
                aria-pressed={selecionado}
                title="Arraste para trocar os cartões sem mudar a hierarquia"
                data-mover-linha={s.id}
                disabled={bloqueado || podeReceber}
                onPointerDown={(e) => iniciar(e, inicio)}
                onClick={() => selecionarCartao(inicio)}
              >
                <span className="ov-pega">
                  <GripVertical aria-hidden="true" />
                </span>
                <IconeSetor id={s.id} />
                <b className="ov-titulo-linha">{s.nome}</b>
              </button>
              {gerenciarVinculos && !escolha && (
                <button
                  type="button"
                  className="ov-linha-editar ov-linha-elo"
                  title="Gerenciar vínculos"
                  aria-label={'Gerenciar vínculos de ' + s.nome}
                  disabled={bloqueado}
                  onClick={() => gerenciarVinculos(s.id)}
                >
                  <Link2 />
                </button>
              )}
              {podeReceber ? (
                <button
                  type="button"
                  className="ov-destino-linha"
                  title={acao + s.nome}
                  aria-label={acao + s.nome}
                  disabled={bloqueado}
                  onClick={() => soltar(escolha, { setor: s.id })}
                >
                  {troca ? <ArrowRightLeft /> : <ArrowRight />}
                </button>
              ) : (
                <button
                  type="button"
                  className="ov-linha-editar"
                  title={'Editar ' + s.nome}
                  aria-label={'Editar setor ' + s.nome}
                  disabled={bloqueado}
                  onClick={() => {
                    limpar();
                    editar('setores', s);
                  }}
                >
                  <Pencil />
                </button>
              )}
              <TotalSetor setor={s} />
              <div className="ov-linha-equipe">
                {s.equipe.map((p) => (
                  <Pessoa
                    key={p.id}
                    p={p}
                    setor={s}
                    pegar={iniciar}
                    escolher={selecionarCartao}
                    bloqueado={bloqueado || podeReceber}
                    ativa={!troca && ativa?.id === p.id}
                    marca={alvo?.marca === p.id ? (alvo.depois ? 'depois' : 'antes') : undefined}
                  />
                ))}
                {!s.equipe.length && (
                  <div className="ov-destino-vazio">
                    <Plus />
                    Solte uma pessoa aqui
                  </div>
                )}
              </div>
              <Lotacao s={s} />
            </section>
          );
        })}
        <div ref={fantasma} className="ov-arraste-linha" hidden={!arraste} aria-hidden="true">
          {arraste?.origem.tipo === 'pessoa' && (
            <Iniciais nome={arraste.origem.nome} foto={arraste.origem.foto} />
          )}
          <strong>{arraste?.origem.nome}</strong>
          <span>
            {alvo
              ? (troca ? acao : alvo.setor === ativa?.setor ? 'Reordenar em ' : acao) +
                porId.get(alvo.setor)?.nome
              : 'Solte sobre um cartão'}
          </span>
        </div>
      </div>
      {aviso && !envio?.erro && (
        <div className="ov-retorno-linha" role="status">
          <span>{aviso}</span>
          {podeDesfazer && (
            <button type="button" onClick={desfazer} disabled={bloqueado}>
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
  );
}
