import React, { useState } from 'react';
import { Bell, CarFront, CheckCircle2, Circle, Clock3, Download, FileText, FileWarning, ShieldAlert } from 'lucide-react';
import { data, em as nome, contem } from '../../lib/financeiro/operacao.js';
import { avisosDocumentos, documentosFinanceiros } from '../../lib/financeiro/documentos.js';
import AnoVeiculo from '../patrimonio/AnoVeiculo.jsx';

const bem = d => d.identificacao || d.estabelecimento || d.categoria;
const prazo = d => d.validade ? data(d.validade) : d.semVencimento ? 'Sem vencimento' : 'Data a conferir';

function Sinal({item}) {
  const Icon = ({ok:CheckCircle2, bad:ShieldAlert, warn:Clock3})[item.tom] || Circle;
  return <span className={'fin-tag ' + item.tom}><Icon size={13} aria-hidden="true"/>{item.texto}</span>;
}

function Arquivo({doc, abrirArquivo, exportar}) {
  if (!doc.arquivoId) return <span className="fin-muted">{doc.ausente ? 'Documento ausente' : 'Conferir pendência'}</span>;
  return <div className="fin-row">
    <button type="button" className="fin-btn" onClick={() => abrirArquivo(doc.arquivoId)}><FileText size={14}/>{doc.drive ? 'Abrir no Drive' : 'Ver cópia'}</button>
    {exportar && !doc.drive && <button type="button" className="fin-btn" onClick={() => abrirArquivo(doc.arquivoId,true)}><Download size={14}/>Baixar PDF</button>}
  </div>;
}

function Ficha({doc, abrirArquivo, exportar, expandir}) {
  return <details open={expandir || undefined} className="py-3 border-t border-slate-200 dark:border-slate-700">
    <summary className="cursor-pointer">
      <strong>{doc.nome || doc.categoria}</strong>{' '}<Sinal item={doc}/>
      <span className="block fin-muted mt-1">{[nome(doc.empresa), bem(doc), prazo(doc)].filter(Boolean).join(' · ')}</span>
    </summary>
    <div className="space-y-2 pt-2">
      <p>{doc.crlv?.nivel === 'conferido' && 'Exercício ' + doc.crlv.ano + ' · ' + doc.crlv.motivo + ' · '}{doc.motivo}</p>
      {doc.nivel !== 'ok' && <div className="fin-note">{doc.acao} · {doc.responsavel || 'Definir responsável na origem'}</div>}
      <div className="fin-muted">
        <p>{doc.categoria || doc.tipo} · {doc.origem || 'Documento & Seguros'} · Versão {doc.versao || 'a conferir'}</p>
        <p>Emissão {data(doc.emissao)} · Conferência {data(doc.conferidoEm)}</p>
      </div>
      <Arquivo {...{doc,abrirArquivo,exportar}}/>
      {!!doc.versoes?.length && <p className="fin-muted">Histórico de vencimentos · {doc.versoes.map(v => data(v.validade)).join(' · ')}</p>}
    </div>
  </details>;
}

function Frota({veiculos, opcoes}) {
  if (!veiculos.length) return <p className="fin-box">Nenhum veículo com vínculo confirmado neste recorte.</p>;
  return <div className="fin-cols">{veiculos.map(v => {
    const crlv = v.itens.find(i => i.crlv);
    return <article key={v.id} className="fin-box min-w-0">
      <div className="fin-row justify-between mb-1"><strong className="fin-row"><CarFront size={19}/>{v.nome || v.especificacao?.marcaModelo || 'Veículo'}</strong><Sinal item={v}/></div>
      <div className="fin-row fin-muted">{nome(v.empresa)} · {v.especificacao?.placa || 'Placa a confirmar'}<AnoVeiculo ano={v.especificacao?.ano}/></div>
      <p className="my-3">{v.motivo}</p>
      {crlv && <div className="fin-note space-y-2 mb-3">
        <strong>{crlv.nome}</strong> · {crlv.crlv.motivo}
        <Arquivo doc={crlv} {...opcoes}/>
      </div>}
      {v.itens.map(doc => <Ficha key={doc.id} doc={doc} {...opcoes}/>)}
    </article>;
  })}</div>;
}

