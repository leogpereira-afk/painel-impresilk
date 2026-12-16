import { CalendarDays, ExternalLink, FileDown, FolderOpen, Link2, Presentation, UsersRound } from 'lucide-react';
import { PRIORIDADES, SETORES, SITUACOES } from '../../../../supabase/functions/_shared/processos.mjs';
import SilkHeader from '../../SilkHeader.jsx';

export default function CabecalhoConsultoria({ item, ir, ocupado, concluidas, reuniao }) {
  const permissoes = item.permissoesDesenvolvimento;
  const pasta = permissoes?.gerir && item.desenvolvimento?.pastas?.find(p => p.tipo === 'consultoria');
  const total = item.etapas.length;
  return (
    <section className="cs-topo">
      <SilkHeader
        titulo={item.titulo} animado={false}
        contexto={['CONSULTORIA', item.empresa].filter(Boolean).join('  ·  ')}
        descricao={[item.especialidade, SETORES[item.setor]].filter(Boolean).join('  ·  ')}
        acao={<>
          {pasta ? (
            <a className="cs-btn" target="_blank" rel="noopener noreferrer" href={pasta.url}>
              <FolderOpen size={16}/> Abrir Drive <ExternalLink size={14}/>
            </a>
          ) : permissoes?.gerir && (
            <button type="button" className="cs-btn" onClick={() => ir('gestao','pastas')} disabled={ocupado}>
              <FolderOpen size={16}/> Vincular Drive
            </button>
          )}
          {permissoes && <button type="button" className="cs-btn" onClick={() => ir('relatorios')} disabled={ocupado}>
            <FileDown size={16}/> Baixar PDF
          </button>}
          {permissoes?.gerir && <button type="button" className="cs-btn" onClick={reuniao} disabled={ocupado}>
            <Presentation size={16}/> Reunião
          </button>}
          {item.podeAdministrarConsultoria && (
            <button type="button" className="cs-btn btn-primary" onClick={() => ir('acesso')} disabled={ocupado}>
              <Link2 size={16}/> {item.convidado ? 'Gerenciar acessos' : 'Acesso do consultor'}
            </button>
          )}
        </>}
      />
      <div className="cs-faixa">
        <strong>{SITUACOES[item.situacao]}</strong>
        {item.prioridade && <span>Prioridade {PRIORIDADES[item.prioridade]?.toLowerCase()}</span>}
        <span><CalendarDays size={15}/> {item.prazo ? 'Prazo ' + item.prazo.split('-').reverse().join('/') : 'Prazo a definir'}</span>
        {permissoes?.gerir && <button type="button" onClick={() => ir('desenvolvimento')} disabled={ocupado}>
          <UsersRound size={15}/> {item.envolvidos.length} {item.envolvidos.length === 1 ? 'participante' : 'participantes'}
        </button>}
        <button type="button" onClick={() => ir('etapas')} disabled={ocupado} className="cs-caminho">
          {total ? <>
            <progress max={total} value={concluidas} aria-label="Etapas validadas"/>
            {concluidas} de {total} {total === 1 ? 'etapa validada' : 'etapas validadas'}
          </> : 'Planejar etapas'}
        </button>
      </div>
      {item.objetivo && <details className="cs-objetivo">
        <summary>Objetivo do trabalho</summary>
        <p>{item.objetivo}</p>
      </details>}
    </section>
  );
}
