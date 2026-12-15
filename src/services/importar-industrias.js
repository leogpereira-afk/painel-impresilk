import { podeAbrir } from '../lib/sessao.js';
import { cnpjValido } from '../lib/calc/pix.js';
import { dataValida } from '../lib/calc/documentos.js';
import { normalizarNome } from '../lib/calc/marketing-csv.js';
import { diaBrasilia } from '../lib/licitacoes-cadastros.mjs';
import { cnpjLimpo, lista } from '../lib/licitacoes-industrias.mjs';
import { novoId } from '../lib/importar-industrias.mjs';
import { chamarComercial } from './comercial.js';
import { getCrm } from './crm.js';

const txt = v => String(v ?? '').trim();
const acessoRestrito = () => Object.assign(Error('Acesso restrito à carteira comercial. Confira as permissões e o vínculo do vendedor.'), { status: 403 });
export const podeImportarCarteira = sessao => !!sessao && podeAbrir('licitacoes', sessao) && podeAbrir('orcamentos', sessao);
const gestor = sessao => sessao.master === true || sessao.permissoes?.includes('*');
// Mesmas empresas aceitas pela análise comercial do painel.
const empresas = new Set(['impresilk', 'impresilk comunicacao visual', 'impresilk comunicacao visual ltda', 'impresilk c. v. ltda', 'universo', 'universo c. v ltda']);

function conferirEscopo(sessao, escopo) {
  if (!podeImportarCarteira(sessao) || !escopo) throw acessoRestrito();
  if (escopo.gestor === true && gestor(sessao) && escopo.ids === null) return null;
  const ids = lista(escopo.ids).map(txt).filter(Boolean);
  if (ids.length !== 1 || ids[0] !== txt(escopo.vendedorId) || (/^\d+$/.test(sessao.vendedorId) && txt(sessao.vendedorId) !== ids[0])) throw acessoRestrito();
  return ids[0];
}

function contatos(c) {
  const pessoas = lista(c.contatos).filter(p => p && (p.nome || p.celular || p.email || p.telefone) && !/^inativ/i.test(p.status));
  if (!pessoas.length && (c.telefone || c.email || c.celular)) pessoas.push(c);
  return pessoas.map(p => ({
    id: novoId(), nome: txt(p === c ? c.contato : p.nome), cargo: txt(p.cargo), area: txt(p.area),
    telefone: txt(p.telefone || p.celular), whatsapp: txt(p.whatsapp), email: txt(p.email),
  }));
}

