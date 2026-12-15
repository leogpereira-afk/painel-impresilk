import { useEffect, useId, useRef, useState } from 'react';
import { Iniciais } from './Detalhe.jsx';
import { normalizar } from './organograma-motor.mjs';
import './cadastro-rh.css';

const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
const semGestor = 'Sem gestor informado';
const visoes = { org: 'Hierarquia', areas: 'Por área', lista: 'Lista de pessoas' };

function Pessoa({ p, contexto, classe = '', detalhe = '', linha = false }) {
  const { abrir, chefia, foto } = contexto;
  return (
    <button
      type="button"
      className={'pessoa ' + classe}
      aria-label={'Ver ficha de ' + p.nome}
      onClick={() => abrir(p)}
    >
      <span className="rh-identidade">
        <Iniciais nome={p.nome} foto={foto(p)} />
        <span className="rh-textos">
          <strong>{p.nome}</strong>
          <small>{p.cargo}</small>
          {detalhe && <small className="rh-meta">{detalhe}</small>}
          {!p.empresa && <span className="rh-sem-empresa">Empresa não informada</span>}
        </span>
      </span>
      {linha && (
        <>
          <span className="rh-coluna-area">{p.area || 'Sem área'}</span>
          <span className="rh-coluna-gestor">{chefia(p)?.nome || semGestor}</span>
        </>
      )}
    </button>
  );
}

function Lista({ lista, contexto }) {
  return (
    <div className="rh-listagem">
      <div className="rh-linha rh-cabecalho">
        <span>Pessoa e cargo</span>
        <span>Área do RH</span>
        <span>Gestor direto</span>
      </div>
      {lista.map((p) => (
        <Pessoa key={p.id} p={p} contexto={contexto} classe="rh-linha" linha />
      ))}
    </div>
  );
}

function PorArea({ areas, lista, contexto }) {
  return (
    <div className="rh-grade">
      {areas.map((area) => {
        const equipe = lista.filter((p) => p.area === area);
        return (
          <section className="grupo" key={area}>
            <h2>
              {area || 'Sem área'}
              <span>{equipe.length}</span>
            </h2>
            {equipe.map((p) => (
              <Pessoa
                key={p.id}
                p={p}
                contexto={contexto}
                detalhe={contexto.chefia(p) ? 'Gestor · ' + contexto.chefia(p).nome : semGestor}
              />
            ))}
            {!equipe.length && <p className="rh-cadastro-vazio">Sem pessoas neste recorte.</p>}
          </section>
        );
      })}
    </div>
  );
}

function Equipe({ gestor, membros, contexto }) {
  const [aberta, alternar] = useState(true);
  const id = useId();
  return (
    <section className="grupo rh-equipe">
      <div className="rh-cabeca-equipe">
        <Pessoa
          p={gestor}
          classe="rh-cadastro-chefia"
          contexto={contexto}
          detalhe={[gestor.area, membros.length + (membros.length === 1 ? ' direto' : ' diretos')]
            .filter(Boolean)
            .join(' · ')}
        />
        <button
          className="rh-retrair"
          type="button"
          aria-label={(aberta ? 'Recolher' : 'Mostrar') + ' equipe de ' + gestor.nome}
          aria-controls={id}
          aria-expanded={aberta}
          onClick={() => alternar(!aberta)}
        >
          {aberta ? '−' : '+'}
        </button>
      </div>
      <small className="rh-superior">Responde a {contexto.chefia(gestor)?.nome}</small>
      <div hidden={!aberta} id={id} className="reportes">
        {membros.map((p) => (
          <Pessoa key={p.id} p={p} contexto={contexto} detalhe={p.area} />
        ))}
      </div>
    </section>
  );
}

