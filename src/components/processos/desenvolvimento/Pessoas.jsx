import { useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Search, UsersRound, X } from 'lucide-react';
import FichaPessoa, { Evolucao, Identidade, Medida, nota, temNota } from './FichaPessoa.jsx';
import './pessoas.css';

const normalizar = (valor) => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const filtros = {
  todos: 'Todas as pessoas',
  sem: 'Sem avaliação',
  parcial: 'Cobertura parcial',
  entrega: 'Entrega abaixo de 70',
  compromisso: 'Comprometimento abaixo de 70',
  plano: 'PDI em aberto',
  atrasos: 'Ferramentas em atraso',
};

function incluir(p, filtro) {
  switch (filtro) {
    case 'sem': return !p.avaliacoes.length;
    case 'entrega': return temNota(p.notas.qualidade) && p.notas.qualidade < 70;
    case 'compromisso': return temNota(p.comprometimento) && p.comprometimento < 70;
    case 'parcial': return !!p.avaliacoes.length && p.cobertura < 100;
    case 'plano': return p.pdis?.some((plano) => plano.situacao !== 'concluido');
    case 'atrasos': return p.atrasadas > 0;
    default: return true;
  }
}

// Um traço por avaliação, sempre na escala de 0 a 100. Uma barra vazia não inventa um zero.
function Trajetoria({ avaliacoes = [] }) {
  const ultimas = avaliacoes.filter((a) => temNota(a.nota)).slice(-8);
  if (ultimas.length < 2) return null;
  return (
    <span className="csp-trajeto" aria-hidden="true">
      {ultimas.map((a) => (
        <span key={a.id} className={a.cobertura < 100 ? 'csp-incompleta' : ''}>
          <i style={{ height: a.nota + '%' }} />
        </span>
      ))}
    </span>
  );
}

function Cartao({ pessoa: p, gestor, abrir, botao }) {
  const ultima = p.avaliacoes?.at(-1);
  const data = ultima?.data?.split('-').reverse().join('/');
  const avaliada = temNota(p.nota);
  const quantidade = p.avaliacoes?.length || 0;
  const compromisso = p.pdis?.filter((plano) => plano.situacao !== 'concluido').length || 0;
  return (
    <li>
      <button type="button" ref={botao} className="csp-cartao" onClick={abrir}>
        <Identidade p={p} gestor={gestor} />
        <span className="csp-destaque">
          <span>
            <span className="csp-rotulo">Pontuação atual</span>
            {avaliada
              ? <span className="csp-numero">{nota(p.nota)}<small> / 100</small></span>
              : <strong className="csp-aguarda">{quantidade ? 'Sem nota ponderada' : 'Sem avaliação'}</strong>}
          </span>
          <span className="csp-tendencia">
            <Trajetoria avaliacoes={p.avaliacoes} />
            <Evolucao p={p} compacto />
          </span>
        </span>
        {avaliada && (
          <span className="csp-nivel">
            <span className="csp-classificacao">{p.cobertura < 100 ? 'Resultado parcial' : p.classificacao}</span>
            {quantidade > 1 && temNota(p.inicial) &&
              <span className="csp-rotulo">Inicial {nota(p.inicial)}{p.avaliacoes[0].cobertura < 100 && ' · parcial'}</span>}
          </span>
        )}
        <span className="csp-medidas">
          <Medida titulo="Comprometimento" valor={p.comprometimento} />
          <Medida titulo="Nível de entrega" valor={p.notas.qualidade} />
          <Medida titulo="Cobertura" valor={quantidade ? p.cobertura : null} percentual />
        </span>
        <span className="csp-linha-base">
          {p.atrasadas > 0 && <span className="csp-alerta">{p.atrasadas} {p.atrasadas === 1 ? 'ferramenta' : 'ferramentas'} em atraso</span>}
          {!!compromisso && <span>{compromisso} {compromisso === 1 ? 'PDI' : 'PDIs'} em aberto</span>}
          {!!quantidade && <span>{quantidade} {quantidade === 1 ? 'avaliação' : 'avaliações'}</span>}
        </span>
        <span className="csp-rodape-cartao">
          <span>{data && <>
            <CalendarDays size={14} aria-hidden="true" />
            <time dateTime={ultima.data} title="Última avaliação" aria-label={'Última avaliação em ' + data}>{data}</time>
          </>}</span>
          <strong>Ver ficha <ArrowRight size={16} aria-hidden="true" /></strong>
        </span>
      </button>
    </li>
  );
}