// O recorte vem de painel-comercial, inclusive as vendas. Nunca consulte
// a lista geral de O.S. para preencher buracos na carteira de um vendedor.
export function projetarCarteira(sessao, painel, crm, hoje = diaBrasilia()) {
  const vendedor = conferirEscopo(sessao, painel?.escopo);
  if (!Array.isArray(painel.base?.clientes)) throw Error('Cadastro comercial indisponível. Tente novamente.');
  const clientes = new Map(), porDocumento = new Map(), avisos = [];
  const fontes = painel.fontes || {};
  const atualizado = fontes.crm_clientes?.atualizadoEm || '';
  const ordensEm = fontes.ordens?.atualizadoEm || painel.ordensEm || '';
  let ignoradas = 0;
  for (const c of painel.base.clientes) {
    if (vendedor && (c.naCarteira === false || (c.responsavelId && txt(c.responsavelId) !== vendedor))) continue;
    const clienteId = txt(c.id), cnpj = cnpjLimpo(c.documento || c.cnpj);
    if (!clienteId || !(c.nome || c.razaoSocial) || (cnpj && !cnpjValido(cnpj))) { ignoradas++; continue; }
    if (clientes.has(clienteId)) {
      clientes.get(clienteId).erro = 'ID repetido na carteira. Confira o cadastro no Mubisys.';
      continue;
    }
    const registro = {
      id: novoId(), nome: txt(c.nome || c.razaoSocial), cnpj, clienteId,
      cidade: txt(c.cidade), uf: txt(c.uf), unidade: txt(c.unidade), segmento: txt(c.segmento),
      responsavel: txt(c.responsavel), status: 'andamento', contatos: contatos(c), produtos: [],
      origem: 'Mubisys', atualizadoEm: atualizado, crmIds: [],
    };
    const linha = { registro };
    clientes.set(clienteId, linha);
    if (cnpj) porDocumento.set(cnpj, porDocumento.has(cnpj) ? null : linha);
  }
  if (ignoradas) avisos.push(`${ignoradas} registros sem identificação ou com documento diferente de um CNPJ válido ficaram fora da lista.`);
  if (!Array.isArray(crm?.cards)) avisos.push('CRM indisponível. A prévia usa os cadastros da carteira comercial.');
  for (const card of lista(crm?.cards)) {
    if (vendedor && card.responsavelId && txt(card.responsavelId) !== vendedor) continue;
    const r = clientes.get(txt(card.clienteId))?.registro;
    if (!r || !txt(card.id)) continue;
    r.crmIds.push(txt(card.id));
    r.responsavel ||= txt(card.responsavel);
  }

  const catalogo = new Map(lista(painel.catalogo?.produtos).filter(p => p.id).map(p => [txt(p.id), p]));
  if (!catalogo.size) avisos.push('Catálogo indisponível. Produtos descritos apenas pelas O.S.');
  if (!Array.isArray(painel.base.ordens)) avisos.push('O.S. indisponíveis. O histórico pode estar incompleto.');
  const vendas = new Set();
  for (const o of lista(painel.base.ordens)) {
    const data = txt(o.dataAprovacao).slice(0, 10);
    const empresa = normalizarNome(o.empresaNome || o.empresa_nome || o.empresa?.nome || (typeof o.empresa === 'string' ? o.empresa : ''));
    if (empresa && !empresas.has(empresa)) continue;
    if (!txt(o.id) || vendas.has(txt(o.id)) || o.cancelada || normalizarNome(o.tipo) !== 'normal' ||
        !dataValida(data) || data > hoje || o.valorConfirmado === false || !Number.isFinite(Number(o.valor)) || Number(o.valor) <= 0) continue;
    if (vendedor && o.vendedorErpId && txt(o.vendedorErpId) !== vendedor) continue;
    const id = txt(o.clienteId), doc = cnpjLimpo(o.cnpj);
    if (doc && !cnpjValido(doc)) continue;
    const linha = id ? clientes.get(id) : porDocumento.get(doc);
    if (!linha) continue;
    const r = linha.registro;
    if (doc && ((r.cnpj && r.cnpj !== doc) || (porDocumento.has(doc) && porDocumento.get(doc) !== linha))) {
      linha.erro = 'CNPJ divergente entre cadastro e O.S. Confira a unidade no Mubisys.';
      continue;
    }
    if (doc && !r.cnpj) { r.cnpj = doc; porDocumento.set(doc, linha); }
    vendas.add(txt(o.id));
    for (const item of lista(o.itens)) {
      const ref = catalogo.get(txt(item.produtoId));
      const nome = txt(item.produto || ref?.nome);
      if (!nome) continue;
      r.produtos.push({ id: novoId(), nome, categoria: txt(item.categoria || ref?.categoria), setor: txt(item.setor),
        estado: 'fornecido', os: txt(o.numero || o.id), ordemId: txt(o.id), ultimaVenda: data,
        quantidade: Number(item.quantidade) > 0 ? Number(item.quantidade) : '', origem: 'O.S. · Mubisys' });
    }
  }
  const linhas = [...clientes.values()];
  for (const { registro: r } of linhas) {
    if (r.crmIds.length) r.origem += ' · CRM';
    if (r.produtos.length) r.origem += ' · O.S.';
    r.produtos.sort((a, b) => b.ultimaVenda.localeCompare(a.ultimaVenda));
    r.atualizadoEm = [atualizado, r.produtos.length && ordensEm, r.crmIds.length && crm?.atualizadoEm].filter(Boolean).sort()[0] || '';
  }
  return { linhas, avisos, datas: { Clientes: atualizado, CRM: crm?.atualizadoEm, 'O.S.': ordensEm,
    Catálogo: fontes.comercial_catalogo?.atualizadoEm } };
}

export async function consultarCarteiraIndustrias(sessao, demonstracao, signal) {
  if (!podeImportarCarteira(sessao)) throw acessoRestrito();
  signal?.throwIfAborted();
  const ate = diaBrasilia(), filtro = { de: ate.slice(0, 7) + '-01', ate };
  // O parâmetro de teste só se aplica no Node. No painel, o modo é fixado na compilação.
  if ((import.meta.env?.MODE ?? (demonstracao ? 'review' : '')) === 'review') {
    const { respostaComercial, funilComercialDemo } = await import('../review/comercial.mjs');
    const r = respostaComercial({ action: 'painel', filtro }, {
      sub: sessao.usuario, master: sessao.master, vend: sessao.vendedorId, perms: sessao.permissoes,
    });
    if (r.status === 403) throw acessoRestrito();
    if (!r.ok) throw Error('A carteira de demonstração está indisponível.');
    const painel = await r.json(), crm = funilComercialDemo();
    signal?.throwIfAborted();
    painel.fontes.crm_clientes = { atualizadoEm: painel.atualizadoEm };
    painel.fontes.comercial_catalogo = { atualizadoEm: painel.atualizadoEm };
    return projetarCarteira(sessao, painel, crm);
  }
  const [carteira, funil] = await Promise.allSettled([chamarComercial('painel', { filtro }, signal), getCrm(signal)]);
  signal?.throwIfAborted();
  if (carteira.status === 'rejected') {
    if ([401, 403].includes(carteira.reason?.status)) throw acessoRestrito();
    throw Error('Carteira indisponível. Tente a consulta novamente.');
  }
  const previa = projetarCarteira(sessao, carteira.value, funil.value);
  previa.avisos.push(`O.S. aprovadas desde 01/01/${Number(ate.slice(0, 4)) - 1}, conforme a cobertura do Comercial.`);
  return previa;
}
