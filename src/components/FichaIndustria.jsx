import { useState } from 'react';
import { ArrowUpRight, Boxes, ChartNoAxesCombined, ClipboardCheck, Pencil, Plus, Users } from 'lucide-react';
import { urlPortalSegura } from '../lib/licitacoes-cadastros.mjs';
import { ESTADOS_PRODUTO, SITUACOES, dataBR, lista, matrizExpansao } from '../lib/licitacoes-industrias.mjs';

const areas = [
  ['cadastro', 'Cadastro e homologação', ClipboardCheck], ['setores', 'Setores e pessoas-chave', Users],
  ['produtos', 'Produtos e serviços', Boxes], ['expansao', 'Expansão comercial', ChartNoAxesCombined],
];
const ausente = 'Não informado';

function Cadastro({ u, abrir, empresa, aoEmpresa, documentos, acessoDocs, titulares, painelUnidade: PainelUnidade }) {
  const portal = urlPortalSegura(u.portal);
  const vinculo = empresa?.cadastrosVinculados.find(c => c.id === u.cadastroId);
  const divergentes = vinculo && ['protocolo','validade','exigencias'].filter(k => u[k] && vinculo[k] && u[k] !== vinculo[k]);
  return <>
    <div className="li-acoes">
      <button onClick={() => abrir('unidade', u)}><Pencil/>Editar unidade</button>
      {empresa && <button onClick={() => aoEmpresa(empresa.id)}>Abrir em Empresas<ArrowUpRight/></button>}
      {portal && <a href={portal} target="_blank" rel="noopener noreferrer">Portal de compras<ArrowUpRight/></a>}
    </div>
    {PainelUnidade && <PainelUnidade u={u}/>}
    <dl className="li-fatos">
      {[
        ['CNPJ da unidade', u.cnpj], ['Código de fornecedor', u.codigo], ['Protocolo', u.protocolo], ['Contato de cadastro', u.contatoCadastro],
        ['Compradora vinculada', empresa?.entidade.nome || (u.empresaId ? 'Vínculo indisponível' : 'Sem vínculo')],
        ['Cadastro compartilhado', vinculo?.nome || (u.cadastroId ? 'Acesso indisponível' : 'Sem vínculo')],
        ['Nossa empresa', u.titularId ? titulares.find(t => t.id === u.titularId)?.nome || 'Vínculo indisponível' : ausente],
        ['ID Mubisys', u.clienteId], ['Homologação', dataBR(u.dataHomologacao)],
        ['Responsável técnico', u.tecnico], ['Restrições', u.restricoes], ['Requisitos individuais', u.requisitos?.join(', ')],
      ].map(([campo,v]) => <div key={campo}><dt>{campo}</dt><dd>{v || ausente}</dd></div>)}
    </dl>
    {!!divergentes?.length && <p className="li-aviso">Divergência com o cadastro compartilhado em {divergentes.join(', ')}. Dados locais preservados.</p>}
    <p><b>Exigências</b> · {u.exigencias || 'A conferir'}</p>
    <p><b>Comprovantes</b> · {!acessoDocs ? 'Acesso restrito' : lista(u.documentoIds).map(id => documentos.find(d => d.id === id)?.nome || 'Vínculo indisponível').join(', ') || 'Sem vínculo'}</p>
    <details><summary>Histórico da unidade · {lista(u.historico).length}</summary>
      {[...lista(u.historico)].reverse().map((e,i) => <p key={i}>{dataBR(e.em)} · {e.acao}{e.status && ' · ' + SITUACOES[e.status]}{e.validade && ' · Validade ' + dataBR(e.validade)}</p>)}
      {!u.historico?.length && <p>Sem alterações registradas.</p>}
    </details>
  </>;
}

function Pessoas({ linha, abrir }) {
  const { unidade: u } = linha;
  const grupos = [...linha.setores];
  if (lista(u.contatos).some(c => !c.area)) grupos.push('');
  return <>
    <div className="li-acoes"><button onClick={() => abrir('setor')}><Plus/>Novo setor</button>
      <button onClick={() => abrir('contato', { responsavel: u.responsavel })}><Plus/>Novo contato</button></div>
    {!grupos.length && <p>Inclua o primeiro setor ou contato desta unidade.</p>}
    {grupos.map(area => {
      const pessoas = lista(u.contatos).filter(c => (c.area || '') === area);
      return <section className="li-grupo" key={area}>
        <div className="li-acoes"><strong>{area || 'Setor a definir'}</strong>
          {!pessoas.length && <small className="li-aviso">Sem contato</small>}
          <button onClick={() => abrir('contato', { area, responsavel: u.responsavel })}><Plus/>Contato</button></div>
        {pessoas.map(c => <div className="li-registro" key={c.id}>
          <span><b>{c.nome}</b><small>{[c.cargo,c.papel].filter(Boolean).join(' · ') || 'Papel a conferir'}</small>
            {c.resumo && <small>{c.resumo}</small>}</span>
          <span>{c.email || 'Sem e-mail'}<small>{[c.telefone, c.whatsapp && 'WhatsApp ' + c.whatsapp, c.canal && 'Prefere ' + c.canal].filter(Boolean).join(' · ') || 'Canal a confirmar'}</small></span>
          <span>{c.responsavel || 'Sem responsável'}<small>Conversa · {dataBR(c.ultimaConversa)}</small>
            {c.retorno && <small className={linha.atrasados.includes(c) ? 'li-erro' : ''}>Retorno · {dataBR(c.retorno)}</small>}</span>
          <button aria-label={'Editar contato ' + c.nome} onClick={() => abrir('contato', c)}><Pencil/></button>
        </div>)}
      </section>;
    })}
  </>;
}