export default function Pessoas(props) {
  const { indicadores, permissoes, selecionado, ir } = props;
  const [busca, pesquisar] = useState('');
  const [filtro, filtrar] = useState('todos');
  const campo = useRef(null);
  const [origem, guardar] = useState('');
  const retorno = useRef(null);
  const gestao = !!permissoes?.gerir;
  const propria = !gestao && !permissoes?.avaliar;
  if (propria && !permissoes?.meuRhId) return null;
  const pessoas = (indicadores?.pessoas || []).filter((p) => !propria || p.rhId === permissoes.meuRhId);
  const ativo = propria ? pessoas[0] : selecionado && pessoas.find((p) => p.rhId === selecionado);
  function voltar() {
    if (ir('desenvolvimento', '') === false) return;
    requestAnimationFrame(() => (retorno.current || campo.current)?.focus());
  }
  if (ativo) return (
    <FichaPessoa {...props} key={ativo.rhId} pessoa={ativo} voltar={propria ? null : voltar} />
  );
  if (selecionado && !propria) return (
    <div className="cs-card csp-pessoas">
      <p role="status">Esta ficha não está disponível.</p>
      <button className="cs-btn" type="button" onClick={voltar}>Voltar à equipe</button>
    </div>
  );
  if (!pessoas.length) return (
    <div className="cs-card csp-pessoas csp-vazio">
      <UsersRound aria-hidden="true" />
      <p>{gestao ? 'Inclua participantes na consultoria para acompanhar o desenvolvimento.' : 'Nenhuma ficha disponível para o seu acesso.'}</p>
    </div>
  );
  const termo = normalizar(busca.trim());
  const visiveis = pessoas.filter((p) => incluir(p, filtro) &&
    normalizar([p.nome, p.cargo, p.area, gestao && p.gestor].filter(Boolean).join(' ')).includes(termo)
  ).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return (
    <section className="csp-pessoas" aria-label="Desenvolvimento individual">
      <div className="csp-barra">
        <div>
          <h2>Participantes</h2>
          <p className="cs-muted" role="status">{visiveis.length} de {pessoas.length} {pessoas.length === 1 ? 'pessoa' : 'pessoas'}</p>
        </div>
        <div className="csp-filtros">
          <div className="csp-busca">
            <Search size={17} aria-hidden="true" />
            <input ref={campo} type="search" aria-label="Buscar pessoa, cargo ou área"
              placeholder="Pessoa, cargo ou área" value={busca} onChange={(e) => pesquisar(e.target.value)} />
            {busca && <button type="button" aria-label="Limpar busca" onClick={() => { pesquisar(''); campo.current?.focus(); }}>
              <X size={17} aria-hidden="true" />
            </button>}
          </div>
          <select aria-label="Filtrar participantes" value={filtro} onChange={(e) => filtrar(e.target.value)}>
            {Object.entries(filtros).map(([id, titulo]) => (id !== 'plano' || gestao) &&
              <option value={id} key={id}>{titulo}</option>)}
          </select>
        </div>
      </div>
      {!visiveis.length ? (
        <div className="cs-card csp-vazio">
          <p>Nenhuma pessoa corresponde aos filtros.</p>
          <button type="button" className="cs-btn" onClick={() => { filtrar('todos'); pesquisar(''); campo.current?.focus(); }}>Limpar filtros</button>
        </div>
      ) : (
        <ul className="csp-grade">
          {visiveis.map((p) => <Cartao key={p.rhId} pessoa={p} gestor={gestao}
            botao={origem === p.rhId ? retorno : undefined}
            abrir={() => { guardar(p.rhId); ir('desenvolvimento', p.rhId); }} />)}
        </ul>
      )}
      <p className="cs-muted csp-nota-rodape">A nota vai de 0 a 100. A cobertura mostra a soma dos pesos avaliados. A evolução só compara avaliações completas com os mesmos pesos.</p>
    </section>
  );
}
