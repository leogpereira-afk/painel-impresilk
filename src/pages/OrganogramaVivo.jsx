import { sugerida } from '../components/organograma/cadastro.mjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChartNoAxesCombined,
  UsersRound,
  ShieldAlert,
  UserRoundPlus,
  UserRoundMinus,
  BriefcaseBusiness,
  Activity,
  Sparkles,
  Settings2,
  Network,
  X,
  RefreshCw,
  FileClock,
  Bell,
  ChevronLeft,
  Clock3,
  CircleCheck,
  CloudUpload,
  Download,
  Presentation,
  LayoutGrid,
} from 'lucide-react';
import { avaliar, brasilia, atrasada } from '../components/organograma/organograma-motor.mjs';
import '../components/organograma/arquivo.css';
import { arquivoPrivado } from '../components/organograma/arquivo.mjs';
import { ambiente } from '../components/organograma/dados.js';
import { filaAutomatica, podeRepetir } from '../components/organograma/automatico.mjs';
import { organogramaRemoto } from '../components/organograma/supabase.mjs';
import { API } from '../lib/api.js';
import { comCracha, getToken } from '../lib/sessao.js';
import { registrar, revalidarAtribuicoes } from '../components/organograma/estrutura.mjs';
import {
  Vagas,
  Cobertura,
  Historico,
  Alertas,
  Assistente,
  Estrutura,
} from '../components/organograma/Visoes.jsx';
import Editores, { tituloEditor } from '../components/organograma/Editores.jsx';
import { Detalhe, Iniciais, quando } from '../components/organograma/Detalhe.jsx';
import '../components/organograma/organograma.css';
import Reuniao from '../components/organograma/Reuniao.jsx';
import { Organizar } from '../components/organograma/Organizar.jsx';
import { useVisaoPessoal } from '../components/organograma/useVisaoPessoal.js';
import VisaoMapa from '../components/organograma/VisaoMapa.jsx';
import '../components/organograma/lideranca.css';

import { BarraCartoes, QuadroComIndicadores } from '../components/organograma/IndicadoresCartoes.jsx';
import { VagasRH, resumoVagasRH } from '../components/organograma/VagasRH.jsx';
import Resultados from '../components/organograma/Resultados.jsx';
import { Cadastro } from '../components/organograma/Cadastro.jsx';
import '../components/organograma/setores-rh.css';

