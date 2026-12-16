import { useState } from 'react';
import JanelaFormulario from './JanelaFormulario.jsx';
import { ESTADOS_PRODUTO, PRODUTOS, SETORES, SITUACOES, editarCampoLocal, lista, nomes, setoresDaUnidade, vincularEmpresa } from '../lib/licitacoes-industrias.mjs';

const campos = {
  unidade: [
    ['nome','Indústria','text',true], ['cnpj','CNPJ da unidade'], ['unidade','Matriz, filial ou unidade','text',true],
    ['segmento','Segmento'], ['cidade','Cidade','text',true], ['uf','UF'], ['responsavel','Vendedor responsável'],
    ['clienteId','ID do cliente no Mubisys'], ['status','Cadastro de fornecedor',SITUACOES,true], ['validade','Validade da homologação','date'],
    ['portal','Portal de compras','url'], ['codigo','Código de fornecedor'], ['protocolo','Protocolo'], ['contatoCadastro','Contato de cadastro'],
    ['dataHomologacao','Data da homologação','date'], ['tecnico','Responsável técnico'],
    ['restricoes','Restrições de acesso','textarea'], ['comprovante','Referência do comprovante'], ['logo','Logo da unidade (URL HTTPS)','url'],
    ['exigencias','Exigências','textarea'], ['proximaAcao','Próxima ação'], ['prazoAcao','Prazo da ação','date'],
  ],
  setor: [['nome','Nome do setor','text',true]],
  contato: [
    ['nome','Pessoa de contato','text',true], ['area','Setor','text',true], ['cargo','Cargo'], ['papel','Papel na compra'],
    ['telefone','Telefone','tel'], ['whatsapp','WhatsApp','tel'], ['email','E-mail','email'], ['canal','Canal preferido'],
    ['ultimaConversa','Última conversa','date'], ['responsavel','Responsável da Impresilk'], ['retorno','Retorno agendado','date'],
    ['resumo','Resumo da conversa','textarea'],
  ],
  produto: [['nome','Produto ou serviço','text',true], ['categoria','Categoria'], ['setor','Setor','text',true], ['estado','Relação com o setor',ESTADOS_PRODUTO,true]],
  venda: [['ultimaVenda','Data da venda','date'], ['quantidade','Quantidade','number'], ['os','O.S. de origem']],
  oportunidade: [['nome','Produto ou serviço','text',true], ['setor','Setor','text',true], ['responsavel','Responsável','text',true],
    ['prazoAcao','Data de retorno','date'], ['proximaAcao','Próxima ação','textarea',true]],
};
const titulos = { unidade: 'Unidade industrial', setor: 'Novo setor', contato: 'Pessoa-chave', produto: 'Produto ou serviço', oportunidade: 'Abrir oportunidade comercial' };
export default function FormIndustria({ form, empresas, documentos, titulares, acessoDocs, hoje, concluir, fechar, erro }) {
  const { tipo, unidade, valor } = form;
  const [r, editar] = useState(valor);
  const [aviso, avisar] = useState('');
  const set = (campo,v) => editar(a => tipo === 'unidade' ? editarCampoLocal(a, campo, v) : { ...a, [campo]: v });
  const setores = nomes([...SETORES, ...setoresDaUnidade(unidade)]);
  const opcoes = { setor: setores, area: setores, canal: ['E-mail','WhatsApp','Telefone','Presencial'],
    nome: tipo === 'setor' ? setores : ['produto','oportunidade'].includes(tipo) ? nomes([...PRODUTOS, ...lista(unidade.produtos).map(p => p.nome)]) : [] };
  const empresa = empresas.find(e => e.id === r.empresaId);
  const cadastro = empresa?.cadastrosVinculados.find(v => v.id === r.cadastroId);
  const vincular = id => editar(vincularEmpresa(r, empresas.find(v => v.id === id)?.entidade));
  const escolherCadastro = id => editar(vincularEmpresa(r, empresa.entidade, empresa.cadastrosVinculados.find(v => v.id === id)));
  const editandoRetorno = tipo === 'oportunidade' && !!valor.id;
  const enviar = async ev => {
    ev.preventDefault();
    const dados = { ...r };
    if (cadastro?.titularId && cadastro.titularId !== dados.titularId) {
      avisar('A fornecedora deve coincidir com o cadastro compartilhado selecionado.');
      return;
    }
    if (dados.nome) dados.nome = dados.nome.trim();
    try { await concluir(dados); } catch (e) { avisar(e.message); }
  };
  const camposAtuais = tipo === 'produto' && r.estado === 'fornecido' ? [...campos.produto, ...campos.venda] : campos[tipo];
  return <JanelaFormulario titulo={editandoRetorno ? 'Atualizar retorno' : titulos[tipo]} aoFechar={fechar} classe="li-modal">
    <form className="li-form" onSubmit={enviar}>
      {(aviso || erro) && <p className="li-largo li-erro" role="alert">{aviso || erro}</p>}
      {tipo === 'unidade' && <>
        <label>Vincular à aba Empresas<select value={r.empresaId || ''} onChange={ev => vincular(ev.target.value)}>
          <option value="">Cadastro independente</option>
          {r.empresaId && !empresa && <option value={r.empresaId}>Vínculo indisponível</option>}
          {empresas.map(e => <option key={e.id} value={e.id}>{e.entidade.nome} · {e.entidade.municipios?.join(', ')}</option>)}
        </select></label>
        {empresa && <label>Cadastro compartilhado<select value={r.cadastroId || ''} onChange={ev => escolherCadastro(ev.target.value)}>
          <option value="">Selecionar cadastro</option>
          {empresa.cadastrosVinculados.map(c => <option key={c.id} value={c.id}>{c.nome} · {c.protocolo || 'Sem protocolo'}</option>)}
        </select></label>}
        {empresa && <small className="li-largo">Os campos preenchidos manualmente são preservados. Confira a unidade e o protocolo antes de salvar.</small>}
      </>}
      {tipo === 'oportunidade' && <p className="li-largo">A oportunidade ficará vinculada a {unidade.nome} · {unidade.unidade} nesta prévia. Nenhum dado será enviado ao CRM.</p>}
      {editandoRetorno && <label className="li-check li-largo"><input type="checkbox" checked={!!r.retornoConcluido}
        onChange={ev => set('retornoConcluido',ev.target.checked)}/>Retorno concluído</label>}
      {tipo === 'produto' && r.ordemId && <p className="li-largo">Dados da O.S. preservados. Complete o setor e a categoria ou inclua outra oferta.</p>}
      {camposAtuais.map(([campo, rotulo, tipoCampo = 'text', exigido]) => {
        const fixo = (tipo === 'produto' && r.ordemId && !['setor','categoria'].includes(campo)) ||
          (tipo === 'unidade' && ['clienteId','cnpj'].includes(campo) && !!valor[campo] && valor.origem?.startsWith('Mubisys'));
        const props = { disabled: !!fixo, required: !!exigido, value: r[campo] ?? '', onChange: ev => set(campo,ev.target.value) };
        const sugestoes = opcoes[campo] || [];
        return <label className={tipoCampo === 'textarea' ? 'li-largo' : ''} key={campo}>{rotulo}{exigido && ' *'}
          {typeof tipoCampo === 'object' ? <select {...props}>{Object.entries(tipoCampo).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>
            : tipoCampo === 'textarea' ? <textarea rows={2} maxLength={2000} {...props}/>
              : <input type={tipoCampo} {...props} maxLength={campo === 'uf' ? 2 : 180}
                max={['ultimaConversa','ultimaVenda'].includes(campo) ? hoje : undefined}
                min={tipoCampo === 'number' ? '0.001' : undefined} step={tipoCampo === 'number' ? 'any' : undefined}
                list={sugestoes.length ? 'li-' + campo : undefined}/>}
          {!!sugestoes.length && <datalist id={'li-' + campo}>{sugestoes.map(v => <option value={v} key={v}/>)}</datalist>}
        </label>;
      })}
      {tipo === 'unidade' && (acessoDocs ? <>
        <label>Nossa empresa fornecedora<select value={r.titularId || ''} onChange={ev => set('titularId', ev.target.value)}>
          <option value="">Selecionar</option>
          {titulares.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select></label>
        <details className="li-largo"><summary>Comprovantes vinculados · {lista(r.documentoIds).length}</summary>
          {!r.titularId ? <p>Escolha a empresa fornecedora para vincular comprovantes.</p>
            : !documentos.some(d => d.titularId === r.titularId) && <p>Nenhum documento disponível para esta empresa.</p>}
          {documentos.filter(d => (r.titularId && d.titularId === r.titularId) || lista(r.documentoIds).includes(d.id)).map(d =>
            <label className="li-check" key={d.id}><input type="checkbox" checked={lista(r.documentoIds).includes(d.id)}
              onChange={ev => set('documentoIds', ev.target.checked ? [...lista(r.documentoIds), d.id] : r.documentoIds.filter(id => id !== d.id))}/>
              {d.nome} · {d.titularNome || 'Empresa'}</label>)}
        </details>
      </> : <p className="li-largo">Comprovantes com acesso restrito.</p>)}
      <footer className="li-largo li-acoes"><button type="button" className="btn-outline" onClick={fechar}>Cancelar</button>
        <button className="btn-primary" type="submit">{tipo === 'oportunidade' && !editandoRetorno ? 'Confirmar oportunidade' : 'Salvar'}</button></footer>
    </form>
  </JanelaFormulario>;
}
