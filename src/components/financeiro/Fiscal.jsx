import React, { Fragment, useState } from 'react';
import { Calculator, CheckCheck, ChevronDown, FileText, Landmark, ReceiptText } from 'lucide-react';
import { apurarEmpresa, etapasNotas, filaFiscal, simularVenda } from '../../lib/financeiro/fiscal.js';
import { documentosFinanceiros } from '../../lib/financeiro/documentos.js';
import { data, em as nome, brl as dinheiro } from '../../lib/financeiro/operacao.js';
import { pct, rotuloMes } from '../../lib/format.js';

const percentual = n => Number.isFinite(n) ? pct(n,2) : 'Sem base';
const operacao = {produto:'Mercadoria', servico:'Serviço', mista:'Operação mista'};
const tons = ['ok','warn','bad','ok',''];
const fonte = {
  'NF-e · SEF MG':'https://www.fazenda.mg.gov.br/empresas/documentos_fiscais/nfe/nfe.html',
  Classif:'https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/classificacao-fiscal-de-mercadorias/classif',
  TIPI:'https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/legislacao/tipi-tabela-de-incidencia-do-imposto-sobre-produtos-industrializados',
  'LC 116':'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp116.htm',
  'NFS-e':'https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica',
  'LC 123':'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm',
  'Manual do PGDAS-D':'https://www8.receita.fazenda.gov.br/SimplesNacional/Arquivos/manual/Manual_PGDAS-D_2018_v4.pdf',
};
function Fontes({links}) {
  return <div className="fin-row fin-muted">{links.map(k =>
    <a key={k} href={fonte[k]} className="underline underline-offset-2" target="_blank" rel="noopener noreferrer">{k}</a>)}</div>;
}

function Checklist({n, documentos, abrirArquivo, permitido}) {
  const arquivos = documentos.filter(d => d.empresa === n.empresa && n.documentoIds?.includes(d.id));
  return <div className="fin-cols !whitespace-normal py-2 text-left">
    <div className="space-y-2">
      <strong>{n.situacao === etapasNotas[3] || n.situacao === etapasNotas[4] ? 'Conferir histórico da nota' : 'Verificar antes de emitir'}</strong>
      <p>{n.motivo}</p>
      <p className="fin-muted">O.S. {n.os || 'a conferir'} · Pedido {n.pedido || 'a conferir'} · Contrato {n.contrato || 'a conferir'}</p>
      <p className="fin-muted">Entrega ou medição {data(n.entrega || n.medicao)} · {n.responsavel || 'Definir responsável'}</p>
      {n.numero && <p>{n.numero}</p>}
      {(n.itens || []).map((i,ix) => <div className="fin-row" key={ix}>
        <strong>{i.nome}</strong>
        {i.unidade && <span>{i.quantidade} {i.unidade} · {dinheiro(i.valor)}</span>}
        {n.operacao === 'produto' && <span className="fin-tag">NCM {i.ncm || 'a validar'} · {i.xml || 'Falta XML'}</span>}
      </div>)}
      <strong className="block">Ver documentos</strong>
      {!permitido ? <p>Acesso restrito</p> : arquivos.length ? arquivos.map(d =>
        d.arquivoId ? <button key={d.id} className="fin-btn" onClick={() => abrirArquivo(d.arquivoId)}>
          <FileText size={14}/>{d.nome}
        </button> : <p key={d.id}>{d.nome} · {d.acao}</p>) : <p>Conferir o vínculo na origem.</p>}
    </div>
    <Conferencia operacao={n.operacao}/>
  </div>;
}

function Conferencia({operacao}) {
  return <div className="fin-note space-y-2">
      <strong>Conferência fiscal</strong>
      {!['produto','servico'].includes(operacao) &&
        <p>Solicitar parecer sobre o contrato, destino do impresso, materiais e industrialização. Não fracionar a operação para reduzir o imposto.</p>}
      {operacao !== 'servico' && <>
        <p><b>NF-e</b> · Confirmar emitente, destinatário, descrição, unidade, quantidade, valor, CFOP e CST ou CSOSN aplicável.</p>
        <p><b>NCM</b> · Conferir os oito dígitos e a vigência por item. Confrontar composição, uso e processamento com cadastro, XML, Classif e TIPI. Se o produto foi transformado, exigir validação contábil do produto final.</p>
        <Fontes links={['NF-e · SEF MG','Classif','TIPI']}/>
      </>}
      {operacao !== 'produto' && <>
        <p><b>NFS-e</b> · Confirmar prestação, contrato, item da lista, código municipal, município de incidência, ISS, retenções e emissor competente.</p>
        <Fontes links={['LC 116','NFS-e']}/>
      </>}
      <p className="fin-muted">A emissão ocorre no sistema de origem. Havendo dúvida, interrompa a conferência e consulte a contabilidade.</p>
  </div>;
}