const abas = {
  Organograma: Network,
  'Cadastro RH': UsersRound,
  'Custos e resultados': ChartNoAxesCombined,
  Organizar: LayoutGrid,
  'Quadro de vagas': BriefcaseBusiness,
  Cobertura: ShieldAlert,
  Alertas: Bell,
  Histórico: FileClock,
};
const agora = () => new Date().toISOString();
function Lateral({ titulo, children, fechar, voltar, rotuloVoltar, salvando }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="ov-drawer"
      aria-labelledby="ov-title"
      onCancel={(ev) => {
        ev.preventDefault();
        fechar();
      }}
    >
      <div className="ov-dhead">
        {voltar && (
          <button
            className="ov-icon"
            aria-label="Voltar"
            title={rotuloVoltar}
            onClick={voltar}
            disabled={salvando}
          >
            <ChevronLeft />
          </button>
        )}
        <h2 id="ov-title">{titulo}</h2>
        <button className="ov-icon" aria-label="Fechar" onClick={fechar} disabled={salvando}>
          <X />
        </button>
      </div>
      <div className="ov-body">{children}</div>
    </dialog>
  );
}
function baixar(estado, prefixo = 'estrutura-organograma') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' }));
  link.download = prefixo + '-' + brasilia(agora()).dia + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export default function OrganogramaVivo({ adaptador, usuario }) {
  const [servico] = useState(
    () =>
      adaptador ||
      ambiente() ||
      organogramaRemoto((opcoes) => comCracha(API + '/painel-organograma', opcoes), usuario)
  );
  return <Quadro servico={servico} usuario={usuario} />;
}
function Quadro({ servico, usuario }) {
  const [reuniao, apresentar] = useState(false);
  const [base, carregar] = useState(null),
    [erro, falha] = useState(''),
    [em, marcar] = useState(agora);
  const [aba, selecionar] = useState('Organograma'),
    [filtro, filtrar] = useState('');
  const [painel, exibir] = useState(null),
    [editor, form] = useState(null),
    [salvando, gravar] = useState(false);
  const [versao, reler] = useState(0);
  const ultimaConsulta = useRef(null);
  // Fragmento local. Não envia a referência ao servidor nem pesquisa o ERP.
  useEffect(() => {
    function referencia() {
      if (!window.location.hash.startsWith('#ficha=')) return;
      const f = new URLSearchParams(window.location.hash.slice(1));
      exibir({
        nome: 'Ficha do item',
        ref: f.get('ficha'),
        origem: f.get('origem'),
        metrica: f.get('indicador'),
      });
    }
    referencia();
    window.addEventListener('hashchange', referencia);
    return () => window.removeEventListener('hashchange', referencia);
  }, []);
  const [ocupado, aguardar] = useState(false);
  const [envio, sinalizar] = useState(null);
  const pendente = !!envio;
  const negarAcesso = useCallback((e) => {
    if (![401, 403].includes(e.status)) return;
    carregar(null);
    exibir(null);
    form(null);
    apresentar(false);
    falha(e.message);
  }, []);
  const [fila] = useState(() => {
    const sessao = servico.nuvem && getToken();
    return filaAutomatica({
      salvar(novo, anterior) {
        if (servico.nuvem && sessao !== getToken())
          throw Object.assign(Error('A sessão mudou. Abra novamente o organograma.'), { status: 401 });
        return servico.salvar(novo, anterior);
      },
      mostrar: sinalizar,
      negar: negarAcesso,
      confirmar(r) {
        carregar(
          (anterior) =>
            anterior && {
              ...anterior,
              ...r,
              dados: revalidarAtribuicoes(anterior.dados, anterior.estado, r.estado),
            }
        );
        falha('');
        marcar(agora());
      },
    });
  });
  function automatico(novo) {
    fila.agendar(novo, base.versao);
  }
  useEffect(() => {
    const ocultar = () => {
      if (document.hidden) fila.antecipar();
    };
    const conectar = () => fila.repetir();
    window.addEventListener('online', conectar);
    document.addEventListener('visibilitychange', ocultar);
    return () => {
      window.removeEventListener('online', conectar);
      document.removeEventListener('visibilitychange', ocultar);
      // Voltar no navegador pode desmontar o módulo sem disparar beforeunload.
      // Deixe a fila terminar na mesma sessão, inclusive se houver um envio lento.
      fila.antecipar();
    };
  }, [fila]);
  const [secao, mudar] = useState('Cartões');
  const [destinoVinculos, vincular] = useState('');
  const [equipesPendentes, marcarEquipes] = useState(false);
  useEffect(() => {
    if (!servico.nuvem || !(pendente || equipesPendentes || salvando)) return;
    function avisarSaida(e) {
      fila.antecipar();
      e.preventDefault();
      e.returnValue = '';
    }
    function navegar(e) {
      const link = e.target.closest?.('a[href]');
      if (
        !link ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey
      )
        return;
      fila.antecipar();
      if (!window.confirm('Há alterações sem confirmação no Supabase. Sair mesmo assim?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', avisarSaida);
    document.addEventListener('click', navegar, true);
    return () => {
      window.removeEventListener('beforeunload', avisarSaida);
      document.removeEventListener('click', navegar, true);
    };
  }, [servico, pendente, equipesPendentes, salvando, fila]);
  const podeFechar = () =>
    !salvando &&
    (!equipesPendentes || window.confirm('Descartar as alterações nas equipes que ainda não foram salvas?'));
  const emEdicao = !!editor || salvando || pendente;
  useEffect(() => {
    let cancelado = false,
      ctrl;
    async function consultar() {
      marcar(agora());
      if (document.hidden || emEdicao || fila.pendente() || ctrl) return;
      ctrl = new AbortController();
      aguardar(true);
      const limite = setTimeout(() => ctrl?.abort(), 30000);
      try {
        const r = await servico.consultar(ctrl.signal);
        if (!cancelado && !fila.pendente()) {
          ultimaConsulta.current = { versao, em: Date.now() };
          carregar(r);
          falha('');
          marcar(agora());
        }
      } catch (e) {
        if (!cancelado && !fila.pendente()) {
          negarAcesso(e);
          falha(
            e.status
              ? e.message
              : 'Não foi possível atualizar o organograma. Confira a conexão e tente novamente.'
          );
        }
      } finally {
        clearTimeout(limite);
        ctrl = null;
        if (!cancelado) aguardar(false);
      }
    }
    // Uma confirmação de escrita não exige baixar de novo todas as fotos do RH.
    const ultima = ultimaConsulta.current;
    if (!emEdicao && (ultima?.versao !== versao || Date.now() - ultima.em >= 60000)) consultar();
    else aguardar(false);
    const timer = setInterval(consultar, 60000);
    document.addEventListener('visibilitychange', consultar);
    return () => {
      cancelado = true;
      ctrl?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', consultar);
    };
  }, [servico, versao, emEdicao, fila, negarAcesso]);
  const estado = envio?.estado || base?.estado;
  const dados = useMemo(() => {
    if (!base) return null;
    return erro ? { ...base.dados, fontes: base.dados.fontes.map((f) => ({ ...f, ok: false })) } : base.dados;
  }, [base, erro]);
  const { setores: leitura, alertas } = useMemo(
    () => (estado ? avaliar(estado, dados, em, base.alertas) : { setores: [], alertas: [] }),
    [estado, dados, em, base]
  );
  const setores = useMemo(
    () =>
      leitura.map((s) => ({
        ...s,
        equipe: s.equipe.map((p) => ({ ...p, foto: base?.retratos?.[p.rhId]?.fotoDataUrl || '' })),
      })),
    [leitura, base]
  );
  const preferencias = useVisaoPessoal(usuario, setores);
  const noMapa = aba === 'Organograma';
  const campos = noMapa ? preferencias.v.campos : null;
  const recorte = noMapa ? preferencias.expandidos : setores;
  const modo = modo => preferencias.alterar({modo,lista:false});

  function navegar(destino, confirmado = false) {
    if (salvando && !confirmado) return;
    if (aba === 'Organizar' && destino === secao) return;
    fila.antecipar();
    if (destino === 'Meu mapa' || destino === 'Organograma') {
      modo(destino === 'Meu mapa' ? 'livre' : 'arvore');
      selecionar('Organograma');
      filtrar('');
      return;
    }
    if (destino === 'Organizar') {
      mudar('Mapa livre');
      selecionar('Organizar');
      return;
    }
    mudar(destino);
  }
  const lista = servico.local ? alertas : base?.alertas || [];
  function abrir(nome, f = '') {
    if (salvando) return;
    if (nome !== aba) fila.antecipar();
    vincular('');
    if (nome === 'Organizar' && aba !== nome) mudar('Cartões');
    if (nome === 'Organograma' && f) preferencias.alterar({filtro:f});
    if (nome === 'Organograma' && f) modo('arvore');
    selecionar(nome);
    filtrar(f);
    exibir(null);
    form(null);
  }
  // O histórico da ficha só guarda IDs. A consulta do RH pode mudar a equipe
  // ou remover um setor enquanto o painel lateral estiver aberto.
  const atual = setores.find((s) => s.id === painel?.id);
  const anteriores = (painel?.anteriores || []).filter((id) => setores.some((s) => s.id === id));
  const anterior = setores.find((s) => s.id === anteriores.at(-1));
  function detalhar(s) {
    if (s.id === atual?.id) return;
    exibir({ id: s.id, anteriores: atual ? [...anteriores, atual.id].slice(-40) : [] });
  }
  function voltarDetalhe() {
    if (!podeFechar()) return;
    if (editor) form(null);
    else if (anterior) exibir({ id: anterior.id, anteriores: anteriores.slice(0, -1) });
  }
  function sair() {
    if (podeFechar()) {
      if (window.location.hash.startsWith('#ficha='))
        window.history.replaceState(
          window.history.state,
          '',
          window.location.pathname + window.location.search
        );
      form(null);
      exibir(null);
    }
  }
  async function salvar(novo, edicaoEquipes) {
    gravar(true);
    try {
      const versaoAtual = await fila.concluir(base.versao);
      const r = await servico.salvar(novo, versaoAtual, edicaoEquipes);
      falha('');
      const dados = revalidarAtribuicoes(base.dados, base.estado, r.estado);
      carregar({ ...base, ...r, dados });
      marcar(agora());
      form(null);
      if (painel?.id && !r.estado.setores.some((s) => s.ativo && s.id === painel.id)) exibir(null);
    } catch (e) {
      negarAcesso(e);
      throw e;
    } finally {
      gravar(false);
    }
  }
  const editar = base?.podeEditar
    ? (tipo, obj = {}) => {
        const org = Array.isArray(estado[tipo]) && obj.id ? estado[tipo].find((v) => v.id === obj.id) : null;
        const raw =
          tipo === 'equipes'
            ? estado.setores.find((s) => s.id === obj.id)
            : tipo === 'cobertura'
              ? estado.pessoas.find((p) => p.id === obj.id)
              : org;
        form({ tipo, obj: raw || obj });
      }
    : null;
  const fora = base?.fora || [];
  const gerirRH = editar && base.podeGerirRH && servico.nuvem;
  async function trocarGestor(pedido) {
    if (!gerirRH || salvando || ocupado || fila.pendente() || pedido.versao !== base.versao)
      throw Error('O quadro mudou. Atualize o RH antes de tentar de novo.');
    gravar(true);
    try {
      const r = await servico.alterarGestor(pedido);
      carregar((anterior) => {
        if (!anterior) return anterior;
        const pessoas = anterior.cadastro.pessoas;
        const gestor = pessoas.find((p) => p.id === r.gestorId)?.uid ?? null;
        const atuais = pessoas.map((p) => (p.id === r.pessoaId ? { ...p, gestor, versaoRH: r.versaoRH } : p));
        return { ...anterior, cadastro: { ...anterior.cadastro, pessoas: atuais } };
      });
      falha('');
      reler((v) => v + 1);
    } catch (e) {
      negarAcesso(e);
      throw e;
    } finally {
      gravar(false);
    }
  }
  const alterarVisibilidade = editar && servico.somenteRH && servico.exibirPessoa ? mudarVisibilidade : null;
  async function mudarVisibilidade(pessoa, exibirPessoa) {
    if (salvando) return false;
    const acao = exibirPessoa ? 'Reativar' : 'Inativar';
    const efeito = exibirPessoa
      ? 'A pessoa voltará ao setor e à contagem de postos preenchidos.'
      : 'A pessoa sairá do mapa e da contagem de postos preenchidos. Você poderá reativá-la em Cadastro RH → Inativas.';
    const alcance = servico.nuvem ? 'A mudança vale para toda a Direção. ' : '';
    const aviso = editor ? ' Os ajustes não salvos desta ficha serão descartados.' : '';
    if (
      !window.confirm(
        acao +
          ' ' +
          pessoa.nome +
          ' no organograma?\n\n' +
          efeito +
          '\n\n' +
          alcance +
          'O cadastro no RH e o número de postos previstos ficam intactos.' +
          aviso
      )
    )
      return false;
    try {
      gravar(true);
      const versaoAtual = await fila.concluir(base.versao);
      const r = await servico.exibirPessoa(pessoa.id, exibirPessoa, versaoAtual);
      falha('');
      carregar({ ...base, ...r });
      form(null);
      if (painel?.nome === 'Inativas no organograma' && !r.fora.length) exibir(null);
      return true;
    } catch (e) {
      negarAcesso(e);
      window.alert(e.message);
      return false;
    } finally {
      gravar(false);
    }
  }
  const vinculados = painel?.ref
    ? setores.flatMap((s) =>
        s.metricas
          .filter((m) => m.fonte === painel.origem && (m.id === painel.metrica || painel.origem === 'pcp'))
          .flatMap((m) => m.itens.filter((i) => i.id === painel.ref).map((i) => ({ m, i, s })))
      )
    : [];
  const titulo = editor ? tituloEditor(editor.tipo, editor.obj) : atual?.nome || painel?.nome;
  const avisos = recorte.filter((s) => s.cor === 'amarelo').length,
    criticos = recorte.filter((s) => s.cor === 'vermelho').length;
  const soma = (fn) => recorte.reduce((n, s) => n + fn(s), 0);
  const cadastro = base?.cadastro;
  const [inicioResultados, definirInicio] = useState({});
  const resultados =
    gerirRH && servico.resultados
      ? (setorId, pessoaId) => {
          definirInicio({ setorId, pessoaId });
          abrir('Custos e resultados');
        }
      : null;
  const exibirVagasRH = gerirRH && !reuniao && (!noMapa || (campos.vagas && !preferencias.restrita));
  const vagasRH = erro ? null : base?.vagasRH;
  const recrutamento = exibirVagasRH && resumoVagasRH(vagasRH);
  const resumo = [
    [
      'Pessoas',
      soma((s) => s.efetivo),
      campos?.lotacao === false ? 'No recorte' : soma((s) => s.alvo) +
        (cadastro ? ' posições previstas' : ' previstas · ' + recorte.length + ' setores'),
      UsersRound,
      'azul',
      'Organograma',
      '',
    ],
    (cadastro || campos?.alertas === false) && !criticos && !avisos
      ? [
          'Setores',
          recorte.length,
          campos?.quantidades === false ? 'No recorte' : recorte.filter((s) => s.efetivo).length + ' com pessoas',
          Network,
          'azul',
          'Organograma',
          '',
        ]
      : [
          'Setores críticos',
          criticos,
          avisos + ' em atenção',
          Activity,
          'vermelho',
          'Organograma',
          'vermelho',
        ],
    [
      'Postos únicos',
      soma((s) => s.descobertos.length),
      'Sem substituto registrado',
      ShieldAlert,
      'amarelo',
      'Cobertura',
      'postos',
    ],
    recrutamento
      ? ['Vagas no RH', recrutamento.total, recrutamento.detalhe, BriefcaseBusiness, 'verde', 'Quadro de vagas']
      : [
          'Vagas no mapa',
          soma((s) => s.vagas.reduce((n, v) => n + v.quantidade, 0)),
          campos?.lotacao === false || recorte.some(s=>s.parcialVisao) ? 'No recorte' : soma((s) => s.faltam) + ' a preencher no quadro',
          BriefcaseBusiness,
          'verde',
          'Quadro de vagas',
        ],
  ].filter((_,i) => !campos || [campos.quantidades,true,campos.cobertura,campos.vagas][i]);
  const propostas = estado?.pessoas.filter((p) => p.ativo && sugerida(p)).length || 0;
  const antigas = dados?.fontes.filter((f) => atrasada(f, em)) || [];
  const comCartoes = aba === 'Organograma' || aba === 'Cadastro RH' ||
    (aba === 'Organizar' && secao !== 'Competências');
  return (
    <QuadroComIndicadores
      ativo={!!resultados && (!reuniao || (noMapa && reuniao !== 'protegida')) && (!campos || campos.salarios || campos.vendas || campos.entregas) && (comCartoes || aba === 'Custos e resultados')}
      servico={servico}
      versao={base?.versao}
      revisao={versao}
      setores={recorte}
      pendente={salvando || pendente}
      negar={negarAcesso}
    >
      {reuniao && !noMapa && estado && (
        <Reuniao
          setores={setores}
          fontes={dados.fontes}
          antigas={antigas}
          local={servico.local && !servico.nuvem}
          fechar={() => apresentar(false)}
        />
      )}
      <div className="ov-head">
        <div>
          <div className="ov-label">Impresilk · Painel de gestão</div>
          <h1>Organograma Vivo</h1>
        </div>
        {estado && (
          <div className="ov-actions">
            <button
              className="ov-btn ov-apresentar"
              onClick={() => apresentar('protegida')}
              title="Reunião sem valores financeiros"
              aria-label="Modo reunião"
            >
              <Presentation />
              <span>Reunião</span>
            </button>
            <button className="ov-btn ov-magic" onClick={() => exibir({ nome: 'Assistente de IA' })}>
              <Sparkles /> Assistente de IA
            </button>
            {editar && (
              <>
                <button className="ov-btn ov-primary" onClick={() => exibir({ nome: 'Editar estrutura' })}>
                  <Network />
                  Editar estrutura
                </button>
                <button
                  className="ov-icon"
                  aria-label="Parâmetros do farol"
                  title="Parâmetros do farol"
                  onClick={() => editar('parametros')}
                >
                  <Settings2 />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {erro && (
        <div className="ov-warn" role="alert">
          {erro}
          {base && servico.somenteRH ? ' Exibindo a última leitura desta aba.' : ''}{' '}
          <button className="ov-btn" disabled={emEdicao || ocupado} onClick={() => reler(versao + 1)}>
            Tentar de novo
          </button>
        </div>
      )}
      {!base && !erro && (
        <p role="status">{servico.somenteRH ? 'Consultando equipe e fotos no RH…' : 'Carregando setores…'}</p>
      )}

      {estado && preferencias.pronto && (
        <>
          <div className="ov-sync">
            {cadastro && campos?.datas !== false && (
              <details className="rh-contexto">
                <summary>
                  <Clock3 /> {servico.somenteRH ? 'Consulta ao RH' : 'RH'} · {cadastro.data}{' '}
                  {campos?.sugestoes !== false && (!noMapa || !preferencias.restrita) && <span>
                    <i className="rh-sugestao" />
                    {propostas ? propostas + ' sugestões de setor' : 'Origem dos setores'}
                  </span>}
                </summary>
                <p>
                  O losango dourado identifica propostas por área ou cargo quando o RH não informa setor ou
                  subárea. Abra um cartão para conferir os vínculos de cada pessoa.
                </p>
                <p>
                  Para inativar ou reativar alguém, abra Cadastro RH → Lista de pessoas. O filtro “Inativas”
                  mostra quem está fora do organograma.
                </p>
                {servico.nuvem && (
                  <p>
                    O Supabase salva automaticamente as transferências, as posições ao soltar um cartão e as
                    ligações confirmadas. A Direção compartilha a mesma estrutura. Nomes, cargos e fotos
                    continuam vindo do RH. As mudanças no organograma não alteram o cadastro.
                  </p>
                )}
                {!dados.fontes.length && <p>Esta consulta traz apenas os dados da equipe.</p>}
              </details>
            )}
            {campos?.datas !== false && (!cadastro || dados.fontes.length > 0) && (
              <details>
                <summary>
                  <Clock3 />
                  {!dados.fontes.length && <span>Sem dados do ERP</span>}
                  {antigas.length > 0 || erro ? <b>Dados desatualizados</b> : null}
                  {dados.fontes.map((f) => (
                    <span key={f.id}>
                      {f.nome} · {quando(f.em)}
                    </span>
                  ))}
                  <span>Brasília</span>
                </summary>
                {dados.fontes.map((f) => (
                  <p key={f.id}>
                    <b>{f.nome}</b> · {f.detalhe}{' '}
                    {atrasada(f, em) ? 'Leitura inválida ou com mais de 2 horas. Farol suspenso.' : ''}
                  </p>
                ))}
                <p>
                  O farol só considera indicadores atuais com limites definidos. Cinza indica ausência de
                  avaliação.
                </p>
              </details>
            )}
            <div className="ov-sync-acoes">
              {!!fora.length && alterarVisibilidade && (!noMapa || !preferencias.restrita) && (
                <button
                  className="ov-btn ov-fora"
                  onClick={() => exibir({ nome: 'Inativas no organograma' })}
                >
                  <UserRoundMinus /> Inativas no organograma ({fora.length})
                </button>
              )}
              {servico.somenteRH ? (
                <div className="ov-privada">
                  {servico.nuvem && (
                    <>
                      <span
                        className={
                          'ov-nuvem' +
                          (envio?.erro
                            ? ' ov-nuvem-erro'
                            : salvando || pendente || !base.versao
                              ? ' ov-nuvem-pendente'
                              : '')
                        }
                        role="status"
                      >
                        {salvando || pendente || !base.versao ? <CloudUpload /> : <CircleCheck />}
                        {envio?.erro
                          ? 'Alterações não salvas'
                          : salvando || pendente
                            ? 'Salvando automaticamente…'
                            : base.versao
                              ? 'Salvo no Supabase · v' + base.versao + (campos?.datas === false ? '' : ' · ' + quando(base.salvoEm))
                              : 'Primeira versão ainda não salva'}
                      </span>
                      {editar && (
                        <button className="ov-btn" disabled={salvando || ocupado || !!envio?.erro || (!pendente && (!!base.versao || emEdicao))}
                          title="A estrutura compartilhada é salva automaticamente após cada alteração confirmada"
                          onClick={() => (pendente ? fila.concluir(base.versao) : salvar(estado)).catch(e=>falha(e.message))}>
                          <CloudUpload /> Salvar estrutura
                        </button>
                      )}
                      {editar && <button className="ov-btn" disabled={emEdicao || ocupado}
                        title="Cópia técnica completa da estrutura"
                        onClick={() => {
                          if(window.confirm('O backup contém toda a estrutura, inclusive os itens ocultos nesta visão. Baixar a cópia técnica?'))
                            baixar(arquivoPrivado(base), 'Organograma-Impresilk');
                        }}>
                        <Download /> Backup completo
                      </button>}
                    </>
                  )}
                  <button
                    className="ov-btn ov-atualizar-rh"
                    title="Recarregar a estrutura salva e consultar o RH"
                    disabled={emEdicao || ocupado}
                    onClick={() => reler((v) => v + 1)}
                  >
                    <RefreshCw /> {ocupado ? 'Atualizando…' : 'Atualizar RH'}
                  </button>
                </div>
              ) : servico.local ? (
                <div className="ov-preview">
                  Prévia local · dados fixos
                  <button className="ov-btn" onClick={() => baixar(estado)}>
                    <Download />
                    Exportar estrutura
                  </button>
                </div>
              ) : (
                <button
                  className="ov-icon"
                  aria-label="Atualizar"
                  disabled={ocupado}
                  onClick={() => reler(versao + 1)}
                >
                  <RefreshCw />
                </button>
              )}
            </div>
          </div>
          {envio?.erro && (
            <div role="alert" className="ov-warn ov-falha-auto">
              <strong>Alterações não salvas.</strong> {envio.erro.message}
              <div className="ov-actions">
                {podeRepetir(envio.erro) && (
                  <button className="ov-btn" onClick={() => fila.repetir()}>
                    Tentar novamente
                  </button>
                )}
                <button
                  className="ov-btn"
                  onClick={() => baixar(arquivoPrivado({ ...base, estado }), 'Rascunho-Organograma')}
                >
                  <Download /> Exportar rascunho
                </button>
                <button
                  className="ov-btn"
                  onClick={() => {
                    if (
                      !window.confirm(
                        'Descartar as mudanças locais sem confirmação e carregar a versão salva?'
                      )
                    )
                      return;
                    fila.descartar();
                    form(null);
                    exibir(null);
                    reler((v) => v + 1);
                  }}
                >
                  Recarregar versão salva
                </button>
              </div>
            </div>
          )}
          {base.soNestaAba && !!fora.length && (
            <div className="ov-warn" role="status">
              O navegador não salvou a preferência. A inativação vale só nesta aba.
            </div>
          )}
          {servico.local && base.aviso && (
            <div className="ov-warn" role="alert">
              {base.aviso}
            </div>
          )}
          {campos?.indicadores !== false && !!resumo.length && <div className="ov-stats" style={{'--ovp-n':resumo.length}}>
            {resumo.map(([nome, n, hint, Icon, cor, destino, f]) => (
              <button
                key={nome}
                data-vagas-rh={(exibirVagasRH && destino === 'Quadro de vagas') || undefined}
                onClick={() => abrir(destino, f)}
              >
                <span className={'ov-tile ov-' + cor}>
                  <Icon />
                </span>
                <span>
                  <small>{nome}</small>
                  <strong>{n}</strong>
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </div>}
          {exibirVagasRH && <VagasRH vagas={vagasRH} mostrarTodas={aba === 'Quadro de vagas'} />}
          {base.acessoRHIndisponivel && (
            <div role="status" className="ov-warn">
              Não foi possível conferir a permissão para alterar gestores e ver vagas e resultados do RH. Use “Atualizar RH”
              para tentar de novo.
            </div>
          )}
          <nav className="ov-tabs" aria-label="Seções do organograma">
            {Object.entries(abas)
              .filter(
                ([n]) =>
                  (resultados || n !== 'Custos e resultados') &&
                  (editar || n !== 'Organizar') &&
                  (cadastro || n !== 'Cadastro RH')
              )
              .map(([nome, Icon]) => (
                <button
                  aria-label={nome}
                  aria-current={nome === aba ? 'page' : undefined}
                  key={nome}
                  onClick={() => (nome === 'Custos e resultados' ? resultados() : abrir(nome))}
                >
                  <Icon />
                  {nome}
                  {nome === 'Alertas' && (!noMapa || !preferencias.restrita) && lista.length > 0 && <b>{lista.length}</b>}
                </button>
              ))}
          </nav>
          {comCartoes && (!noMapa || !preferencias.restrita) && <BarraCartoes />}
          {aba === 'Custos e resultados' && resultados && !reuniao && (
            <Resultados inicio={inicioResultados} setores={setores} />
          )}
          {aba === 'Cadastro RH' && cadastro && (
            <Cadastro
              cadastro={cadastro}
              versao={base.versao}
              resultados={
                resultados && ((id) => resultados(estado.pessoas.find((p) => p.id === id)?.setorId, id))
              }
              alterarGestor={gerirRH && servico.alterarGestor ? trocarGestor : null}
              retratos={base.retratos}
              fora={fora}
              alterarVisibilidade={alterarVisibilidade}
              bloqueado={salvando || ocupado || pendente}
            />
          )}
          {noMapa && <VisaoMapa p={preferencias} setores={setores} estado={estado} detalhar={detalhar}
            destacarId={atual?.id} ir={navegar} resultados={!!resultados} dataRH={cadastro?.data}
            reuniao={reuniao} apresentar={apresentar} gerenciar={editar && (s=>{
              vincular(s.id);
              navegar('Organizar');
            })}/>}
          {aba === 'Organizar' && editar && (
            <Organizar
              abrirVinculos={destinoVinculos}
              secao={secao}
              mudar={navegar}
              setores={setores}
              destacarId={atual?.id}
              estado={estado}
              retratos={base.retratos}
              sugestoes={base.sugestoes}
              servico={servico}
              alterarVisibilidade={alterarVisibilidade}
              aoSalvar={salvar}
              salvando={salvando}
              detalhar={detalhar}
              editar={editar}
              aoAutomatico={automatico}
              envio={envio}
              ir={navegar}
            />
          )}
          {aba === 'Quadro de vagas' && <Vagas setores={setores} estado={estado} editar={editar} />}
          {aba === 'Cobertura' && (
            <Cobertura key={filtro} setores={setores} editar={editar} soDescobertos={filtro === 'postos'} />
          )}
          {aba === 'Histórico' && <Historico estado={estado} />}
          {aba === 'Alertas' && (
            <Alertas alertas={lista} local={servico.local && !servico.nuvem} editar={editar} />
          )}
          {titulo && (
            <Lateral
              key={editor ? titulo : atual?.id || titulo}
              titulo={titulo}
              fechar={sair}
              voltar={(editor && painel) || (!editor && anterior) ? voltarDetalhe : null}
              rotuloVoltar={editor ? 'Voltar' : anterior && 'Voltar para ' + anterior.nome}
              salvando={salvando}
            >
              {editor ? (
                <Editores
                  {...editor}
                  aoAutomatico={servico.nuvem ? automatico : null}
                  envio={envio}
                  alterarVisibilidade={alterarVisibilidade}
                  somenteRH={servico.somenteRH}
                  marcarEquipes={marcarEquipes}
                  retratos={base.retratos}
                  estado={estado}
                  dados={dados}
                  aoSalvar={(tipo, x, edicaoEquipes) =>
                    salvar(registrar(estado, tipo, x, agora()), edicaoEquipes)
                  }
                  salvando={salvando}
                />
              ) : atual ? (
                <Detalhe
                  resultados={resultados}
                  alterarVisibilidade={alterarVisibilidade}
                  somenteRH={servico.somenteRH}
                  mapaPendente={pendente}
                  cadastro={cadastro}
                  setores={setores}
                  detalhar={detalhar}
                  s={atual}
                  dia={brasilia(em).dia}
                  fontes={dados.fontes}
                  editar={editar}
                  abrir={abrir}
                />
              ) : painel.nome === 'Inativas no organograma' ? (
                <>
                  <p>
                    Estas pessoas continuam no Cadastro RH. Ao reativar, elas voltam ao setor indicado e à
                    contagem de postos preenchidos.
                  </p>
                  {fora.map((p) => (
                    <button
                      className="ov-row ov-recolocar"
                      disabled={salvando}
                      key={p.id}
                      aria-label={'Reativar ' + p.nome + ' no organograma'}
                      onClick={() => alterarVisibilidade(p, true)}
                    >
                      <Iniciais nome={p.nome} foto={base.retratos?.[p.rhId]?.fotoDataUrl} />
                      <span>
                        <b>{p.nome}</b>
                        <small>
                          {setores.find((s) => s.id === p.setorId)?.nome} · {p.cargo}
                        </small>
                      </span>
                      <strong>
                        <UserRoundPlus aria-hidden="true" /> Reativar
                      </strong>
                    </button>
                  ))}
                  {!fora.length && <p>Ninguém fora do organograma.</p>}
                  {base.soNestaAba && <small>Preferência temporária nesta aba.</small>}
                </>
              ) : painel.nome === 'Ficha do item' ? (
                <>
                  {vinculados.length ? (
                    <>
                      <h2>{vinculados[0].i.titulo}</h2>
                      <small>Referência {painel.ref} · Registro sincronizado</small>
                      {vinculados.map(({ m, i, s }, j) => (
                        <div className="ov-ref" key={j}>
                          <h3>{s.nome}</h3>
                          <b>{m.nome}</b>
                          <p>{i.detalhe}</p>
                          <button
                            className="ov-btn"
                            onClick={() => {
                              sair();
                              detalhar(s);
                            }}
                          >
                            Ver setor
                          </button>
                        </div>
                      ))}
                    </>
                  ) : (
                    <p>Esta referência não consta na leitura atual. Confira a atualização da fonte.</p>
                  )}
                </>
              ) : painel.nome === 'Assistente de IA' ? (
                <Assistente
                  setores={setores}
                  detalhar={detalhar}
                  memoria={servico.somenteRH ? null : 'impresilk:ov:ia:' + (usuario || 'privado')}
                />
              ) : (
                <Estrutura somenteRH={servico.somenteRH} setores={setores} editar={editar} />
              )}
            </Lateral>
          )}
        </>
      )}
    </QuadroComIndicadores>
  );
}
