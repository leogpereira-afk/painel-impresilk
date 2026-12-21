import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Copy, FileText, MessageSquare, ShieldCheck } from 'lucide-react';
import { buscarRegras, perguntaBusca, REVISAO_REFERENCIA } from '../../lib/financeiro/classificacao.js';
import { dataLonga } from '../../lib/format.js';

const empresaDaRegra = r => ({impresilk:'Impresilk', universo:'Universo'})[r.empresa] || r.empresaPadrao || 'A confirmar';
const selecoes = [
  ['categoria','Categoria'],['operacao','Operação'],['centro','Centro de custos'],['estado','Validação'],
];
const opcoes = (linhas,k) => k === 'estado'
  ? ['Aguardando validação','Classificação validada']
  : [...new Set(linhas.map(r => r[k]).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt'));

function Detalhes({r, abrirArquivo, acesso}) {
  const [mensagem,setMensagem] = useState('');
  const [solicitacao,setSolicitacao] = useState(false);
  const empresa = empresaDaRegra(r);
  const texto = ['Solicito validação da Diretoria para '+r.situacao+'.',
    'Empresa a conferir · '+empresa, 'Pendência · '+r.motivo, 'Documento · '+(r.documentoId || 'anexar no canal autorizado'),
    'Por favor, confirme a natureza da operação, a última subconta lançável e o centro de custos.'].join('\n');
  async function copiar(valor) {
    try {
      await navigator.clipboard.writeText(valor);
      setMensagem('Texto copiado.');
    } catch { setMensagem('Selecione o texto e copie manualmente.'); }
  }
  return <div className="max-w-[calc(100vw-100px)] whitespace-normal border-l-4 border-brand-400 pl-4 py-2 space-y-3">
    <div className="fin-row">
      <span className={'fin-tag '+(r.validada?'ok':'warn')}>{r.validada?'Classificação validada':'Aguardando validação da Diretoria'}</span>
      <span>{r.motivo}</span>
    </div>
    <div className="fin-grid">
      <div><small className="fin-muted">Plano do Mubisys</small><p>{r.codigo} {r.conta}</p>{r.contaId && <small>ID da conta · {r.contaId}</small>}</div>
      <div><small className="fin-muted">Origem e versão</small><p>{r.origem || 'A confirmar'} · {r.versao || 'Sem versão'}</p></div>
      <div><small className="fin-muted">Vigência</small><p>{r.vigenciaInicio ? dataLonga(r.vigenciaInicio)+' até '+(r.vigenciaFim ? dataLonga(r.vigenciaFim) : 'nova revisão') : 'Confirmar na origem'}</p></div>
      <div><small className="fin-muted">Aprovação</small><p>{r.aprovador || 'Pendente'} {dataLonga(r.aprovacao)}</p></div>
      {r.codigoGerencial && <div><small className="fin-muted">Código da DRE</small><p>{r.codigoGerencial}</p></div>}
      {r.dataFato && <div><small className="fin-muted">Data da operação</small><p>{dataLonga(r.dataFato)}</p></div>}
    </div>
    <p><b>Observação obrigatória</b> · {r.observacao || 'Informar o histórico da operação.'}</p>
    <div className="fin-row">
      {r.documentoId && r.vinculoConfirmado && abrirArquivo && acesso.documentos
        ? <button className="fin-btn" onClick={()=>abrirArquivo(r.documentoId)}><FileText size={15}/> Ver documento</button>
        : <span className="fin-muted">{r.documentoId ? 'Documento restrito ou vínculo a conferir' : 'Documento a identificar'}</span>}
      {r.observacao && (r.referencia || acesso.exportar) && <button className="fin-btn" onClick={()=>copiar(r.observacao)}><Copy size={15}/> Copiar observação</button>}
      <button className="fin-btn disabled:opacity-50" disabled={!r.validada || !acesso.conferencia || !acesso.exportar}
        onClick={()=>copiar([empresa,r.fatoId,r.codigo,r.conta,r.centro,r.documentoId,r.observacao].join(' · '))}><Copy size={15}/> Copiar classificação</button>
      {!r.validada && <button className="fin-btn primary" aria-expanded={solicitacao} onClick={()=>setSolicitacao(!solicitacao)}><MessageSquare size={15}/> Preparar solicitação</button>}
    </div>
    {solicitacao && !r.validada && <div className="fin-note">
      <b>Rascunho para a Diretoria</b>
      <p className="whitespace-pre-wrap my-2">{texto}</p>
      <div className="fin-row">
        {(r.referencia || acesso.exportar) && <button className="fin-btn" onClick={()=>copiar(texto)}>Copiar solicitação</button>}
        <span>Revise os documentos no fluxo de aprovação existente. Nenhuma mensagem enviada.</span>
      </div>
    </div>}
    <p role="status">{mensagem}</p>
  </div>;
}

export default function Classificacao({dados,hoje,busca='',empresa='todas',foco,abrirArquivo,onBusca}) {
  const [filtros,setFiltros] = useState({});
  const [aberto,setAberto] = useState(foco);
  useEffect(()=>{setAberto(foco);},[foco,empresa,busca]);
  const pergunta = perguntaBusca(busca);
  const todas = buscarRegras('',dados.regras,{empresa,hoje});
  const linhas = buscarRegras(busca,dados.regras,{empresa,hoje}).filter(r =>
    selecoes.every(([k]) => !filtros[k] || (k === 'estado' ? (r.validada ? 'Classificação validada':'Aguardando validação') : r[k]) === filtros[k]));
  return <div className="space-y-4">
    <div className="fin-note">
      <div className="flex gap-3 items-start">
        <ShieldCheck size={23} className="shrink-0"/>
        <div><b>{pergunta || 'Confirme o documento antes de lançar'}</b>
          <p>{pergunta ? 'Aguardando validação da Diretoria. Refine a busca e abra a operação comprovada.' : 'Confira a empresa, a operação, a subconta lançável e o centro de custos. Uma sugestão de busca serve apenas para localizar a regra.'}</p>
        </div>
      </div>
    </div>
    <div className="fin-box space-y-4">
      <div className="fin-row justify-between">
        <div><h2>Onde aplicar</h2><p className="fin-muted">Referências do plano de {REVISAO_REFERENCIA} · {linhas.length} resultados</p></div>
        <button className="fin-btn" onClick={()=>{setFiltros({});onBusca?.('');setAberto(null);}}>Limpar filtros</button>
      </div>
      <div className="fin-grid">
        {selecoes.map(([k,nome])=><label key={k} className="min-w-0">
          <span className="fin-muted block mb-1">{nome}</span>
          <select className="w-full" value={filtros[k]||''} onChange={e=>setFiltros({...filtros,[k]:e.target.value})}>
            <option value="">Todos</option>{opcoes(todas,k).map(v=><option key={v}>{v}</option>)}
          </select>
        </label>)}
      </div>
      {onBusca && <div className="fin-row">
        <small className="fin-muted">Buscas rápidas</small>
        {['Cemig','Compra MDF 6 mm','Venda MDF 6 mm','Stone','Instalação','Antecipação'].map(q=>
          <button key={q} className="fin-btn" onClick={()=>{setFiltros({});onBusca(q);}}>{q}<ArrowRight size={13}/></button>)}
      </div>}
      {linhas.length ? <div className="fin-scroll min-w-0 overflow-x-auto"><table className="min-w-[860px]">
        <thead><tr><th>Situação</th><th>Plano do Mubisys</th><th>Centro de custos</th><th>Empresa padrão</th><th>Observação obrigatória</th></tr></thead>
        <tbody>{linhas.map(r=>{
          const visivel = r.id === aberto;
          const Seta = visivel?ChevronDown:ChevronRight;
          return <React.Fragment key={r.id}>
            <tr className={visivel?'bg-brand-50/50 dark:bg-brand-900/20':''}>
              <td className="fin-reason"><button className="flex gap-1 items-start text-left text-brand-700 dark:text-brand-200 font-semibold" aria-expanded={visivel} onClick={()=>setAberto(visivel?null:r.id)}><Seta size={16} className="shrink-0"/>{r.situacao}</button>
                <span className={'fin-tag mt-1 '+(r.validada?'ok':r.referencia?'':'warn')}>{r.validada?'Validada':r.referencia?'Referência':'Em revisão'}</span></td>
              <td className="fin-reason"><b>{r.codigo}</b> {r.conta}</td><td className="fin-reason">{r.centro}</td><td className="fin-reason">{empresaDaRegra(r)}</td><td className="fin-reason">{r.observacao}</td>
            </tr>
            {visivel && <tr><td colSpan={5}><Detalhes key={r.id} r={r} acesso={dados.acesso || {}} abrirArquivo={abrirArquivo}/></td></tr>}
          </React.Fragment>;
        })}</tbody>
      </table></div> : <p role="status">Nenhuma regra correspondente. Remova um filtro ou pesquise o tipo de operação. Consulte a Diretoria antes de lançar.</p>}
    </div>
  </div>;
}
