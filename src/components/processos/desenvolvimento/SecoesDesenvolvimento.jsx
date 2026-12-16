import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw, ExternalLink, FolderOpen, ShieldCheck, UserRoundCheck } from 'lucide-react';
import { chamarProcesso } from '../../../services/processos.js';
import { indicadoresConsultoria } from '../../../lib/calc/consultoria-indicadores.js';
import Pessoas from './Pessoas.jsx';
import Ferramentas from './Ferramentas.jsx';
import Gestao from './Gestao.jsx';
import Relatorios, { baixarRelatorio } from './Relatorios.jsx';
import PainelConsultoria, { ReuniaoConsultoria } from './PainelConsultoria.jsx';
import { useProtegerFicha } from './rascunhos.js';
import './consultoria.css';

export function CarregarConsultoria({ id, atualizar, voltar }) {
  const [tentativa, repetir] = useState(0);
  const [erro, falhar] = useState('');
  const receber = useRef(atualizar);
  useEffect(() => { receber.current = atualizar; }, [atualizar]);
  useEffect(() => {
    let ativo = true;
    falhar('');
    const limite = setTimeout(() => {
      ativo = false;
      falhar('A consulta demorou mais de 20 segundos. Confira a conexão e tente novamente.');
    }, 20000);
    chamarProcesso('obter', { id }).then(({ item }) => {
      if (!ativo) return;
      if (item?.id !== id || item.tipo !== 'consultoria') throw Error('A consulta não retornou a ficha solicitada.');
      receber.current(item);
    }).catch(e => { if (ativo) falhar(e.message); }).finally(() => clearTimeout(limite));
    return () => { ativo = false; clearTimeout(limite); };
  }, [id, tentativa]);
  return (
    <section className="cs-viva">
      <div className="cs-card cs-flex">
        {voltar && <button className="cs-btn" type="button" onClick={voltar}><ArrowLeft size={16}/> Voltar à lista</button>}
        {erro ? <>
          <p role="alert">{erro}</p>
          <button className="cs-btn cs-primary" type="button" onClick={() => repetir(v => v + 1)}>
            <RefreshCw size={16}/> Tentar novamente
          </button>
        </> : <p role="status">Carregando a consultoria e seus indicadores…</p>}
      </div>
    </section>
  );
}

const secoes = {
  desenvolvimento: Pessoas,
  ferramentas: Ferramentas,
  gestao: Gestao,
  relatorios: Relatorios,
};

