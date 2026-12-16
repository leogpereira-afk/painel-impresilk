import { ResultadoPessoa } from './IndicadoresCartoes.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { UserRoundMinus, UserRoundPlus } from 'lucide-react';
import { situacaoNoOrganograma } from './cadastro.mjs';
import { BotaoGestor, GestorDireto } from './GestorDireto.jsx';
import { Iniciais } from './Detalhe.jsx';
import { normalizar } from './organograma-motor.mjs';
import './cadastro-rh.css';

const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
const semGestor = 'Sem gestor informado';
const visoes = { org: 'Hierarquia', areas: 'Por área', lista: 'Lista de pessoas' };

const situacoes = { ativas: 'Ativas', inativas: 'Inativas', todas: 'Todas' };

function AcaoPessoa({ pessoa, contexto }) {
  if (!contexto.alterar) return null;
  const inativa = contexto.inativas.has(pessoa.id);
  const Icone = inativa ? UserRoundPlus : UserRoundMinus;
  const acao = inativa ? 'Reativar' : 'Inativar';
  return (
    <button
      type="button"
      className={'ov-btn rh-trocar' + (inativa ? ' rh-reativar' : '')}
      aria-label={acao + ' ' + pessoa.nome + ' no organograma'}
      title={acao + ' apenas no organograma'}
      disabled={contexto.bloqueado}
      onClick={() => contexto.alterar(pessoa, inativa)}
    >
      <Icone aria-hidden="true" />
      {acao}
    </button>
  );
}

function Pessoa({ p, contexto, classe = '', detalhe = '', linha = false }) {
  const { abrir, foto } = contexto;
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
          {contexto.inativas.has(p.id) && <span className="rh-inativa">Inativa no organograma</span>}
          {detalhe && <small className="rh-meta">{detalhe}</small>}
          {!p.empresa && <span className="rh-sem-empresa">Empresa não informada</span>}
          {!contexto.inativas.has(p.id) && <ResultadoPessoa id={p.id} />}
        </span>
      </span>
      {linha && <span className="rh-coluna-area">{p.area || 'Sem área'}</span>}
    </button>
  );
}

function Lista({ lista, contexto }) {
  return (
    <div className="rh-listagem">
      <div className="rh-registro rh-cabecalho">
        <div className="rh-linha">
          <span>Pessoa e cargo</span>
          <span>Área do RH</span>
          <span>Gestor direto</span>
        </div>
        {contexto.alterar && <span className="rh-acao">Organograma</span>}
      </div>
      {lista.map((p) => (
        <div key={p.id} className="rh-registro">
          <div className="rh-linha">
            <Pessoa p={p} contexto={contexto} classe="rh-abrir-ficha" linha />
            <BotaoGestor pessoa={p} contexto={contexto} />
          </div>
          {contexto.alterar && (
            <div className="rh-acao">
              <AcaoPessoa pessoa={p} contexto={contexto} />
            </div>
          )}
        </div>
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
        {(contexto.alterar || contexto.inativas.has(pessoa.id)) && (
          <div className="rh-situacao-ficha">
            <strong>{contexto.inativas.has(pessoa.id) ? 'Inativa' : 'Ativa'} no organograma</strong>
            <AcaoPessoa pessoa={pessoa} contexto={contexto} />
          </div>
        )}
        {!contexto.inativas.has(pessoa.id) && <ResultadoPessoa id={pessoa.id} />}
        <dl>
          {campos
            .filter(([, valor]) => valor)
            .map(([label, valor]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {valor}
                  {label === 'Gestor direto' && <BotaoGestor pessoa={pessoa} contexto={contexto} ficha />}
                </dd>
              </div>
            ))}
        </dl>
        {contexto.resultados && !contexto.inativas.has(pessoa.id) && (
          <button type="button" onClick={() => contexto.resultados(pessoa.id)}>
            Ver vendas e serviços entregues →
          </button>
        )}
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

export function Cadastro({
  cadastro,
  retratos,
  fora = [],
  alterarVisibilidade,
  bloqueado,
  versao,
  alterarGestor,
  resultados,
}) {
  const [edicao, editar] = useState(null);
  const [mensagem, informar] = useState('');
  function editarGestor(pessoa, gestor) {
    informar('');
    editar({
      pessoaId: pessoa.id,
      nome: pessoa.nome,
      anterior: gestor?.id ?? null,
      nomeAnterior: gestor?.nome,
      versao,
      versaoRH: pessoa.versaoRH,
    });
  }
  const [situacao, mudarSituacao] = useState('ativas');
  const seletor = useRef(null);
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
  const chefia = (p) => porId.get(p.gestor);
  const q = normalizar(busca);
  const resultado = pessoas
    .filter((p) => {
      if (escopo === 's' && p.empresa) return false;
      if (escopo !== 'rh' && escopo !== 's' && p.empresa !== empresas[escopo === 'i' ? 0 : Number(escopo)])
        return false;
      return (
        !q || normalizar([p.nome, p.cargo, p.area, p.setor, p.subarea, chefia(p)?.nome].join(' ')).includes(q)
      );
    })
    .sort(porNome);
  const { lista, inativas, contagens } = situacaoNoOrganograma(resultado, fora, situacao);
  async function alterar(pessoa, reativar) {
    const salvo = await alterarVisibilidade(pessoa, reativar);
    // Se a linha saiu do recorte, mantenha o teclado no controle que permite recuperá-la.
    if (salvo && !atual && situacao !== 'todas')
      seletor.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  const contexto = {
    abrir,
    versao,
    resultados,
    editarGestor: alterarGestor ? editarGestor : null,
    chefia,
    foto: (p) => retratos?.[p.id]?.fotoDataUrl,
    inativas,
    alterar: alterarVisibilidade ? alterar : null,
    bloqueado,
  };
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
      {(alterarVisibilidade || fora.length > 0 || situacao !== 'ativas') && (
        <div className="rh-situacao">
          <div role="group" aria-label="Situação no organograma" ref={seletor}>
            {Object.entries(situacoes).map(([id, nome]) => (
              <button type="button" key={id} aria-pressed={situacao === id} onClick={() => mudarSituacao(id)}>
                {nome} <span>{contagens[id]}</span>
              </button>
            ))}
          </div>
          <small>
            Inativar ou reativar só afeta o organograma.{alterarGestor && ' O lápis altera o gestor no RH.'}
          </small>
        </div>
      )}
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
      {mensagem && (
        <p role="status" className="rh-confirmacao">
          {mensagem}
        </p>
      )}
      <div id="canvas">
        {!lista.length ? (
          <p className="rh-cadastro-vazio">
            {!resultado.length
              ? 'Nenhuma pessoa corresponde à busca ou à empresa selecionada.'
              : situacao === 'inativas'
                ? 'Nenhuma pessoa inativa neste recorte.'
                : 'Nenhuma pessoa ativa neste recorte. Selecione Inativas para ver quem está fora do organograma.'}
          </p>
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
      {edicao && (
        <GestorDireto
          edicao={edicao}
          pessoas={pessoas}
          contexto={contexto}
          salvar={alterarGestor}
          fechar={(aviso) => {
            editar(null);
            informar(aviso || '');
          }}
        />
      )}
      {atual && <Ficha pessoa={atual} contexto={contexto} pessoas={pessoas} fechar={() => abrir(null)} />}
    </section>
  );
}
