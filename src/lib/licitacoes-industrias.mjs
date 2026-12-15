import { cnpjValido } from './calc/pix.js';
import { dataValida } from './calc/documentos.js';
import { textoBuscaDocumento as termo } from './calc/documentos-licitacoes.js';
import { diasCadastro, urlPortalSegura } from './licitacoes-cadastros.mjs';

export const SITUACOES = {
  andamento: 'Em andamento', cadastrado: 'Cadastrado', homologado: 'Homologado',
  pendente: 'Pendente', vencido: 'Vencido', inativo: 'Inativo',
};
export const ESTADOS_PRODUTO = {
  fornecido: 'Já fornecemos', negociacao: 'Em negociação', oportunidade: 'Oportunidade', desconhecido: 'Sem informação',
};
export const SETORES = ['Compras', 'Marketing', 'Manutenção', 'Engenharia', 'Segurança do Trabalho', 'RH', 'Operações'];
export const PRODUTOS = ['Fachada em ACM', 'Sinalização', 'Adesivos', 'Totens', 'Placas'];
export const lista = v => Array.isArray(v) ? v : [];
export const nomes = valores => [...new Set(valores.filter(Boolean))].sort((a,b) => a.localeCompare(b, 'pt-BR'));
export const cnpjLimpo = valor => String(valor || '').toUpperCase().replace(/[.\s/-]/g, '');
export const dataBR = d => typeof d === 'string' && dataValida(d.slice(0, 10)) ? d.slice(0, 10).split('-').reverse().join('/') : 'A conferir';

// Mantém as negociações na matriz sem adicionar itens às vendas da unidade.
function produtosDaUnidade(u) {
  return [...lista(u.produtos), ...lista(u.oportunidades).map(o => ({ ...o, estado: 'oportunidade' }))];
}

export function setoresDaUnidade(u) {
  return nomes([...lista(u.setores), ...lista(u.contatos).map(c => c.area), ...produtosDaUnidade(u).map(p => p.setor)]);
}

// Apenas campos preenchidos pela seleção anterior podem ser substituídos.
export function vincularEmpresa(ficha, empresa, cadastro) {
  const proxima = { ...ficha, empresaId: empresa?.id || '', cadastroId: cadastro?.id || '', camposVinculados: [] };
  for (const campo of lista(ficha.camposVinculados)) delete proxima[campo];
  const campos = {
    nome: empresa?.nome, cidade: empresa?.municipios?.[0], contatoCadastro: empresa?.contato,
    portal: cadastro?.url || empresa?.site, responsavel: empresa?.responsavel, proximaAcao: empresa?.proximaAcao,
    prazoAcao: empresa?.prazoAcao, protocolo: cadastro?.protocolo, validade: cadastro?.validade,
    exigencias: cadastro?.exigencias, titularId: cadastro?.titularId,
  };
  for (const [campo, valor] of Object.entries(campos)) {
    if (!valor || proxima[campo]) continue;
    proxima[campo] = valor;
    proxima.camposVinculados.push(campo);
  }
  return proxima;
}

export function editarCampoLocal(ficha, campo, valor) {
  return { ...ficha, [campo]: valor, camposVinculados: lista(ficha.camposVinculados).filter(c => c !== campo) };
}

export function validarUnidade(u, outras) {
  if (!u.nome?.trim()) return 'Informe a indústria.';
  const cnpj = cnpjLimpo(u.cnpj);
  if (cnpj && !cnpjValido(cnpj)) return 'Confira o CNPJ completo da unidade.';
  if (u.portal && !urlPortalSegura(u.portal)) return 'Confira o endereço do portal de compras.';
  if (u.validade && !dataValida(u.validade)) return 'Confira a validade da homologação.';
  for (const outra of outras) {
    if (u.id && outra.id === u.id) return 'Esta ficha já existe.';
    if (cnpj && cnpjLimpo(outra.cnpj) === cnpj) return 'O CNPJ já está vinculado à unidade ' + outra.nome + '.';
    if (u.clienteId && String(outra.clienteId) === String(u.clienteId)) return 'Este ID do Mubisys já está vinculado. Confira a unidade.';
    if (u.empresaId && u.empresaId === outra.empresaId && !cnpj && termo(u.unidade) === termo(outra.unidade)) {
      return 'Esta unidade já está vinculada à empresa. Confira o CNPJ.';
    }
  }
  return '';
}