function Produtos({ u, abrir }) {
  return <>
    <div className="li-acoes"><button onClick={() => abrir('produto', { estado: 'oportunidade' })}><Plus/>Novo produto ou serviço</button></div>
    {[true,false].map(venda => {
      const produtos = lista(u.produtos).filter(p => (p.estado === 'fornecido') === venda);
      return <section className="li-grupo" key={String(venda)}>
        <strong>{venda ? 'Já fornecemos' : 'Podemos oferecer'} · {produtos.length}</strong>
        {!produtos.length && <p>{venda ? 'Nenhuma venda registrada.' : 'Sem ofertas cadastradas.'}</p>}
        {produtos.map(p => <div className="li-registro" key={p.id}>
          <span><b>{p.nome}</b><small>{p.categoria || 'Categoria a definir'} · {p.origem || u.origem || 'Manual'}</small></span>
          <span>{p.setor || 'Setor a definir'}<small>{ESTADOS_PRODUTO[p.estado]}</small></span>
          {venda ? <span>Última venda · {dataBR(p.ultimaVenda)}<small>Qtd. {p.quantidade || '—'} · {p.os ? 'O.S. ' + p.os : 'Sem O.S. vinculada'}</small></span>
            : <button onClick={() => abrir('oportunidade',{ nome: p.nome, setor: p.setor, produtoId: p.id, responsavel: u.responsavel })}><Plus/>Oportunidade</button>}
          <button aria-label={'Editar produto ' + p.nome} onClick={() => abrir('produto', p)}><Pencil/></button>
        </div>)}
      </section>;
    })}
  </>;
}

function Expansao({ linha, abrir }) {
  const u = linha.unidade;
  const { colunas, linhas } = matrizExpansao(u);
  return <>
    <div className="li-acoes">
      <button className="li-principal" onClick={() => abrir('oportunidade', { responsavel: u.responsavel })}><Plus/>Abrir oportunidade</button>
      {!!linha.semContato.length && <span className="li-aviso">Sem contato · {linha.semContato.join(', ')}</span>}
      {!!linha.atrasados.length && <span className="li-erro">Retornos atrasados · {linha.atrasados.map(c => c.nome).join(', ')}</span>}
      {linha.renovar && <span className="li-erro">Renovar cadastro</span>}
    </div>
    {colunas.length && linhas.length ? <div className="li-matriz" tabIndex={0} role="region" aria-label="Setores por produto">
      <table><thead><tr><th scope="col">Setor</th>{colunas.map(c => <th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>{linhas.map(l => <tr key={l.setor}><th scope="row">{l.setor}</th>
          {l.celulas.map(c => <td key={c.nome}><button data-cor={c.estado} title="Abrir oportunidade comercial"
            aria-label={c.setor + ' · ' + c.nome + ' · ' + ESTADOS_PRODUTO[c.estado] + ' · Abrir oportunidade'}
            onClick={() => abrir('oportunidade', { nome: c.nome, setor: c.setor, responsavel: u.responsavel })}>
            {ESTADOS_PRODUTO[c.estado]}</button></td>)}</tr>)}</tbody>
      </table>
    </div> : <p>Inclua setores e produtos para montar a matriz de expansão.</p>}
    {!!u.oportunidades?.length && <section className="li-grupo"><b>Oportunidades locais</b>
      {u.oportunidades.map(o => <div className="li-acoes" key={o.id}>
        <span className={linha.atrasados.includes(o) ? 'li-erro' : ''}>{o.nome} · {o.setor} · {o.responsavel} · {o.proximaAcao}
          {o.prazoAcao && ' · ' + dataBR(o.prazoAcao)}{o.retornoConcluido && ' · Retorno concluído'}</span>
        <button onClick={() => abrir('oportunidade', o)}><Pencil/>Atualizar retorno</button>
      </div>)}</section>}
  </>;
}

export default function FichaIndustria({ linha, abrir, ...props }) {
  const [area, selecionar] = useState('cadastro');
  const u = linha.unidade;
  return <div className="li-ficha">
    <div className="li-acoes li-abas">
      {areas.map(([k,rotulo,Icone]) => <button key={k} aria-pressed={area === k} onClick={() => selecionar(k)}><Icone/>{rotulo}</button>)}
    </div>
    {area === 'cadastro' && <Cadastro {...props} u={u} abrir={abrir}/>}
    {area === 'setores' && <Pessoas linha={linha} abrir={abrir}/>}
    {area === 'produtos' && <Produtos u={u} abrir={abrir}/>}
    {area === 'expansao' && <Expansao linha={linha} abrir={abrir}/>}
    <small>Origem · {u.origem || 'Manual'} · Atualização {dataBR(u.atualizadoEm || u.editadoEm)}{u.editadoEm && u.atualizadoEm && ' · Edição local ' + dataBR(u.editadoEm)}</small>
  </div>;
}