// Desenhar as conexões só quando elas reproduzem o conjunto inteiro do recorte.
// Na ausência da cadeia completa, a lista conserva o gestor original ao lado de cada pessoa.
function Hierarquia({ lista, contexto }) {
  const equipes = new Map();
  for (const p of lista) {
    if (p.gestor == null) continue;
    if (!equipes.has(p.gestor)) equipes.set(p.gestor, []);
    equipes.get(p.gestor).push(p);
  }
  const direcao = lista.filter((p) => p.gestor == null);
  const principal = lista.find(
    (p) => direcao.includes(contexto.chefia(p)) && equipes.get(p.uid)?.some((g) => equipes.has(g.uid))
  );
  if (!principal) return <Lista lista={lista} contexto={contexto} />;
  const superior = contexto.chefia(principal);
  const gestores = equipes.get(principal.uid);
  const demais = direcao.filter((p) => p !== superior);
  const distribuicao = [
    ...direcao,
    principal,
    ...gestores,
    ...gestores.flatMap((p) => equipes.get(p.uid) || []),
  ];
  if (distribuicao.length !== lista.length || new Set(distribuicao).size !== lista.length)
    return <Lista lista={lista} contexto={contexto} />;

  return (
    <div className={direcao.length === 2 && gestores.length === 3 ? 'rh-ligacoes' : ''}>
      <div className="rh-grade rh-direcao">
        <Pessoa p={superior} contexto={contexto} classe="rh-topo" detalhe={semGestor} />
        <Pessoa
          p={principal}
          contexto={contexto}
          classe="rh-topo rh-diretor"
          detalhe={'Responde a ' + superior.nome}
        />
        {demais.map((p) => (
          <Pessoa key={p.id} p={p} contexto={contexto} classe="rh-topo" detalhe={semGestor} />
        ))}
      </div>
      <div className="rh-grade rh-ramos">
        {gestores.map((p) => (
          <Equipe key={p.id} gestor={p} contexto={contexto} membros={equipes.get(p.uid) || []} />
        ))}
      </div>
    </div>
  );
}