export function importarUnidades(atuais, linhas, novoId, hoje) {
  const todos = [...atuais];
  for (const r of linhas) {
    const erro = validarUnidade(r, todos);
    if (erro) throw new Error(erro);
    todos.push({
      ...r, id: r.id || novoId(), status: Object.hasOwn(SITUACOES, r.status) ? r.status : 'andamento',
      setores: setoresDaUnidade(r), origem: r.origem || 'Planilha',
      contatos: lista(r.contatos).map(c => ({ ...c, id: c.id || novoId() })),
      produtos: lista(r.produtos).map(p => ({
        ...p, id: p.id || novoId(), estado: Object.hasOwn(ESTADOS_PRODUTO, p.estado) ? p.estado : 'desconhecido',
      })),
      historico: [...lista(r.historico), { em: hoje, acao: 'Importação confirmada' }],
    });
  }
  return todos;
}

export function resumirUnidade(u, hoje) {
  const setores = setoresDaUnidade(u), contatos = lista(u.contatos), produtos = produtosDaUnidade(u);
  const dias = diasCadastro(hoje, u.validade);
  const status = u.status === 'inativo' ? 'inativo' : dias != null && dias < 0 ? 'vencido' : u.status || 'andamento';
  const renovar = status !== 'inativo' && (status === 'vencido' || (dias != null && dias <= 30));
  const atendidos = nomes(produtos.filter(p => p.estado === 'fornecido').map(p => p.setor));
  const semContato = setores.filter(s => !contatos.some(c => c.area === s && c.nome?.trim()));
  const abertas = lista(u.oportunidades).filter(o => o.estado === 'aberta' && !o.retornoConcluido);
  const atrasados = [
    ...contatos.filter(c => dataValida(c.retorno) && c.retorno < hoje && c.retorno > (c.ultimaConversa || '')),
    ...abertas.filter(o => dataValida(o.prazoAcao) && o.prazoAcao < hoje),
  ];
  const prazo = a => dataValida(a.prazoAcao) ? a.prazoAcao : '9999';
  const proxima = [u, ...abertas].filter(a => a.proximaAcao).sort((a,b) => prazo(a).localeCompare(prazo(b)))[0] || u;
  const ultima = [u.ultimoContato, ...contatos.map(c => c.ultimaConversa)].filter(dataValida).sort().at(-1);
  const busca = termo([u.nome, u.cnpj, cnpjLimpo(u.cnpj), u.codigo, u.unidade, u.cidade, u.segmento, u.responsavel,
    u.proximaAcao, ...abertas.map(o => o.proximaAcao), ...setores, ...contatos.map(c => c.nome), ...produtos.map(p => p.nome)].join(' '));
  return { unidade: u, setores, produtos, atendidos, semContato, atrasados, proxima, ultima, dias, status, renovar, busca };
}

export function filtrarUnidades(linhas, filtros) {
  const { busca, cidade, segmento, status, responsavel, produto, setor, foco } = filtros;
  return linhas.filter(l => {
    const u = l.unidade;
    if ((cidade && cidade !== u.cidade) || (segmento && segmento !== u.segmento) || (status && status !== l.status)) return false;
    if (responsavel && responsavel !== u.responsavel) return false;
    if (setor && !l.setores.includes(setor)) return false;
    if (produto && !l.produtos.some(p => p.nome === produto && (!setor || p.setor === setor))) return false;
    if (foco === 'renovar' && !l.renovar) return false;
    if (foco === 'retorno' && !l.atrasados.length) return false;
    if (foco === 'semContato' && !l.semContato.length) return false;
    if (foco === 'homologado' && l.status !== 'homologado') return false;
    return !busca || l.busca.includes(termo(busca));
  });
}

// Uma oferta nova não apaga uma venda histórica, nem constitui uma O.S.
export function matrizExpansao(u) {
  const itens = produtosDaUnidade(u);
  const colunas = nomes(itens.map(p => p.nome));
  const linhas = setoresDaUnidade(u).map(setor => ({
    setor, celulas: colunas.map(nome => {
      const lancamentos = itens.filter(p => p.nome === nome && p.setor === setor);
      const estado = Object.keys(ESTADOS_PRODUTO).find(e => lancamentos.some(p => p.estado === e)) || 'desconhecido';
      return { nome, setor, estado };
    }),
  }));
  return { colunas, linhas };
}

