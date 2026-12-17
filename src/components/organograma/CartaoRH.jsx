import { ResultadoPessoa, TotalSetor } from './IndicadoresCartoes.jsx';
import { ChevronRight, Crown, Star, UsersRound, ShieldAlert, UserRoundPlus, Network } from 'lucide-react';
import { IconeSetor } from './Setor.jsx';
import { Farol, Iniciais, quadroDoSetor } from './Detalhe.jsx';
import { chefias, funcaoChefia } from './chefia.mjs';
import { origem, sugerida } from './cadastro.mjs';

function Pessoa({ p, s, gestao = false, compacto = false }) {
  const funcao = funcaoChefia(s, p);
  const Icone = funcao === 'Líder' ? Star : Crown;
  const identificacao = [
    p.nome,
    p.cargo,
    s.campos?.sugestoes === false ? '' : origem(p),
    p.ausente ? 'Ausente' : '',
    p.semEmpresa ? 'Sem empresa informada' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const proposta = sugerida(p);
  return (
    <span data-pessoa={p.id} className={'rh-individuo' + (gestao ? ' rh-chefe' : '')} title={identificacao}>
      {s.campos?.fotos !== false && <Iniciais foto={p.foto} nome={p.nome} />}
      <span className="rh-nome">
        {gestao && (
          <small>
            <Icone aria-hidden="true" />
            {s.campos?.cargos === false ? 'Liderança' : s.id === 'diretoria' && p.cargo === 'Diretor' ? 'Diretor' : funcao}
          </small>
        )}
        <strong>
          {p.nome}
          {proposta && <i className="rh-sugestao" aria-label="Setor proposto" title={origem(p)} />}
        </strong>
        {(s.expandido || (!gestao && !compacto) || (s.id === 'diretoria' && !gestao)) && p.cargo && <small>{p.cargo}</small>}
        {p.ausente && <em>Ausente</em>}
        {p.semEmpresa && <em>Empresa não informada</em>}
        <ResultadoPessoa id={p.rhId} campos={s.campos} />
      </span>
    </span>
  );
}
export function Lotacao({ s }) {
  const c = s.campos;
  if (c && (s.parcialVisao || !c.quantidades || !c.lotacao || !c.vagas)) {
    if (!c.quantidades && !c.lotacao) return null;
    return <span className="ov-lotacao"><span><UsersRound />
      {[c.quantidades && (s.efetivo + (s.efetivo === 1 ? ' pessoa' : ' pessoas')),
        c.lotacao && (s.alvo + ' previstas')].filter(Boolean).join(' · ')}
    </span></span>;
  }
  const previstos = s.alvo > 0;
  const aviso = s.faltam
    ? s.faltam + ' a preencher'
    : s.efetivo > s.alvo
      ? s.efetivo - s.alvo + ' acima'
      : '';
  return (
    <span className="ov-lotacao" title={quadroDoSetor(s)}>
      <span>
        <UsersRound />
        {previstos ? 'Preenchidas' : 'Previsão a definir'}
        {previstos && (
          <strong>
            {s.efetivo} de {s.alvo}
          </strong>
        )}
      </span>
      {aviso && <em>{aviso}</em>}
      <span className="ov-regua" aria-hidden="true">
        <i style={{ width: (previstos ? Math.min(100, (100 * s.efetivo) / s.alvo) : 0) + '%' }} />
      </span>
    </span>
  );
}

export default function CartaoRH({ s, detalhar, raiz }) {
  const c = s.campos;
  const mostrar = !c || c.nomes || c.fotos || c.cargos || c.vendas || c.entregas;
  const gestores = chefias(s),
    demais = s.equipe.filter((p) => !gestores.includes(p));
  const vagas = s.vagas.reduce((n, v) => n + v.quantidade, 0);
  const compacto = demais.length > 2 || gestores.length > 1;
  return (
    <button
      type="button"
      className={'ov-node rh-cartao' + (raiz ? ' ov-root' : '')}
      onClick={() => detalhar(s)}
      aria-label={'Abrir ' + s.nome}
      aria-description={[!c ? quadroDoSetor(s) : '', ...s.equipe.map((p) => p.nome)].filter(Boolean).join('. ')}
      data-area={s.area}
      data-farol={s.cor}
      data-setor={s.id}
    >
      <span className="ov-spread ov-node-head">
        <IconeSetor id={s.id} />
        <b>{s.nome}</b>
        {s.cor !== 'cinza' && <Farol cor={s.cor} />}
        {s.descobertos.length > 0 && !raiz && (
          <span className="rh-risco" title="Postos únicos sem substituto registrado">
            <ShieldAlert />
            {s.descobertos.length}
          </span>
        )}
        <ChevronRight aria-hidden="true" />
      </span>
      {!s.resumido && <>
      <TotalSetor setor={s} />
      {mostrar && (!!s.equipe.length || !s.parcialVisao) && <span className="rh-corpo">
        {gestores.length > 0 && (
          <span className="rh-chefia">
            {gestores.map((p) => (
              <Pessoa key={p.id} s={s} p={p} gestao />
            ))}
          </span>
        )}
        {demais.length > 0 && (
          <span className={'rh-pessoas' + (compacto ? ' rh-duas' : '')}>
            {demais.map((p) => (
              <Pessoa key={p.id} s={s} p={p} compacto={compacto} />
            ))}
          </span>
        )}
        {!s.efetivo && (!c || c.pessoas) && (
          <span className="rh-vazio">
            <UserRoundPlus />
            Sem pessoa vinculada
          </span>
        )}
      </span>}
      {(s.equipes?.length > 0 || vagas > 0 || s.cap.sugerir) && (
        <span className="rh-extras">
          {!!s.equipes?.length && (
            <span>
              <Network /> {s.expandido ? s.equipes.map(g => g.nome).join(' · ') : s.equipes.length + (s.equipes.length === 1 ? ' equipe' : ' equipes')}
            </span>
          )}
          {vagas > 0 && (
            <span>
              {vagas} {vagas === 1 ? 'vaga aberta' : 'vagas abertas'}
            </span>
          )}
          {s.cap.sugerir && <span>Rever capacidade</span>}
        </span>
      )}
      <Lotacao s={s} />
      </>}
    </button>
  );
}