export function SecoesDesenvolvimento({ item, aba, destino, executar, ocupado, ir, editar, abrir, reuniao, fecharReuniao }) {
  useProtegerFicha(!item.convidado);
  const permissoes = item.permissoesDesenvolvimento;
  const [perfis, carregar] = useState(null);
  const [falhaRH, avisar] = useState(false);
  const [consulta, renovar] = useState(0);
  const [hora, marcar] = useState(() => Date.now());
  const identidade = JSON.stringify([item.id, item.envolvidos.map(p => p.rhId)]);
  const geracao = useRef(null);
  useEffect(() => () => geracao.current?.abort(), [item.id, item.versao, identidade, permissoes.gerir]);
  const [baixando, sinalizar] = useState(false);
  const [erroPdf, erro] = useState('');
  const [visitadas, lembrar] = useState([]);
  // O resumo não precisa de retratos. Carga sob demanda e só para a gestão.
  const precisaPerfis = permissoes.gerir && [aba, ...visitadas].some(id => ['desenvolvimento','relatorios'].includes(id));
  useEffect(() => {
    marcar(Date.now());
    const timer = setInterval(() => marcar(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [item.versao]);
  useEffect(() => {
    if (!precisaPerfis) { carregar(null); return; }
    let ativo = true;
    avisar(false);
    const limite = setTimeout(() => {
      ativo = false;
      avisar(true);
    }, 12000);
    chamarProcesso('perfisConsultoria', { id: item.id }).then(r => {
      if (!ativo) return;
      if (!Array.isArray(r.perfis)) throw Error('Perfis indisponíveis');
      avisar(r.parcial === true);
      carregar({ identidade, mapa: new Map(r.perfis.map(p => [p.rhId, p])) });
    }).catch(() => { if (ativo) avisar(true); }).finally(() => clearTimeout(limite));
    return () => { ativo = false; clearTimeout(limite); };
  }, [identidade, item.id, precisaPerfis, consulta]);
  useEffect(() => {
    if (Object.hasOwn(secoes, aba)) lembrar(xs => xs.includes(aba) ? xs : [...xs, aba]);
    erro('');
  }, [aba]);
  const ficha = useMemo(() => {
    if (!permissoes.gerir || perfis?.identidade !== identidade) return item;
    return { ...item, envolvidos: item.envolvidos.map(p => {
      const perfil = perfis.mapa.get(p.rhId);
      return perfil ? {
        ...p, fotoDataUrl: perfil.fotoDataUrl || '', gestor: perfil.gestor || '',
        area: perfil.area || p.area, cargo: perfil.cargo || p.cargo,
      } : p;
    }) };
  }, [identidade, item, perfis, permissoes.gerir]);
  const indicadores = useMemo(() => indicadoresConsultoria(ficha, new Date(hora)), [ficha, hora]);

  async function relatorio(tipo, rhId = '') {
    if (baixando) return;
    erro('');
    const pedido = new AbortController();
    geracao.current = pedido;
    sinalizar(true);
    try {
      await baixarRelatorio({ item: ficha, indicadores, permissoes, tipo, rhId, signal: pedido.signal });
    } catch (e) {
      if (!pedido.signal.aborted) erro(e.message || 'Não foi possível preparar o PDF. Tente novamente.');
    } finally {
      geracao.current = null;
      sinalizar(false);
    }
  }

  const buscando = precisaPerfis && perfis?.identidade !== identidade && !falhaRH;
  const comuns = { item: ficha, indicadores, permissoes, executar, ocupado: ocupado || baixando, ir, relatorio };
  const pastas = permissoes.gerir ? item.desenvolvimento?.pastas || [] : [];
  return (
    <>
      {erroPdf && <p role="alert" className="cs-aviso">{erroPdf}</p>}
      {baixando && <p role="status" className="cs-muted">Preparando o PDF…</p>}
      {buscando && ['desenvolvimento','relatorios'].includes(aba) &&
        <p role="status" className="cs-muted">Consultando fotos e cargos do RH…</p>}
      {permissoes.gerir && falhaRH && ['desenvolvimento','relatorios'].includes(aba) &&
        <div role="status" className="cs-aviso">Alguns dados do RH não carregaram. Você pode continuar com os dados da ficha.
          <button className="cs-btn" type="button" onClick={() => renovar(v => v + 1)}>Tentar novamente</button>
        </div>}
      {reuniao && permissoes.gerir && <ReuniaoConsultoria {...comuns} fechar={fecharReuniao}/>}
      {aba === 'resumo' && <PainelConsultoria {...comuns} editar={editar}/>}
      {Object.entries(secoes).map(([id, Componente]) => {
        if (id === 'gestao' && !permissoes.gerir) return null;
        if (aba !== id && !visitadas.includes(id)) return null;
        return <div key={id} hidden={aba !== id}>
          <Componente {...comuns} selecionado={destino[id] || ''} ativo={aba === id} abrir={abrir}/>
        </div>;
      })}
      {permissoes.gerir && aba === 'acesso' && (
        <aside className="cs-card cs-acesso">
          <ShieldCheck size={24} aria-hidden="true"/>
          <div>
            <h2>Quem aparece para o consultor</h2>
            <p className="cs-muted">A gestão liberou {item.desenvolvimento?.compartilhados?.length || 0} de {item.envolvidos.length} participantes.
              {' '}Somente consultores cadastrados com convite direto de edição podem acompanhar essas pessoas.
              Cada consultor vê suas próprias ferramentas e avaliações. O link completo só aparece ao gerar ou substituir o convite.</p>
          </div>
          <button type="button" className="cs-btn" disabled={ocupado} onClick={() => ir('gestao','compartilhados')}>
            <UserRoundCheck size={16}/> Escolher participantes
          </button>
        </aside>
      )}
      {permissoes.gerir && aba === 'arquivos' && (
        <section className="cs-card cs-flex">
          <h2><FolderOpen size={18}/> Google Drive</h2>
          {pastas.filter(p => ['consultoria','materiais','relatorios'].includes(p.tipo)).map(p =>
            <a key={p.tipo} className="cs-btn" target="_blank" rel="noopener noreferrer" href={p.url}>
              {{ consultoria: 'Pasta da consultoria', materiais: 'Materiais e ferramentas', relatorios: 'Relatórios' }[p.tipo]}
              <ExternalLink size={15}/>
            </a>
          )}
          <button className="cs-btn" type="button" onClick={() => ir('gestao', 'pastas')}>Configurar pastas</button>
        </section>
      )}
    </>
  );
}
