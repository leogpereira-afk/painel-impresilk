import { useMemo, useState } from 'react';
import { Building2, Check, Copy, FolderOpen, Landmark } from 'lucide-react';
import {
  ATALHOS_DRIVE_LICITACOES, CONTA_LICITACOES, RESPONSAVEIS_KIT,
  montarKitHabilitacao, textoContaLicitacoes,
} from '../lib/licitacoes-kit-habilitacao.mjs';
import { linkExibivelDocumento, rotuloLinkDocumento, rotuloSituacaoKit, textoValidadeKit } from '../lib/calc/documentos-licitacoes.js';
import './licitacoes-operacao.css';

const CAMPOS_CONTA = [
  ['banco', 'Banco', valor => `${valor.banco} (${valor.codigo})`],
  ['agencia', 'Agência', valor => valor.agencia],
  ['conta', 'Conta corrente', valor => valor.conta],
];

function tomSituacao(grupo) {
  if (grupo === 'ok') return 'ok';
  if (grupo === 'vencido') return 'bad';
  if (grupo === 'urgente' || grupo === 'conferir') return 'warn';
  return 'neutro';
}

export default function OperacaoLicitacoes({ documentos = [], hoje }) {
  const [copiado, setCopiado] = useState('');
  const [avisoCopia, setAvisoCopia] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [recorte, setRecorte] = useState('');
  const [busca, setBusca] = useState('');
  const grupos = useMemo(() => montarKitHabilitacao(documentos, hoje), [documentos, hoje]);
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  async function copiar(texto, id) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setAvisoCopia('');
    } catch {
      setCopiado('');
      setAvisoCopia('Não foi possível copiar automaticamente. Selecione o valor na tela.');
    }
  }
  return <section className="lic-op" aria-labelledby="lic-op-titulo">
    <header className="lic-op-heading">
      <div>
        <span className="lac-eyebrow"><Landmark size={14} aria-hidden="true" />DADOS CADASTRAIS</span>
        <h2 id="lic-op-titulo">Conta, arquivos e kit de habilitação</h2>
        <p>Conta oficial para licitações, atalhos do Drive e o kit único organizado por quem precisa agir.</p>
      </div>
    </header>
    <div className="lic-op-topo">
      <article className="lic-op-conta">
        <header><Building2 size={18} aria-hidden="true" /><div><small>Conta oficial de licitações</small><h3>Banco do Brasil</h3></div></header>
        <dl>
          {CAMPOS_CONTA.map(([id, rotulo, ler]) => <div key={id}>
            <dt>{rotulo}</dt>
            <dd>
              <span>{ler(CONTA_LICITACOES)}</span>
              <button type="button" className="btn-ghost" onClick={() => copiar(ler(CONTA_LICITACOES), id)} aria-label={`Copiar ${rotulo.toLocaleLowerCase('pt-BR')}`}>
                {copiado === id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copiado === id ? 'Copiado' : 'Copiar'}
              </button>
            </dd>
          </div>)}
        </dl>
        {avisoCopia && <p className="lic-op-vazio" role="status">{avisoCopia}</p>}
        <button type="button" className="btn-outline" onClick={() => copiar(textoContaLicitacoes(), 'tudo')}>
          {copiado === 'tudo' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copiado === 'tudo' ? 'Conta copiada' : 'Copiar conta completa'}
        </button>
      </article>
      <article className="lic-op-drive">
        <header><FolderOpen size={18} aria-hidden="true" /><div><small>Google Drive</small><h3>Atalhos da pasta de licitações</h3></div></header>
        <ul>
          {ATALHOS_DRIVE_LICITACOES.map(atalho => <li key={atalho.id}>
            <a href={atalho.url} target="_blank" rel="noopener noreferrer">{atalho.rotulo}</a>
          </li>)}
        </ul>
      </article>
    </div>
    <div className="lic-op-kit">
      <div className="lic-op-kit-topo">
        <div>
          <h3>Documentos / kit de habilitação</h3>
          <p>O status sai do acervo de Licitações quando o documento está vinculado. Sem vínculo, o item continua na lista até os dados serem atualizados.</p>
        </div>
        <label className="label lic-op-busca">Buscar no kit
          <input className="input" type="search" value={busca} onChange={evento => setBusca(evento.target.value)} placeholder="Documento ou situação" />
        </label>
      </div>
      <div className="lic-op-filtros" role="group" aria-label="Responsável do kit">
        <button type="button" aria-pressed={responsavel === ''} onClick={() => setResponsavel('')}>Todos</button>
        {RESPONSAVEIS_KIT.map(opcao => <button type="button" key={opcao.id} aria-pressed={responsavel === opcao.id} onClick={() => setResponsavel(atual => atual === opcao.id ? '' : opcao.id)}>{opcao.nome}</button>)}
      </div>
      <div className="lic-op-filtros" role="group" aria-label="Situação do kit">
        <button type="button" aria-pressed={recorte === ''} onClick={() => setRecorte('')}>Todas as situações</button>
        <button type="button" aria-pressed={recorte === 'atencao'} onClick={() => setRecorte(atual => atual === 'atencao' ? '' : 'atencao')}>Precisam de ação</button>
        <button type="button" aria-pressed={recorte === 'ok'} onClick={() => setRecorte(atual => atual === 'ok' ? '' : 'ok')}>Em dia</button>
        <button type="button" aria-pressed={recorte === 'acervo'} onClick={() => setRecorte(atual => atual === 'acervo' ? '' : 'acervo')}>Sem vínculo no acervo</button>
      </div>
      <div className="lic-op-grupos">
        {grupos.filter(grupo => !responsavel || grupo.id === responsavel).map(grupo => {
          const linhas = [...grupo.itens, ...grupo.extras].filter(item => {
            const atencao = ['vencido', 'urgente', 'conferir'].includes(item.situacao.grupo);
            if (recorte === 'atencao' && !atencao) return false;
            if (recorte === 'ok' && item.situacao.grupo !== 'ok') return false;
            if (recorte === 'acervo' && item.situacao.grupo !== 'acervo') return false;
            if (!termo) return true;
            return `${item.nome} ${item.documento?.nome || ''} ${item.situacao.rotulo} ${rotuloSituacaoKit(item)} ${textoValidadeKit(item.documento)} ${item.documento?.categoria || ''} ${item.documento?.observacao || ''}`.toLocaleLowerCase('pt-BR').includes(termo);
          });
          return <section key={grupo.id} aria-labelledby={`lic-op-${grupo.id}`}>
            <header>
              <h4 id={`lic-op-${grupo.id}`}>{grupo.nome}</h4>
              <p>{grupo.descricao}</p>
              <span>{linhas.length} {linhas.length === 1 ? 'item' : 'itens'}</span>
            </header>
            {linhas.length ? <ul>{linhas.map(item => {
              const titulo = item.documento?.nome || item.nome;
              const complemento = item.documento && item.documento.nome !== item.nome ? item.nome : (item.documento?.categoria || (item.fixo === 'conta' ? 'Conta do painel' : item.extra ? 'Incluído pelo responsável informado no acervo' : 'Catálogo do kit'));
              const link = linkExibivelDocumento(item.documento?.linkOficial);
              return <li key={item.id}>
                <div>
                  <strong>{titulo}</strong>
                  <small>{complemento}{item.documento ? ` · ${textoValidadeKit(item.documento)}` : ''}</small>
                  {item.documento?.observacao && <small>{item.documento.observacao}</small>}
                  {link && <a href={link} target="_blank" rel="noopener noreferrer">{rotuloLinkDocumento(link)}</a>}
                </div>
                <span className={`lac-badge is-${tomSituacao(item.situacao.grupo)}`}>{rotuloSituacaoKit(item)}</span>
                <button type="button" className="btn-ghost" onClick={() => copiar(titulo, item.id)} aria-label={`Copiar ${titulo}`}>
                  {copiado === item.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  {copiado === item.id ? 'Copiado' : 'Copiar'}
                </button>
              </li>;
            })}</ul> : <p className="lic-op-vazio">Nenhum item deste responsável no recorte.</p>}
          </section>;
        })}
      </div>
    </div>
  </section>;
}
