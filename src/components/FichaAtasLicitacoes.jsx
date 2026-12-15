import { useState } from 'react';
import { ArrowLeft, FileText, Plus, Save, X } from 'lucide-react';
import {
  CONDICOES, ETAPAS, RESULTADOS, adicionarAditivo, conferirPdfAta, documentosParaAta, lista, novoItemAta,
  papelRegistrado, participacaoAta, registrarAta, saldoAta, validarAta,
} from '../lib/licitacoes-atas.mjs';

function Campo({ label, nome, dados, mudar, opcoes, largo, type = 'text', ...props }) {
  const valor = dados[nome] ?? '';
  const alterar = e => mudar({ [nome]: e.target.value });
  return <label className={largo ? 'at-largo' : ''}>{label}
    {opcoes ? <select value={valor} onChange={alterar} {...props}>
      {Object.entries(opcoes).map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
    </select> : <input type={type} value={valor} onChange={alterar} {...props}/>}
  </label>;
}

function Pdf({ arquivo, aoMudar, ocupado, setOcupado, setErro }) {
  async function anexar(evento) {
    const selecionado = evento.currentTarget.files?.[0];
    evento.currentTarget.value = '';
    if (!selecionado) return;
    setErro(''); setOcupado(true);
    try { aoMudar({ pdf: await conferirPdfAta(selecionado) }); }
    catch (erro) { setErro(erro.message); }
    finally { setOcupado(false); }
  }
  return <div className="at-pdf at-largo">
    <label>Comprovante PDF · até 3 MB<input type="file" accept="application/pdf,.pdf" disabled={ocupado} onChange={anexar}/></label>
    {arquivo && <div className="at-flex"><FileText/> PDF anexado <button type="button" onClick={() => aoMudar({ pdf: null })}>Remover</button></div>}
  </div>;
}

function CamposItem({ item, alterar, remover, hoje, inicio, indice }) {
  const campo = { dados: item, mudar: campos => alterar(Object.keys(campos).some(c => ['quantidade','pedidos','entregas'].includes(c))
    ? { ...campos, conferencia: '' } : campos) };
  const saldo = saldoAta(item, hoje, inicio);
  return <div className="at-item-form">
    <div className="at-flex"><strong>Item {indice + 1}</strong><button className="at-fim" type="button" onClick={remover}><X/> Remover item</button></div>
    <div className="at-campos">
      <Campo {...campo} label="Código do item ou lote" nome="codigo" required/>
      <Campo {...campo} label="Produto" nome="produto" required largo/>
      <Campo {...campo} label="Unidade" nome="unidade" required/>
      {[['preco', 'Preço unitário (R$)'], ['quantidade', 'Qtd. registrada'], ['pedidos', 'Qtd. pedida'], ['entregas', 'Qtd. entregue']].map(([nome, label]) =>
        <Campo key={nome} {...campo} label={label} nome={nome} type="number" min="0" step="0.000001"/>)}
      <Campo {...campo} label="Última conferência" nome="conferencia" type="date" max={hoje} min={inicio}/>
      <span className="at-largo at-saldo">{saldo ? 'Saldo disponível de ' + saldo.disponivel.toLocaleString('pt-BR') + ' ' + item.unidade : 'Saldo não confirmado'}</span>
    </div>
  </div>;
}

function horaLocal(prazo) {
  if (!prazo || !Number.isFinite(Date.parse(prazo))) return '';
  if (prazo.length === 10) return prazo;
  return new Date(Date.parse(prazo) - 10800000).toISOString().slice(0, 16);
}

const camposProva = ['numero', 'orgao', 'processo', 'etapa', 'entidade', 'cnpj', 'cnpjProva', 'itensProva',
  'dataProva', 'evidencia', 'pdf', 'url', 'prazo', 'titularId', 'inicio', 'fim'];

export default function FichaAtasLicitacoes({ inicial, modo, voltar, gravar, existentes, hoje, licitacoes, documentos, titulares, acessoDocs }) {
  const [ata, setAta] = useState(inicial);
  const [aditivo, setAditivo] = useState({});
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const versao = modo === 'aditivo';
  const propria = ata.etapa !== 'oportunidade';
  const empresas = lista(titulares).filter(t => t.tipo === 'empresa');
  const disponiveis = documentosParaAta(documentos, titulares, ata.titularId);
  const edital = licitacoes.find(l => l.id === ata.licitacaoId);
  const empresa = empresas.find(t => t.id === ata.titularId);
  const prova = participacaoAta(ata, hoje);
  function mudar(campos) {
    setAta(antes => {
      const limpar = Object.keys(campos).some(k => camposProva.includes(k));
      return { ...antes, ...campos, ...(limpar ? { conferido: false } : {}) };
    });
  }
  function alterarItens(itens) {
    const mudou = itens.map(i => [i.codigo, i.produto, i.unidade]);
    const antes = ata.itens.map(i => [i.codigo, i.produto, i.unidade]);
    mudar({ itens, ...(JSON.stringify(antes) !== JSON.stringify(mudou) ? { conferido: false } : {}) });
  }
  function titular({ titularId }) {
    const t = empresas.find(emp => emp.id === titularId);
    mudar({ titularId, entidade: t?.nome || '', cnpj: t?.cnpj || '', documentosIds: [] });
  }
  function submeter(e) {
    e.preventDefault();
    if (ocupado) return;
    setErro('');
    try {
      if (versao) { gravar(adicionarAditivo(inicial, aditivo, hoje)); return; }
      validarAta(ata, existentes, hoje);
      const titulo = modo === 'novo' ? 'Cadastro manual' : 'Atualização da ficha';
      const evento = ata.etapa === inicial.etapa ? titulo + ' · ' + ETAPAS[ata.etapa]
        : ETAPAS[inicial.etapa] + ' → ' + ETAPAS[ata.etapa];
      gravar(registrarAta(ata, evento, hoje));
    } catch (error) { setErro(error.message); }
  }
  const campo = { dados: ata, mudar };
  const anexo = { ocupado, setOcupado, setErro };
  const ad = { dados: aditivo, mudar: campos => setAditivo(a => ({ ...a, ...campos })) };
  const prazo = horaLocal(ata.prazo);
  return <form className="at-ficha" onSubmit={submeter}>
    <div className="at-flex">
      <button type="button" onClick={voltar}><ArrowLeft/> Voltar</button>
      <h3>{versao ? 'Aditivo ou prorrogação' : modo === 'novo' ? 'Novo registro' : 'Editar registro'}</h3>
      {ata.exemplo && <span className="at-selo">Demonstração</span>}
    </div>
    {versao ? <fieldset><legend>{inicial.objeto}</legend>
      <div className="at-campos">
        <Campo {...ad} label="Número do aditivo" nome="numero" required/>
        <Campo {...ad} label="Data da publicação" nome="data" type="date" max={hoje} required/>
        <Campo {...ad} label="Novo fim, se prorrogada" nome="fim" type="date" largo/>
        <Campo {...ad} label="Alterações" nome="descricao" largo/>
        <Campo {...ad} label="Link da publicação" nome="url" type="url" placeholder="https://" largo/>
        {acessoDocs && <Pdf {...anexo} arquivo={aditivo.pdf} aoMudar={ad.mudar}/>}
      </div>
    </fieldset> : <>
      <fieldset><legend>Processo e acompanhamento</legend>
        <div className="at-campos">
          <Campo {...campo} label="Objeto" nome="objeto" largo required/>
          <Campo {...campo} label="Processo" nome="processo" required/>
          <Campo {...campo} label="Número da ata" nome="numero"/>
          <Campo {...campo} label="Órgão gerenciador" nome="orgao" largo required/>
          <Campo {...campo} label="Município" nome="municipio"/>
          <Campo {...campo} label="Portal" nome="portal"/>
          <Campo {...campo} label="Etapa da empresa" nome="etapa" opcoes={ETAPAS}/>
          <Campo {...campo} label="Condição de ingresso" nome="condicao" opcoes={CONDICOES}/>
          <label>Prazo de ingresso · Brasília<input type="date" value={prazo.slice(0, 10)}
            onChange={e => mudar({ prazo: e.target.value && e.target.value + (prazo.length > 10 ? prazo.slice(10) + ':00-03:00' : '') })}/></label>
          <label>Hora, se informada<input type="time" disabled={!prazo} value={prazo.slice(11)}
            onChange={e => mudar({ prazo: prazo.slice(0, 10) + (e.target.value ? 'T' + e.target.value + ':00-03:00' : '') })}/></label>
          <Campo {...campo} label="Itens compatíveis" nome="compatibilidade" largo/>
          <Campo {...campo} label="Responsável" nome="responsavel" largo/>
          <Campo {...campo} label="Próxima ação" nome="proximaAcao" largo/>
          <Campo {...campo} label="Obrigação pendente" nome="obrigacao" largo/>
          <Campo {...campo} label="Início da vigência" nome="inicio" type="date"/>
          <Campo {...campo} label="Fim da vigência" nome="fim" type="date" disabled={!!lista(ata.aditivos).length}/>
          <label className="at-largo">Edital e resultado vinculados<select value={ata.licitacaoId || ''} onChange={e => mudar({ licitacaoId: e.target.value })}>
            <option value="">Sem vínculo</option>
            {ata.licitacaoId && !edital && <option value={ata.licitacaoId}>Registro indisponível</option>}
            {licitacoes.map(l => <option key={l.id} value={l.id}>{l.nome} · {RESULTADOS[l.status] || 'Em acompanhamento'}</option>)}
          </select></label>
        </div>
      </fieldset>
      {propria && <fieldset><legend>Fornecedor e documentos</legend>
        <div className="at-campos">
          {disponiveis && <label className="at-largo">Titular do acervo<select value={ata.titularId || ''} onChange={e => titular({ titularId: e.target.value })}>
            <option value="">Cadastro manual</option>
            {ata.titularId && !empresa && <option value={ata.titularId}>Titular indisponível</option>}
            {empresas.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select></label>}
          <Campo {...campo} label="Entidade fornecedora" nome="entidade" readOnly={!!empresa} largo/>
          <Campo {...campo} label="CNPJ da fornecedora" nome="cnpj" readOnly={!!empresa?.cnpj}/>
          <Campo {...campo} label="Papel da empresa" nome="papel" placeholder="Ex. fornecedora"/>
        </div>
        {!disponiveis ? <p>{acessoDocs ? 'Acervo indisponível no momento.' : 'Acesso ao acervo restrito.'}</p>
          : empresa && <details className="at-docs">
            <summary>Vincular documentos ({lista(ata.documentosIds).length})</summary>
            {disponiveis.length ? disponiveis.map(doc => <label className="at-check" key={doc.id}>
              <input type="checkbox" checked={lista(ata.documentosIds).includes(doc.id)} onChange={e => mudar({ documentosIds:
                e.target.checked ? [...lista(ata.documentosIds), doc.id] : lista(ata.documentosIds).filter(id => id !== doc.id) })}/>
              {doc.nome}
            </label>) : <p>Sem documentos disponíveis para esta empresa.</p>}
          </details>}
      </fieldset>}
      <fieldset><legend>Itens e movimentações</legend>
        {ata.itens.map((item, indice) => <CamposItem key={item.id} {...{ item, indice, hoje }} inicio={ata.inicio}
          alterar={dados => alterarItens(ata.itens.map(i => i.id === item.id ? { ...i, ...dados } : i))}
          remover={() => alterarItens(ata.itens.filter(i => i.id !== item.id))}/>)}
        <div className="at-flex"><button type="button" onClick={() => alterarItens([...ata.itens, novoItemAta()])}><Plus/> Adicionar item ou lote</button>
          {!!ata.itens.length && <small>Ao alterar quantidades, confirme a data de conferência novamente.</small>}
        </div>
      </fieldset>
      <fieldset><legend>Instrumento ou publicação</legend>
        <div className="at-campos">
          <Campo {...campo} label="Fonte oficial" nome="url" type="url" placeholder="https://" largo/>
          <Campo {...campo} label="Data da publicação" nome="dataProva" type="date" max={hoje}/>
          {acessoDocs ? <Pdf {...anexo} arquivo={ata.pdf} aoMudar={mudar}/> : <span>PDF restrito a Documentos.</span>}
          <Campo {...campo} label="Evidência e referência" nome="evidencia" largo/>
          {propria && <>
            <Campo {...campo} label="CNPJ no comprovante" nome="cnpjProva"/>
            <Campo {...campo} label="Códigos comprovados" nome="itensProva" placeholder="Ex. 01, 02"/>
          </>}
        </div>
        <label className="at-check"><input type="checkbox" checked={!!ata.conferido} onChange={e => mudar({ conferido: e.target.checked })}/>
          {propria ? 'Conferi na fonte o CNPJ, o papel da empresa e os itens indicados.' : 'Conferi o prazo e a condição de ingresso na fonte.'}</label>
        {papelRegistrado(ata) && <p role="status">{prova.confirmada ? 'Participação comprovada por conferência manual.' : prova.motivo + '. O registro ficará sem confirmação.'}</p>}
      </fieldset>
    </>}
    {erro && <p className="at-erro" role="alert">{erro}</p>}
    <div className="at-flex at-rodape"><span>Alterações e anexos locais até recarregar ou sair.</span>
      <button type="button" className="at-fim" onClick={voltar}>Cancelar</button>
      <button type="submit" className="at-primario" disabled={ocupado}><Save/>{versao ? 'Registrar aditivo' : 'Salvar registro'}</button>
    </div>
  </form>;
}