function Fila({dados, empresa, periodo, busca, hoje, foco, abrirArquivo}) {
  const [etapa, setEtapa] = useState(foco === 'emitir' ? 'A emitir' : 'Todas');
  const [aberta, setAberta] = useState(foco);
  const lista = filaFiscal(dados, empresa, periodo, busca);
  const fora = busca && aberta === foco && foco && foco !== 'emitir' && !lista.some(n => n.id === foco)
    ? filaFiscal(dados,empresa,{},busca).find(n => n.id === foco) : null;
  const filtradas = lista.filter(n => etapa === 'Todas' || (etapa === 'A emitir' ? n.emitir : n.situacao === etapa));
  if (fora && etapa === 'Todas') filtradas.unshift(fora);
  const {documentos} = documentosFinanceiros(dados, hoje, empresa);
  return <section className="fin-box">
    <div className="fin-row justify-between mb-4">
      <div><h3>Fila de notas</h3><p className="fin-muted">Prazo no período selecionado · Os saldos refletem o valor contratado menos o documentado.</p></div>
      <select value={etapa} aria-label="Situação da nota" onChange={e => { setEtapa(e.target.value); setAberta(null); }}>
        {['Todas','A emitir',...etapasNotas].map(k => <option key={k}>{k}</option>)}
      </select>
    </div>
    {fora && <p className="fin-note">A O.S. {fora.os} foi encontrada fora do período selecionado. A consulta mantém os indicadores do período.</p>}
    {!filtradas.length ? <p className="fin-note">{dados.notas?.length || dados.notasCompletas
      ? 'Nenhuma operação neste recorte.' : 'A fila individual precisa dos vínculos entre os pedidos, contratos, entregas e notas. A carga mensal permite consultar os valores por empresa.'}</p> :
      <div className="fin-scroll"><table aria-label="Operações e notas">
        <thead><tr><th>Cliente e operação</th><th>Prazo</th><th className="fin-money">Contrato</th><th className="fin-money">Emitido</th>
          <th className="fin-money">Saldo</th><th>Situação</th><th>Ficha</th></tr></thead>
        <tbody>{filtradas.map(n => {
          const id = n.empresa + ':' + n.id;
          const abertaAgora = aberta === n.id || aberta === id;
          return <Fragment key={id}>
            <tr>
              <td><strong>{n.cliente || 'Cliente a confirmar'}</strong><p className="fin-muted">{nome(n.empresa)} · O.S. {n.os || 'a confirmar'} · {operacao[n.operacao] || 'A validar'}</p></td>
              <td>{data(n.prazo)}<p className="fin-muted">{n.responsavel || 'A definir'}</p></td>
              <td className="fin-money">{dinheiro(n.valor)}</td><td className="fin-money">{dinheiro(n.documentado)}</td>
              <td className="fin-money"><strong>{n.situacao === etapasNotas[4] ? 'Encerrada' : dinheiro(n.saldo)}</strong></td>
              <td><span className={'fin-tag ' + tons[etapasNotas.indexOf(n.situacao)]}>{n.situacao}</span></td>
              <td><button className="fin-btn" aria-expanded={abertaAgora} aria-label={'Conferir O.S. ' + n.os}
                onClick={() => setAberta(abertaAgora ? null : id)}>{abertaAgora ? 'Fechar' : 'Conferir'}<ChevronDown size={14}/></button></td>
            </tr>
            {abertaAgora && <tr><td colSpan={7}><Checklist {...{n, documentos, abrirArquivo, permitido:dados.acesso.documentos}}/></td></tr>}
          </Fragment>;
        })}</tbody>
      </table></div>}
    <details className="mt-4">
      <summary className="cursor-pointer font-semibold">Guia de emissão · NF-e, NFS-e e NCM</summary>
      <Conferencia/>
    </details>
  </section>;
}

function Dado({titulo, children}) {
  return <div><p className="fin-muted">{titulo}</p><strong>{children}</strong></div>;
}