export default function Documentos({dados, hoje, abrirArquivo, empresa, busca = '', foco}) {
  const [aba, selecionar] = useState(foco ? 'Todos' : 'Veículos');
  const [detalhe, exibir] = useState(foco);
  if (dados?.acesso?.documentos !== true) return <div role="status" className="fin-box">Acesso restrito</div>;
  const { documentos, veiculos } = documentosFinanceiros(dados, hoje, empresa);
  const avisos = avisosDocumentos(dados, hoje, empresa);
  const corresponde = valores => contem(busca, ...valores);
  const buscar = d => corresponde([d.nome,d.categoria,d.estabelecimento,d.identificacao,d.responsavel,d.origem,d.empresa,d.texto,d.id]);
  const frota = veiculos.filter(v => corresponde([v.nome,v.especificacao?.placa,v.empresa]) || v.itens.some(buscar));
  const filtrados = documentos.filter(d => detalhe ? d.id === detalhe : buscar(d));
  const opcoes = {abrirArquivo, exportar:dados.acesso.exportar === true};
  const alertas = avisos.filter(buscar);
  const abas = [['Veículos', CarFront, frota.length], ['Avisos', Bell, alertas.length], ['Todos', FileText, documentos.filter(buscar).length]];
  return <div className="space-y-4">
    <div className="fin-box">
      <div className="fin-row justify-between">
        <div><h2>Documentos e seguros</h2><p className="fin-muted">Posição em {data(hoje)} · Prazos de Brasília · Todas as vigências</p></div>
        <nav className="fin-row" aria-label="Consultar documentos">
          {abas.map(([titulo, Icon, n]) => <button type="button" key={titulo} aria-pressed={aba===titulo}
            className={'fin-btn' + (aba===titulo?' primary':'')} onClick={() => { selecionar(titulo); exibir(null); }}>
            <Icon size={15}/>{titulo} · {n}
          </button>)}
        </nav>
      </div>
      {aba === 'Veículos' && <p className="fin-muted mt-3">O sinal verde exige a conferência de todos os documentos obrigatórios do veículo. A consulta se limita ao acervo autorizado.</p>}
    </div>
    {aba === 'Veículos' && <Frota veiculos={frota} opcoes={opcoes}/>}
    {aba === 'Todos' && <section className="fin-box">
      <div className="fin-row justify-between mb-2">
        <h3>{detalhe ? 'Ficha do documento' : 'Acervo autorizado'}</h3>
        {detalhe && <button className="fin-btn" onClick={() => exibir(null)}>Ver todos</button>}
      </div>
      {!filtrados.length && <p>Sem documento disponível para o vínculo selecionado.</p>}
      {filtrados.map(doc => <Ficha key={doc.id} doc={doc} {...opcoes} expandir={!!detalhe}/>)}
    </section>}
    {aba === 'Avisos' && <section className="fin-box">
      <div className="fin-row"><FileWarning size={17}/><h3>Renovações e pendências</h3></div>
      <p className="fin-muted mt-1 mb-3">Um aviso por situação vigente. O envio depende do canal privado autorizado e da confirmação de entrega.</p>
      {!alertas.length && <p>{documentos.length ? 'Nenhum aviso neste filtro.' : 'Acervo ainda sem confirmação.'}</p>}
      {alertas.map(d => <article key={d.chave} className="fin-row justify-between py-4 border-t border-slate-200 dark:border-slate-700">
        <div className="space-y-1">
          <strong>{d.nome}</strong>{' '}<Sinal item={d}/>
          <p>{[nome(d.empresa),bem(d),d.motivo,prazo(d)].filter(Boolean).join(' · ')}</p>
          <p className="fin-muted">{d.acao} · {d.responsavel || 'Definir responsável'} · {d.aviso}</p>
        </div>
        <button className="fin-btn" onClick={() => {exibir(d.id);selecionar('Todos');}}>{d.arquivoId ? 'Ver documento' : 'Conferir pendência'}</button>
      </article>)}
    </section>}
  </div>;
}
