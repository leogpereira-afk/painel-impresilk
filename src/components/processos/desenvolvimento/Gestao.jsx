import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown, CircleDollarSign, Download, ExternalLink, FolderOpen, LockKeyhole,
  Pencil, Plus, RotateCcw, Search, SlidersHorizontal, Star, UsersRound,
} from 'lucide-react';
import { CRITERIOS, CRITERIOS_SERVICO, PESOS_PADRAO } from '../../../../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { Campo, Formulario, horario, numero } from './Ferramentas.jsx';
import './ferramentas.css';

const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dinheiro = (v) => Number.isFinite(v) ? real.format(v) : '—';
const valorCampo = (v) => Number.isFinite(v) ? v.toFixed(2).replace('.', ',') : '';
const nomesPastas = {
  consultoria: 'Pasta da consultoria',
  materiais: 'Materiais e ferramentas',
  relatorios: 'Relatórios',
  etapa: 'Etapa',
  pessoa: 'Participante',
};
const nota = (v) => Number.isFinite(v) ? numero(v) + '/100' : 'Sem avaliação';
const titulos = {
  servico: 'Avaliação do serviço',
  retorno: 'Retorno da consultoria',
  compartilhados: 'Participantes no portal',
  pesos: 'Pesos de desenvolvimento',
  pastas: 'Pastas do Google Drive',
};

function lerReais(s) {
  const valor = s.trim().replace(/^R\$\s*/i, '');
  if (!valor) return null;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(valor))
    return Number(valor.replaceAll('.', '').replace(',', '.'));
  if (/^\d+(?:[.,]\d{1,2})?$/.test(valor)) return Number(valor.replace(',', '.'));
  return NaN;
}

function Cabecalho({ icone: Icone, titulo, acao, editar, ocupado }) {
  return (
    <div className="csf-topo">
      <h3><Icone size={18} aria-hidden="true" />{titulo}</h3>
      {!!editar && <button type="button" className="cs-btn" onClick={editar} disabled={ocupado}>
        <Pencil size={14} aria-hidden="true" />{acao}
      </button>}
    </div>
  );
}

function Barra({ nome, valor, unidade }) {
  return (
    <div className="csf-barra">
      <span>{nome}</span>
      <div aria-hidden="true"><i style={{ width: (valor ?? 0) + '%' }} /></div>
      <strong>{Number.isFinite(valor) ? numero(valor) + unidade : '—'}</strong>
    </div>
  );
}