function Apuracao({base}) {
  const {empresa:e, atual, mes, receita, historico, rbt, tax, oficial, diferenca} = base;
  return <section className="fin-box space-y-4">
    <div className="fin-row justify-between">
      <div><h3>{nome(e.empresa)} · {e.cnpj || 'CNPJ a confirmar'}</h3>
        <p className="fin-muted">{e.fonte || 'Falta comprovação do regime'} · Validade {data(e.validade)} · Notas até {data(atual?.ate)}</p>
      </div>
      <span className={'fin-tag ' + (base.ok ? 'ok' : 'warn')}>{base.ok ? 'Estimativa do Simples' : 'Sem base para calcular'}</span>
    </div>
    <div className="fin-grid">
      <Dado titulo={'Receita · ' + rotuloMes(mes)}>{dinheiro(receita)}</Dado>
      <Dado titulo="RBT12 das notas">{dinheiro(rbt)}</Dado>
      {base.ok && <>
        <Dado titulo="DAS estimado">{dinheiro(tax)}</Dado>
        <Dado titulo="DAS oficial">{oficial == null ? 'Falta apuração' : dinheiro(oficial)}</Dado>
        <Dado titulo="Oficial menos estimado">{dinheiro(diferenca)}</Dado>
      </>}
    </div>
    {atual?.dados && <div className="fin-row fin-muted">
      {Object.entries({producao:'Produção',revenda:'Revenda',servicos:'Serviços',outras:'Outras'}).map(([k,t]) =>
        <span key={k}>{t} · {dinheiro(atual.dados[k]/100)}</span>)}
    </div>}
    {!base.ok ? <p className="fin-note">Conferir com a contabilidade · {base.motivo}</p> : <>
      <div className="fin-scroll"><table aria-label={'Tributação ' + nome(e.empresa)}>
        <thead><tr><th>Anexo</th><th>Faixa</th><th>Base</th><th>Nominal</th><th>Dedução</th><th>Efetiva</th><th>Estimativa</th></tr></thead>
        <tbody>{base.rows.map(r => <tr key={r.annex}><td>{r.annex}</td><td>{r.band}ª</td><td>{dinheiro(r.base)}</td>
          <td>{percentual(r.nominal)}</td><td>{dinheiro(r.pd)}</td><td>{percentual(r.effective)}</td><td>{dinheiro(r.tax)}</td></tr>)}</tbody>
      </table></div>
      <p className="fin-note">Distância ao teto da faixa na RBT12 de {rotuloMes(mes)} · <b>{dinheiro(base.distancia)}</b>.
        {' '}Na janela de {rotuloMes(base.seguinte)}, a receita acumulada com as notas já registradas será de <b>{dinheiro(base.janelaSeguinte)}</b>.
        {' '}Esse valor pode mudar com o fechamento.</p>
      <p className="fin-muted">Alíquota efetiva = (RBT12 × alíquota nominal − dedução) ÷ RBT12.
        {atual.fatorAplicavel && ' Fator R de ' + percentual(atual.fatorR) + '.'}
        {oficial != null && ' Comprovante da apuração · ' + atual.apuracao.fonte}</p>
    </>}
    {!!historico.length && <details>
      <summary className="cursor-pointer font-semibold">Ver os 12 meses da base</summary>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
        {historico.map(m => <Dado key={m.mes} titulo={rotuloMes(m.mes)}>{dinheiro(m.receita)}</Dado>)}
      </div>
    </details>}
  </section>;
}

const rotulos = {preco:'Preço (R$)',custo:'Custo (R$)',desconto:'Desconto (R$)',taxa:'Taxa (%)',prazo:'Prazo em dias'};
const vazio = {preco:'',custo:'',desconto:'0',taxa:'0',prazo:'0'};
function Cenario({titulo, valores, editar, calculo}) {
  return <section className="fin-box space-y-3">
    <h3>{titulo}</h3>
    <div className="fin-grid">
      {Object.keys(rotulos).map(k => <label key={k} className="grid gap-1">{rotulos[k]}
        <input type="number" min="0" step={k==='prazo'?'1':'0.01'} aria-label={titulo+' · '+rotulos[k]} value={valores[k]}
          onChange={e => editar({...valores, [k]:e.target.value})}/>
      </label>)}
    </div>
    {calculo.motivo ? <p className="fin-note">{calculo.motivo}</p> :
      <div className="fin-grid">
        <Dado titulo="Reserva tributária">{dinheiro(calculo.reserva)}</Dado>
        <Dado titulo={'Caixa após taxa e imposto · D+' + calculo.prazo}>{dinheiro(calculo.caixa)}</Dado>
        <Dado titulo="Resultado após custo">{dinheiro(calculo.resultado)}</Dado>
        <Dado titulo="Margem estimada">{percentual(calculo.margem)}</Dado>
        <Dado titulo="RBT12 na janela seguinte">{dinheiro(calculo.projecao)}</Dado>
      </div>}
  </section>;
}
function Simular({bases}) {
  const [selecao, selecionar] = useState('');
  const [a, mudarA] = useState(vazio);
  const [b, mudarB] = useState(vazio);
  const atividades = bases.filter(d => d.ok).flatMap(d => d.rows.map(r => ({
    base:d, anexo:r.annex, chave:d.empresa.empresa+'-'+r.annex,
  })));
  const item = atividades.find(t => t.chave === selecao);
  const simular = valores => Object.values(valores).includes('') ? {motivo:'Informe preço e custo para comparar.'} :
    simularVenda(item.base,item.anexo,Object.fromEntries(Object.entries(valores).map(([k,v]) => [k,Number(v)])));
  const primeiro = item && simular(a), segundo = item && simular(b);
  return <>
    <section className="fin-box space-y-3">
      <h3>Simular uma venda</h3>
      {atividades.length ? <label className="fin-row">Emitente e atividade comprovados
        <select value={selecao} onChange={e => {selecionar(e.target.value);mudarA(vazio);mudarB(vazio);}}>
          <option value="">Selecione a operação</option>
          {atividades.map(t => <option key={t.chave} value={t.chave}>
            {nome(t.base.empresa.empresa)} · {t.base.empresa.cnpj} · Anexo {t.anexo}
          </option>)}
        </select>
      </label> : <p className="fin-note">Pergunte à contabilidade qual documento comprova o regime, o anexo e a base do período.</p>}
      <p className="fin-muted">Mesma operação e CNPJ. Compare preço, desconto, prazo e custo do meio de pagamento. A estimativa considera o desconto na base da venda e recebimento único, sem juros ou antecipações.</p>
    </section>
    {item && <>
      <div className="fin-cols">
        <Cenario titulo="Condição atual" valores={a} editar={mudarA} calculo={primeiro}/>
        <Cenario titulo="Alternativa comercial" valores={b} editar={mudarB} calculo={segundo}/>
      </div>
      {!primeiro.motivo && !segundo.motivo && <div className="fin-note">
        Variação do resultado · <strong>{dinheiro(segundo.resultado - primeiro.resultado)}</strong> ·
        {' '}Diferença de prazo · {segundo.prazo-primeiro.prazo} dias.
        {segundo.projecao > item.base.teto && ' A projeção ultrapassa a faixa atual. Solicite revisão contábil.'}
      </div>}
    </>}
  </>;
}