function Ficha({ pessoa, contexto, pessoas, fechar }) {
  const dialogo = useRef(null);
  const botao = useRef(null);
  const titulo = useId();
  const gestor = contexto.chefia(pessoa);
  const equipe = pessoas.filter((p) => p.gestor === pessoa.uid).sort(porNome);
  useEffect(() => {
    const el = dialogo.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    dialogo.current.scrollTop = 0;
    botao.current.focus();
  }, [pessoa]);
  const campos = [
    ['Empresa', pessoa.empresa || 'Sem empresa informada'],
    ['Área do RH', pessoa.area],
    ['Cargo', pessoa.cargo],
    ['Setor', pessoa.setor],
    ['Subárea', pessoa.subarea],
    [
      'Gestor direto',
      gestor ? (
        <button type="button" onClick={() => contexto.abrir(gestor)}>
          {gestor.nome}
        </button>
      ) : (
        semGestor
      ),
    ],
  ];
  return (
    <dialog
      className="rh-modal"
      ref={dialogo}
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
    >
      <div className="rh-barra-ficha">
        Ficha organizacional
        <button type="button" className="ov-primary" ref={botao} onClick={fechar}>
          Fechar
        </button>
      </div>
      <div className="rh-detalhes">
        <div className="rh-identidade">
          <Iniciais nome={pessoa.nome} foto={contexto.foto(pessoa)} />
          <h2 id={titulo}>{pessoa.nome}</h2>
        </div>
        <dl>
          {campos
            .filter(([, valor]) => valor)
            .map(([label, valor]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
        </dl>
        {!!equipe.length && (
          <>
            <h3>Equipe direta no RH · {equipe.length}</h3>
            {equipe.map((p) => (
              <button key={p.id} type="button" onClick={() => contexto.abrir(p)}>
                {p.nome}
              </button>
            ))}
          </>
        )}
        {(pessoa.tecnicas || pessoa.comportamentais) && (
          <>
            <h3>Competências do cargo</h3>
            <p>Requisitos do cargo no RH. A ficha não avalia a pessoa.</p>
            {pessoa.tecnicas && (
              <>
                <b>Técnicas</b>
                <p>{pessoa.tecnicas}</p>
              </>
            )}
            {pessoa.comportamentais && (
              <>
                <b>Comportamentais</b>
                <p>{pessoa.comportamentais}</p>
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

export function Cadastro({ cadastro, retratos }) {
  const [visao, mudar] = useState('org');
  const [escopo, filtrar] = useState('rh');
  const [busca, buscar] = useState('');
  const [idAtual, selecionar] = useState(null);
  const abrir = (p) => selecionar(p?.id || null);
  if (!cadastro?.pessoas?.length) return <p className="ov-sheet">Cadastro do RH indisponível.</p>;
  const { pessoas, data } = cadastro;
  const atual = pessoas.find((p) => p.id === idAtual);
  const porId = new Map(pessoas.map((p) => [p.uid, p]));
  const areas = [...new Set([...(cadastro.areas || []), ...pessoas.map((p) => p.area)])];
  const empresas = [...new Set(pessoas.map((p) => p.empresa).filter(Boolean))];
  const contexto = {
    abrir,
    chefia: (p) => porId.get(p.gestor),
    foto: (p) => retratos?.[p.id]?.fotoDataUrl,
  };
  const q = normalizar(busca);
  const lista = pessoas
    .filter((p) => {
      if (escopo === 's' && p.empresa) return false;
      if (escopo !== 'rh' && escopo !== 's' && p.empresa !== empresas[escopo === 'i' ? 0 : Number(escopo)])
        return false;
      return (
        !q ||
        normalizar(
          [p.nome, p.cargo, p.area, p.setor, p.subarea, contexto.chefia(p)?.nome].join(' ')
        ).includes(q)
      );
    })
    .sort(porNome);
  const semEmpresa = lista.filter((p) => !p.empresa).length;
  return (
    <section className="rh-oficial" aria-label="Cadastro do RH">
      {data && <p>Cadastro de pessoas · Consulta de {data} · Brasília</p>}
      <div className="rh-controle">
        <nav aria-label="Visualização do RH">
          {Object.entries(visoes).map(([id, nome]) => (
            <button
              type="button"
              key={id}
              aria-pressed={visao === id}
              onClick={() => {
                mudar(id);
                buscar('');
              }}
            >
              {nome}
            </button>
          ))}
        </nav>
        <div className="rh-filtros">
          <select
            id="escopo"
            aria-label="Filtrar empresa"
            value={escopo}
            onChange={(e) => filtrar(e.target.value)}
          >
            <option value="rh">Quadro do RH</option>
            {empresas.map((nome, i) => (
              <option key={nome} value={i ? String(i) : 'i'}>
                Somente {nome}
              </option>
            ))}
            <option value="s">Sem empresa</option>
          </select>
          <input
            type="search"
            placeholder="Buscar pessoa, gestor, área ou cargo"
            aria-label="Buscar pessoa, gestor, área ou cargo"
            value={busca}
            onChange={(e) => buscar(e.target.value)}
          />
        </div>
      </div>
      <div className="rh-resumo" aria-live="polite">
        <strong>
          {lista.length} {lista.length === 1 ? 'pessoa' : 'pessoas'}
        </strong>
        {empresas.length === 1 && (
          <span>
            {lista.length - semEmpresa} da {empresas[0]}
          </span>
        )}
        {semEmpresa > 0 && <span>{semEmpresa} sem empresa preenchida</span>}
        <span>
          {new Set(lista.map((p) => p.area)).size} de {areas.length} áreas com pessoas
        </span>
      </div>
      <div id="canvas">
        {!lista.length ? (
          <p className="rh-cadastro-vazio">Nenhuma pessoa corresponde à busca.</p>
        ) : q || visao === 'lista' ? (
          <Lista lista={lista} contexto={contexto} />
        ) : visao === 'areas' ? (
          <PorArea areas={areas} lista={lista} contexto={contexto} />
        ) : (
          <Hierarquia lista={lista} contexto={contexto} />
        )}
      </div>
      <p className="rh-aviso">
        Uso interno · Os nomes e vínculos desta aba refletem a consulta ao RH. Ajustes nos cartões ficam
        apenas no organograma.
      </p>
      {atual && <Ficha pessoa={atual} contexto={contexto} pessoas={pessoas} fechar={() => abrir(null)} />}
    </section>
  );
}