function EditorServico(props) {
  const [notas, pontuar] = useState({});
  const preenchidas = Object.values(notas).filter((v) => v !== '');
  function montar(campos) {
    if (!preenchidas.length) return 'Preencha ao menos uma nota de 0 a 100.';
    if (!campos.get('comentario').trim()) return 'Descreva o resultado observado na avaliação.';
    return {
      consultorId: campos.get('consultorId'),
      notas: Object.fromEntries(Object.keys(CRITERIOS_SERVICO).map((k) => [k, notas[k] ? Number(notas[k]) : null])),
      comentario: campos.get('comentario'), evidencia: campos.get('evidencia'),
    };
  }
  return (
    <Formulario {...props} operacao="servico" montar={montar} titulo="Nova avaliação do serviço" botao="Salvar avaliação do serviço">
      <Campo nome="Avaliar">
        <select name="consultorId">
          <option value="">Serviço completo</option>
          {props.item.consultores?.map((c) => <option value={c.id} key={c.id}>{[c.nome, c.funcao].filter(Boolean).join(' · ')}</option>)}
        </select>
      </Campo>
      <p className="cs-muted">Use uma nota de 0 a 100 por critério observado. Deixe em branco o que ainda não foi avaliado. A nota de um consultor fica separada da nota geral do serviço.</p>
      <div className="csf-notas">
        {Object.entries(CRITERIOS_SERVICO).map(([k, nome]) => (
          <label key={k}>
            <span>{nome}</span>
            <input type="number" min="0" max="100" step="0.01" inputMode="decimal" placeholder="—"
              value={notas[k] ?? ''} onChange={(e) => pontuar({ ...notas, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="csf-total" role="status">{preenchidas.length} de {Object.keys(CRITERIOS_SERVICO).length} critérios avaliados</div>
      <Campo nome="Comentário da gestão">
        <textarea name="comentario" required maxLength={2000} rows={3} placeholder="Quais entregas justificam a avaliação?" />
      </Campo>
      <Campo nome="Evidência (opcional)">
        <textarea name="evidencia" maxLength={2000} rows={2} placeholder="Registre o documento, o indicador ou o resultado observado." />
      </Campo>
    </Formulario>
  );
}

function Servico({ item, servico, editar, ocupado, relatorio }) {
  const nomes = new Map(item.consultores?.map((c) => [c.id, c.nome]));
  const individuais = Object.values(servico.porConsultor || {});
  const geral = [...servico.historico].reverse().find((a) => !a.consultorId);
  return (
    <>
      <Cabecalho icone={Star} titulo={titulos.servico} editar={editar} ocupado={ocupado} acao="Avaliar serviço" />
      <div className="csf-metrica">
        <strong>{nota(servico.nota)}</strong>
        <span className="cs-muted">{geral ? 'Última nota geral · ' + numero(servico.cobertura) + '% dos critérios' : 'Ainda sem nota geral do serviço'}</span>
      </div>
      {geral && <p className="csf-texto">{geral.comentario}</p>}
      {!geral && <p className="cs-muted">Avalie o serviço completo ou cada consultor. Os resultados ficam separados da pontuação dos participantes.</p>}
      {!!individuais.length && (
        <dl className="csf-valores" aria-label="Última avaliação por consultor">
          {individuais.map((a) => (
            <div key={a.consultorId}><dt>{nomes.get(a.consultorId) || 'Consultor anterior'}</dt><dd>{nota(a.nota)}</dd></div>
          ))}
        </dl>
      )}
      {!!servico.historico.length && (
        <details className="csf-historico">
          <summary><ChevronDown size={16} aria-hidden="true" />Histórico e critérios ({servico.historico.length})</summary>
          {[...servico.historico].reverse().map((a) => (
            <article key={a.id}>
              <strong>{a.consultorId ? nomes.get(a.consultorId) || 'Consultor anterior' : 'Serviço completo'} · {nota(a.nota)}</strong>
              <span className="cs-muted">{horario(a.em)} · {a.autor} · Cobertura de {numero(a.cobertura)}%</span>
              {Object.entries(CRITERIOS_SERVICO).map(([k, nome]) => (
                <Barra key={k} nome={nome} valor={a.notas[k]} unidade="" />
              ))}
              <p className="csf-texto">{a.comentario}</p>
              {a.evidencia && <p className="csf-texto">Evidência · {a.evidencia}</p>}
            </article>
          ))}
        </details>
      )}
      {relatorio && <button type="button" className="csf-link" disabled={ocupado} onClick={() => relatorio('servico')}>
        <Download size={16} aria-hidden="true" />Baixar PDF do serviço
      </button>}
    </>
  );
}

function EditorRetorno({ retorno, ...props }) {
  const [beneficio, preencher] = useState(valorCampo(retorno.beneficio));
  function montar(campos) {
    const gasto = lerReais(campos.get('investimento'));
    const valor = lerReais(beneficio);
    if ([gasto, valor].some((v) => v !== null && (!Number.isFinite(v) || v > 999999999.99))) {
      return 'Confira os valores em reais. Use até duas casas decimais.';
    }
    const evidencia = campos.get('evidencia').trim();
    if (valor !== null && !evidencia) return 'Indique a evidência do benefício financeiro.';
    return { investimento: gasto, beneficio: valor, evidencia };
  }
  return (
    <Formulario {...props} operacao="financeiro" montar={montar} titulo="Resultados financeiros" botao="Salvar valores">
      <p className="cs-muted">Informe o total investido e somente o benefício financeiro comprovado no mesmo período. Deixe em branco o que ainda não foi medido.</p>
      <div className="csf-dupla">
        <Campo nome="Investimento (R$)">
          <input type="text" name="investimento" inputMode="decimal" maxLength={20} placeholder="0,00" defaultValue={valorCampo(retorno.investimento)} />
        </Campo>
        <Campo nome="Benefício comprovado (R$)">
          <input type="text" name="beneficio" inputMode="decimal" maxLength={20} placeholder="0,00" value={beneficio} onChange={(e) => preencher(e.target.value)} />
        </Campo>
      </div>
      <Campo nome="Evidência do benefício">
        <textarea name="evidencia" maxLength={2000} rows={3} defaultValue={retorno.evidencia || ''}
          required={beneficio.trim() !== ''} placeholder="Indique o período, a fonte e o cálculo do benefício." />
      </Campo>
    </Formulario>
  );
}

function Retorno({ indicadores, editar, ocupado }) {
  const { retorno, resumo } = indicadores;
  return (
    <>
      <Cabecalho icone={CircleDollarSign} titulo={titulos.retorno} editar={editar} ocupado={ocupado} acao="Editar valores" />
      <div className="csf-metrica">
        <strong>{retorno.roi == null ? 'Sem cálculo' : numero(retorno.roi) + '%'}</strong>
        <span className="cs-muted">Retorno financeiro (ROI)</span>
      </div>
      <dl className="csf-valores">
        {[
          ['Investimento', dinheiro(retorno.investimento)],
          ['Benefício comprovado', dinheiro(retorno.beneficio)],
          ['Investimento por pessoa', dinheiro(retorno.porPessoa)],
          ['Ações implantadas', resumo.acoes ? resumo.implantadas + ' de ' + resumo.acoes : 'Sem ações'],
        ].map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{valor}</dd></div>)}
      </dl>
      <details className="csf-historico">
        <summary><ChevronDown size={16} aria-hidden="true" />Cálculo e evidências</summary>
        <p>ROI = (benefício comprovado − investimento) ÷ investimento × 100. Exige investimento maior que zero e benefício informado com evidência.</p>
        <p>O valor por pessoa considera as {resumo.total} pessoas vinculadas à consultoria.</p>
        {retorno.evidencia && <p className="csf-texto">Evidência · {retorno.evidencia}</p>}
      </details>
    </>
  );
}

function EditorPesos({ pesos, compartilhados, ...props }) {
  const [valores, ajustar] = useState(pesos);
  const soma = Object.values(valores).reduce((s, n) => s + Math.round(Number(n) * 100), 0) / 100;
  function montar() {
    if (soma !== 100) return 'A soma dos pesos deve ser 100%.';
    return {
      pesos: Object.fromEntries(Object.keys(CRITERIOS).map((k) => [k, Number(valores[k])])),
      compartilhados,
    };
  }
  return (
    <Formulario {...props} operacao="configurar" montar={montar} titulo="Editar pesos de desenvolvimento" botao="Salvar pesos">
      <p className="cs-muted">A alteração vale para as próximas avaliações. As notas anteriores mantêm os pesos da data em que foram registradas.</p>
      <div className="csf-notas">
        {Object.entries(CRITERIOS).map(([k, nome]) => (
          <label key={k}>
            <span>{nome} (%)</span>
            <input type="number" min="0" max="100" step="0.01" required inputMode="decimal" value={valores[k]}
              onChange={(e) => ajustar({ ...valores, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="csf-topo">
        <strong role="status" className={'csf-total' + (soma !== 100 ? ' csf-aviso' : '')}>Total de {numero(soma)}% · meta de 100%</strong>
        <button type="button" className="csf-link" onClick={() => ajustar(PESOS_PADRAO)}>
          <RotateCcw size={15} aria-hidden="true" />Restaurar pesos sugeridos
        </button>
      </div>
    </Formulario>
  );
}

function Pesos({ pesos, editar, ocupado }) {
  return (
    <>
      <Cabecalho icone={SlidersHorizontal} titulo={titulos.pesos} editar={editar} ocupado={ocupado} acao="Editar pesos" />
      {Object.entries(CRITERIOS).map(([k, nome]) => <Barra key={k} nome={nome} valor={pesos[k]} unidade="%" />)}
      <p className="cs-muted">A pontuação combina as notas preenchidas. A cobertura mostra quanto dos pesos já foi avaliado.</p>
    </>
  );
}

const nomePessoa = (p) => [p.nome, p.area, p.cargo].filter(Boolean).join(' · ');
const normalizar = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function EditorCompartilhados({ pesos, compartilhados, pessoas, ...props }) {
  const [escolha, selecionar] = useState(compartilhados);
  const [busca, buscar] = useState('');
  const lista = pessoas.filter((p) => normalizar(nomePessoa(p)).includes(normalizar(busca)));
  return (
    <Formulario {...props} operacao="configurar" titulo="Selecionar participantes do portal" botao="Salvar seleção"
      montar={() => ({ pesos, compartilhados: escolha })}>
      <p>Consultores cadastrados com convite direto da Impresilk para administrar ou colaborar verão nome, área e cargo de quem você selecionar. Cada consultor verá somente suas ferramentas e avaliações.</p>
      <p className="cs-muted">Convites delegados ou de leitura não dão acesso ao desenvolvimento. Fotos, pastas, comentários da gestão e valores permanecem internos. Para retirar o acesso, desmarque a pessoa e salve.</p>
      <div className="csf-topo">
        <strong role="status">{escolha.length} de {pessoas.length} selecionadas</strong>
        <label className="csf-busca">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Pesquisar participante para o portal" value={busca} placeholder="Buscar pessoa, cargo ou área" onChange={(e) => buscar(e.target.value)} />
        </label>
      </div>
      <div className="csf-selecao">
        {lista.map((p) => (
          <label key={p.rhId} className="csf-opcao">
            <input type="checkbox" checked={escolha.includes(p.rhId)}
              onChange={(e) => selecionar(e.target.checked ? [...escolha, p.rhId] : escolha.filter((id) => id !== p.rhId))} />
            <span>{p.nome}<small className="cs-muted">{[p.area, p.cargo].filter(Boolean).join(' · ')}</small></span>
          </label>
        ))}
        {!lista.length && <p className="cs-muted">Nenhuma pessoa encontrada.</p>}
      </div>
    </Formulario>
  );
}

function Compartilhados({ pessoas, compartilhados, editar, ocupado, ir }) {
  const liberados = pessoas.filter((p) => compartilhados.includes(p.rhId));
  return (
    <>
      <Cabecalho icone={UsersRound} titulo={titulos.compartilhados} editar={editar} ocupado={ocupado} acao="Selecionar pessoas" />
      <div className="csf-metrica">
        <strong>{liberados.length} de {pessoas.length}</strong>
        <span className="cs-muted">Pessoas liberadas para consultores</span>
      </div>
      <p className="cs-muted">Somente consultores cadastrados com convite direto e ativo da gestão, como administrador ou colaborador, podem acompanhar as pessoas selecionadas.</p>
      {!!liberados.length && (
        <details className="csf-historico">
          <summary><ChevronDown size={16} aria-hidden="true" />Pessoas selecionadas</summary>
          {liberados.map((p) => <p key={p.rhId}>{nomePessoa(p)}</p>)}
        </details>
      )}
      <button type="button" className="csf-link" disabled={ocupado} onClick={() => ir('acesso')}>
        <LockKeyhole size={15} aria-hidden="true" />Gerenciar acesso do consultor
      </button>
    </>
  );
}

function linkPasta(url) {
  try {
    const u = new URL(url);
    return u.origin === 'https://drive.google.com' && !u.username && !u.password &&
      /^\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

function EditorPasta({ inicial, pastas, pessoas, ...props }) {
  const [tipo, mudarTipo] = useState(inicial?.tipo || 'consultoria');
  const [refId, vincular] = useState(inicial?.refId || '');
  const [remover, marcar] = useState(false);
  const pessoasAlvo = tipo === 'pessoa';
  const precisaAlvo = pessoasAlvo || tipo === 'etapa';
  const anterior = pastas.find((p) => p.tipo === tipo && p.refId === refId);
  function montar(campos) {
    const url = remover ? '' : campos.get('url')?.trim();
    if (!remover && !linkPasta(url)) return 'Cole o link HTTPS de uma pasta do Google Drive.';
    return { tipo, refId, url };
  }
  return (
    <Formulario {...props} operacao="pasta" titulo="Atalho para o Google Drive" botao={remover ? 'Remover atalho' : 'Salvar atalho'} montar={montar}>
      <div className="csf-dupla">
        <Campo nome="Destino da pasta">
          <select value={tipo} onChange={(e) => { mudarTipo(e.target.value); vincular(''); marcar(false); }}>
            {Object.entries(nomesPastas).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </Campo>
        {precisaAlvo && (
          <Campo nome={pessoasAlvo ? 'Participante' : 'Etapa'}>
            <select value={refId} required onChange={(e) => { vincular(e.target.value); marcar(false); }}>
              <option value="" disabled>Selecione</option>
              {pessoasAlvo
                ? pessoas.map((p) => <option key={p.rhId} value={p.rhId}>{nomePessoa(p)}</option>)
                : props.item.etapas.map((e) => <option key={e.id} value={e.id}>{e.titulo}</option>)}
            </select>
          </Campo>
        )}
      </div>
      {(!precisaAlvo || refId) && (
        <Campo nome="Link da pasta">
          <input key={tipo + '-' + refId} type="url" name="url" required={!remover} disabled={remover} defaultValue={anterior?.url || ''}
            placeholder="https://drive.google.com/drive/folders/…" maxLength={2000} />
        </Campo>
      )}
      {anterior && (
        <label className="csf-opcao">
          <input type="checkbox" checked={remover} onChange={(e) => marcar(e.target.checked)} />Remover apenas o atalho deste destino
        </label>
      )}
      <p className="cs-muted">Cada destino tem um único atalho. Os arquivos e as permissões no Google Drive permanecem iguais.</p>
    </Formulario>
  );
}

function Pastas({ item, pastas, pessoas, editar, ocupado }) {
  function nomePasta(p) {
    if (p.tipo === 'etapa') return item.etapas.find((e) => e.id === p.refId)?.titulo || 'Etapa anterior';
    if (p.tipo === 'pessoa') return pessoas.find((v) => v.rhId === p.refId)?.nome || 'Participante anterior';
    return nomesPastas[p.tipo];
  }
  return (
    <>
      <div className="csf-topo">
        <h3><FolderOpen size={18} aria-hidden="true" />{titulos.pastas}</h3>
        {editar && <button type="button" className="cs-btn" disabled={ocupado} onClick={() => editar()}>
          <Plus size={16} aria-hidden="true" />Adicionar atalho
        </button>}
      </div>
      <p className="cs-muted">Atalhos de uso interno para a consultoria, os materiais, os relatórios, as etapas e as pessoas. O acesso aos arquivos depende das permissões no Drive.</p>
      <div className="csf-pastas">
        {pastas.map((p) => (
          <div key={p.tipo + '-' + p.refId}>
            {linkPasta(p.url)
              ? <a href={p.url} className="csf-link" target="_blank" rel="noopener noreferrer">
                <ExternalLink size={16} aria-hidden="true" />{nomePasta(p)}
              </a>
              : <span>Link indisponível</span>}
            {editar && <button type="button" className="csf-icone" aria-label={'Editar pasta de ' + nomePasta(p)}
              disabled={ocupado} onClick={() => editar(p)}><Pencil size={15} aria-hidden="true" /></button>}
          </div>
        ))}
      </div>
    </>
  );
}

export default function Gestao({ item, indicadores, permissoes, executar, ocupado, ir, selecionado, relatorio, ativo = true }) {
  const [editor, definir] = useState(null);
  const destino = useRef(null);
  const origem = useRef(null);
  useEffect(() => {
    if (ativo && selecionado) destino.current?.focus();
  }, [ativo, selecionado]);
  if (!permissoes?.gerir) return null;
  const { pesos = PESOS_PADRAO, compartilhados = [], pastas = [] } = item.desenvolvimento || {};
  const { servico, retorno, pessoas } = indicadores;
  const secoes = [
    ['servico', Servico, EditorServico, { servico, relatorio }],
    ['retorno', Retorno, EditorRetorno, { retorno, indicadores }],
    ['pesos', Pesos, EditorPesos, { pesos, compartilhados }],
    ['compartilhados', Compartilhados, EditorCompartilhados, { pesos, compartilhados, pessoas, ir }],
    ['pastas', Pastas, EditorPasta, { pessoas, pastas }],
  ];
  function editar(id, inicial) {
    origem.current = document.activeElement?.closest('article');
    definir({ id, inicial });
  }
  function fechar() {
    definir(null);
    requestAnimationFrame(() => origem.current?.focus());
  }
  return (
    <section className="csf-area csf-gestao" aria-label="Gestão da consultoria">
      <div className="csf-topo">
        <h2>Gestão da consultoria</h2>
        <span className="csf-selo csf-info"><LockKeyhole size={13} aria-hidden="true" />Uso interno da gestão</span>
      </div>
      <div className="csf-paineis">
        {secoes.map(([id, Conteudo, Editor, dados]) => (
          <article key={id} tabIndex={-1} ref={id === selecionado ? destino : null} aria-label={titulos[id]}
            className={'cs-card csf-blocos' + (id === 'pastas' || editor?.id === id ? ' csf-largo' : '')}>
            {editor?.id === id
              ? <Editor {...dados} item={item} inicial={editor.inicial} executar={executar} ocupado={ocupado} fechar={fechar} />
              : <Conteudo {...dados} item={item} ocupado={ocupado || !!editor}
                editar={item.situacao === 'cancelada' ? null : (inicial) => editar(id, id === 'pastas' ? inicial : null)} />}
          </article>
        ))}
      </div>
    </section>
  );
}