export default function Fiscal({dados, hoje, abrirArquivo, busca, periodo, empresa, foco}) {
  const [aba, escolher] = useState('Notas');
  const [competencia, alterar] = useState(null);
  if (dados?.acesso?.fiscal !== true) return <div role="status" className="fin-box">Acesso restrito</div>;
  const empresas = (dados.empresas || []).filter(e => ['impresilk','universo'].includes(e.empresa) && (empresa === 'todas' || empresa === e.empresa));
  const meses = [...new Set(empresas.flatMap(e => e.meses?.map(m => m.mes) || []))].sort().reverse();
  const mes = meses.includes(competencia) ? competencia : [periodo?.inicio?.slice(0,7), meses[0]].find(m => meses.includes(m));
  const bases = mes ? empresas.map(e => apurarEmpresa(e,mes)) : [];
  const ponderar = bases.length === 2 && bases.every(d => d.ok && d.atual.ate === bases[0].atual.ate) &&
    bases[0].receita + bases[1].receita > 0;
  return <div className="space-y-4">
    <div className="fin-row justify-between">
      <nav className="fin-row" aria-label="Consultas fiscais">
        {[['Notas', ReceiptText],['Faixa e DAS', Landmark],['Simular uma venda', Calculator]].map(([titulo,Icon]) =>
          <button key={titulo} className={'fin-btn' + (aba===titulo?' primary':'')} aria-pressed={aba===titulo}
            onClick={() => escolher(titulo)}><Icon size={15}/>{titulo}</button>)}
      </nav>
      {aba !== 'Notas' && meses.length > 0 && <label className="fin-row">Competência
        <select value={mes} onChange={e => alterar(e.target.value)}>{meses.map(m => <option key={m} value={m}>{rotuloMes(m)}</option>)}</select>
      </label>}
    </div>
    {aba === 'Notas' ? <Fila key={foco} {...{dados,empresa,periodo,busca,hoje,foco,abrirArquivo}}/> :
      aba === 'Faixa e DAS' ? <>
        {ponderar && <p className="fin-note">Carga estimada ponderada dos dois CNPJs · <strong>
          {percentual((bases[0].tax + bases[1].tax)*100/(bases[0].receita+bases[1].receita))}</strong></p>}
        {bases.length ? bases.map(base => <Apuracao key={base.empresa.empresa} base={base}/>) :
          <p className="fin-box">Histórico fiscal indisponível. Conferir a carga das notas por CNPJ.</p>}
      </> : <Simular key={mes+empresa} bases={bases}/>}
    <div className="fin-row justify-between">
      <span className="fin-row fin-muted"><CheckCheck size={16}/>Consulta e preparação. Validação final com a contabilidade.</span>
      <Fontes links={['LC 123','Manual do PGDAS-D']}/>
    </div>
  </div>;
}
