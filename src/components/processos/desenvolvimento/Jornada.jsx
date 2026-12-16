import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardList, ExternalLink, FolderOpen, UsersRound } from 'lucide-react';
import { adicionarJornada, etapasSugeridas, moverEtapa } from '../../../lib/calc/consultoria-jornada.js';
import './jornada.css';

export function ModeloJornada({ ficha, mudar, concluir, abrir }) {
  const inicio = useRef(null);
  useEffect(() => {
    const grupo = inicio.current;
    if (abrir && grupo) {
      grupo.open = true;
      grupo.querySelector('summary')?.focus({ preventScroll: true });
      grupo.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [abrir]);
  const [ignorar, excluir] = useState([]);
  const [erro, avisar] = useState('');
  const propostas = etapasSugeridas(ficha.etapas);
  const incluir = propostas.filter(([titulo]) => !ignorar.includes(titulo));
  const livre = 100 - ficha.etapas.length;
  if (!propostas.length) return null;
  return (
    <details className="cj-modelo" ref={inicio}>
      <summary><ClipboardList size={17}/> Usar modelo de desenvolvimento de lideranças</summary>
      <p>Escolha as etapas que quer acrescentar. Os prazos ficam em branco e você pode ajustar a ordem e os responsáveis antes de salvar a ficha.</p>
      <div className="cj-escolhas">
        {propostas.map(([titulo, objetivo]) => (
          <label key={titulo}>
            <input type="checkbox" checked={!ignorar.includes(titulo)}
              onChange={e => excluir(e.target.checked ? ignorar.filter(x => x !== titulo) : [...ignorar, titulo])}/>
            <span><strong>{titulo}</strong><small>{objetivo}</small></span>
          </label>
        ))}
      </div>
      {!ficha.responsavelRhId && <p>Selecione primeiro o responsável pelo processo.</p>}
      {incluir.length > livre && <p>Esta ficha ainda comporta {livre} etapas.</p>}
      {erro && <p role="alert">{erro}</p>}
      <button type="button" className="btn-primary" disabled={!ficha.responsavelRhId || !incluir.length || incluir.length > livre}
        onClick={() => {
          try {
            const nova = adicionarJornada(ficha, incluir.map(([titulo]) => titulo));
            mudar('etapas', nova.etapas);
            concluir(incluir.length);
            avisar('');
            excluir([]);
          } catch(e) { avisar(e.message); }
        }}>
        Adicionar ao rascunho ({incluir.length})
      </button>
    </details>
  );
}

export function VinculosDaEtapa({ ficha, etapa, indice, mudar, editar }) {
  const pessoas = ficha.envolvidos.map(p => ({ id: p.rhId, nome: p.nome }));
  const alterar = (campo, id, incluir) => {
    const escolhidos = etapa[campo] || [];
    editar(etapa.id, campo, incluir ? [...escolhidos, id] : escolhidos.filter(x => x !== id));
  };
  return (
    <div className="cj-vinculos">
      <div className="cj-mover">
        <span>Posição {indice + 1} de {ficha.etapas.length}</span>
        {[[-1, 'Subir', ArrowUp], [1, 'Descer', ArrowDown]].map(([passo, texto, Icone]) => (
          <button type="button" className="btn-outline" key={texto}
            aria-label={texto + ' etapa ' + (etapa.titulo || indice + 1)}
            disabled={indice + passo < 0 || indice + passo >= ficha.etapas.length}
            onClick={() => mudar('etapas', moverEtapa(ficha.etapas, etapa.id, passo))}>
            <Icone size={14}/>{texto}
          </button>
        ))}
      </div>
      {[['participantesRhIds', 'Participantes desta etapa', pessoas],
        ['arquivoIds', 'Documentos da ficha', ficha.anexos || []]].map(([campo, titulo, lista]) => (
        <details key={campo}>
          <summary>{titulo} ({etapa[campo]?.length || 0})</summary>
          <div className="cj-escolhas">
            {lista.map(op => <label key={op.id}>
              <input type="checkbox" checked={etapa[campo]?.includes(op.id) || false}
                onChange={e => alterar(campo, op.id, e.target.checked)}/>
              <span>{op.nome}</span>
            </label>)}
          </div>
          {!lista.length && <small>{campo === 'arquivoIds' ? 'Anexe os documentos na aba Arquivos para vinculá-los aqui.' : 'Adicione os participantes à ficha.'}</small>}
          {campo === 'arquivoIds' && !!lista.length && <small>O vínculo preserva as permissões da aba Arquivos.</small>}
        </details>
      ))}
    </div>
  );
}

export function DetalhesDaEtapa({ item, etapa, abrir, ocupado }) {
  const pessoas = (item.envolvidos || []).filter(p => etapa.participantesRhIds?.includes(p.rhId));
  const arquivos = (item.anexos || []).filter(a => etapa.arquivoIds?.includes(a.id));
  const pasta = item.permissoesDesenvolvimento?.gerir &&
    item.desenvolvimento?.pastas?.find(p => p.tipo === 'etapa' && p.refId === etapa.id);
  if (!pessoas.length && !arquivos.length && !pasta) return null;
  return (
    <div className="cj-dados">
      {!!pessoas.length && <p><UsersRound size={15}/> {pessoas.map(p => p.nome).join(' · ')}</p>}
      {pasta && <a className="cs-btn" href={pasta.url} target="_blank" rel="noopener noreferrer">
        <FolderOpen size={15}/> Pasta da etapa <ExternalLink size={14}/>
      </a>}
      {arquivos.map(a => <button className="cs-btn" key={a.id} type="button"
        disabled={ocupado || !abrir} onClick={() => abrir(a)}>{a.nome}</button>)}
    </div>
  );
}