export function registrarEdicao(u, alteracoes, hoje, acao) {
  return { ...u, ...alteracoes, editadoEm: hoje,
    historico: [...lista(u.historico), { em: hoje, acao, status: alteracoes.status || u.status, validade: alteracoes.validade ?? u.validade }] };
}

// A ficha é por estabelecimento. empresaId pode repetir entre matriz e filial.
export function aplicarFicha(itens, form, valor, hoje, novoId, documentos = []) {
  const { unidade: u, tipo } = form;
  const existente = itens.find(f => f.id === u.id);
  if (u.id && (!existente || JSON.stringify(existente) !== JSON.stringify(u))) {
    throw new Error('A ficha foi alterada. Confira a versão atual antes de editar.');
  }
  const nome = valor.nome?.trim();
  if (!nome) throw new Error('Preencha o nome.');
  let alteracoes, acao;
  if (tipo === 'unidade') {
    const erro = validarUnidade(valor, itens.filter(f => f.id !== u.id));
    if (erro) throw new Error(erro);
    for (const id of lista(valor.documentoIds)) {
      if (!valor.titularId) throw new Error('Escolha a empresa fornecedora dos comprovantes.');
      const documento = documentos.find(d => d.id === id);
      if (!documento) {
        if (lista(u.documentoIds).includes(id) && u.titularId === valor.titularId) continue;
        throw new Error('Comprovante indisponível para confirmar o vínculo.');
      }
      if (documento.titularId !== valor.titularId) throw new Error('Há comprovante de outra empresa fornecedora. Confira os vínculos.');
    }
    alteracoes = { ...valor, id: u.id || novoId(), nome, origem: valor.origem || 'Manual' };
    acao = existente ? 'Atualização do cadastro' : 'Cadastro da unidade';
  } else if (tipo === 'setor') {
    if (setoresDaUnidade(u).some(s => termo(s) === termo(nome))) throw new Error('Este setor já foi incluído na unidade.');
    alteracoes = { setores: [...lista(u.setores), nome] };
    acao = 'Novo setor · ' + nome;
  } else {
    const campo = { contato: 'contatos', produto: 'produtos', oportunidade: 'oportunidades' }[tipo];
    const atuais = lista(u[campo]);
    const original = atuais.find(r => r.id === valor.id);
    const item = { ...valor, nome, id: valor.id || novoId(), origem: original?.origem || 'Manual' };
    const area = tipo === 'contato' ? 'area' : 'setor';
    const setor = item[area]?.trim();
    if (!setor) throw new Error('Informe o setor.');
    item[area] = setoresDaUnidade(u).find(s => termo(s) === termo(setor)) || setor;
    if (tipo === 'produto' && original?.ordemId) {
      for (const chave of ['nome','ordemId','os','estado','quantidade','ultimaVenda']) {
        if (original[chave] !== item[chave]) throw new Error('A O.S. importada é somente leitura. Inclua outra oferta.');
      }
    }
    if (tipo === 'produto' && valor.estado !== 'fornecido') {
      delete item.os; delete item.ultimaVenda; delete item.quantidade;
    }
    if (tipo === 'oportunidade') {
      if (!item.responsavel?.trim() || !item.proximaAcao?.trim()) throw new Error('Informe o responsável e a próxima ação.');
      if (item.produtoId && !lista(u.produtos).some(p => p.id === item.produtoId && p.nome === item.nome && p.setor === item.setor)) {
        delete item.produtoId;
      }
      item.unidadeId = u.id;
      item.criadaEm = original?.criadaEm || hoje;
      item.estado = 'aberta';
    }
    alteracoes = { [campo]: valor.id ? atuais.map(c => c.id === valor.id ? item : c) : [...atuais, item] };
    acao = ({ contato: 'Contato', produto: 'Produto', oportunidade: original ? 'Retorno atualizado' : 'Oportunidade aberta' })[tipo] + ' · ' + nome;
  }
  const ficha = registrarEdicao(u, alteracoes, hoje, acao);
  return { ficha, novos: existente ? itens.map(i => i.id === ficha.id ? ficha : i) : [ficha, ...itens] };
}
