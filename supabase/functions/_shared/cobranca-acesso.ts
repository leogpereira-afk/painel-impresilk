import { normal, resolverEscopo } from './comercial.mjs';
import { recortarCobrancas } from './cobranca-escopo.mjs';

const negar = () => Object.assign(new Error('Carteira de cobranças não vinculada. Consulte a direção.'), {status:403});
const falha = () => Object.assign(new Error('Não foi possível conferir a carteira de cobranças.'), {status:503});
const geral = {tipo:'geral'} as const;
type Escopo = typeof geral | {tipo:'individual', vendedor:string, vendedorId:string};

// A sessão já foi autenticada pelo endpoint. O curinga de módulos não confere
// supervisão. A única delegação é privada e aponta para o ID da conta ativa,
// não para um nome, e-mail, parâmetro do navegador ou login reutilizável.
export async function escopoCobranca(sb:any, sessao:any): Promise<Escopo> {
  const usuario = sessao?.sub;
  if (typeof usuario!=='string' || !usuario.trim()) throw negar();
  if (sessao.master === true) return geral;
  const [identidade,conta,supervisao,regra,catalogo] = await Promise.all([
    sb.from('acesso_conta').select('id,ativo').eq('usuario',usuario).maybeSingle(),
    sb.from('painel_contas').select('vendedor_id,permissoes').eq('usuario',usuario).maybeSingle(),
    sb.from('painel_registros').select('registro').eq('colecao','cobranca_supervisao').eq('id','geral').maybeSingle(),
    sb.from('painel_registros').select('registro').eq('colecao','comercial_config').eq('id','regras').maybeSingle(),
    sb.from('painel_cache').select('valor').eq('chave','comercial_catalogo').maybeSingle(),
  ]);
  if ([identidade,conta,supervisao,regra,catalogo].some(r=>r.error)) throw falha();
  const permissoes = conta.data?.permissoes;
  if (identidade.data?.ativo!==true || !Array.isArray(permissoes) ||
      !(permissoes.includes('*') || permissoes.includes('contas-atrasadas'))) throw negar();
  const id = identidade.data.id;
  if (id && String(id)===supervisao.data?.registro?.contaId) return geral;
  const c = catalogo.data?.valor;
  if (!c?.completo || !Array.isArray(c.vendedores)) throw falha();
  const config = regra.data?.registro || {};
  const vend = conta.data.vendedor_id;
  const vinculo = Object.hasOwn(config.vinculos || {},usuario) ? config.vinculos[usuario] : null;
  if (!vinculo && !vend) throw negar();
  const escopo = resolverEscopo({sub:usuario,perms:['orcamentos'],vend},c,
    {vinculos: vinculo ? {[usuario]:vinculo} : {}});
  const vendedor = escopo.vendedores[0];
  if (escopo.vendedores.length!==1 || !vendedor?.id || !normal(vendedor.nome) || escopo.nomes.length!==1) throw negar();
  return {tipo:'individual', vendedor:vendedor.nome.trim(), vendedorId:String(vendedor.id)};
}

export function escopoPublico(e:Escopo) {
  return e.tipo==='geral' ? geral : {tipo:'individual',vendedor:e.vendedor};
}

// O diário legado é indexado por nome. Se o mesmo nome abrange carteiras
// diferentes, o histórico não pode ser atribuído a somente uma delas.
export async function acessoAItensCobranca(sb:any,sessao:any) {
  const e = await escopoCobranca(sb,sessao);
  if (e.tipo==='geral') return {geral:true,permiteTitulo:(_id:unknown)=>true,permiteCliente:(_id:unknown)=>true};
  const {data,error} = await sb.from('painel_cache').select('chave,valor').in('chave',['ordens','recebiveis']);
  if (error || !Array.isArray(data)) throw falha();
  const {ordens,recebiveis} = Object.fromEntries(data.map((r:any)=>[r.chave,r.valor]));
  if (!Array.isArray(ordens)||!Array.isArray(recebiveis)) throw falha();
  const meus = recortarCobrancas({...e,ordens,recebiveis});
  const titulos = new Set(meus.recebiveis.map((t:any)=>String(t.id)));
  const minhas = new Set(meus.ordens.map((o:any)=>String(o.id)));
  const chaves = new Set(meus.ordens.map((o:any)=>'conferencia-baixa:'+o.numero));
  const negados = new Set<string>(["CLIENTE","CLIENTE NAO IDENTIFICADO"]), ids = new Map<string,string>(), docs = new Map<string,string>(), clientes = new Set<string>();
  const registrar = (item:any, permitido:boolean) => {
    const nome = normal(item.cliente).toUpperCase();
    if (!nome) return;
    const doc = String(item.cnpj||'').replace(/\D/g,'');
    if (!permitido || (doc && docs.has(nome) && docs.get(nome)!==doc)) negados.add(nome);
    if (doc) docs.set(nome,doc);
    const clienteId = String(item.clienteId||'');
    if (clienteId && ids.has(nome) && ids.get(nome)!==clienteId) negados.add(nome);
    if (clienteId) ids.set(nome,clienteId);
    if (permitido) clientes.add(nome);
  };
  for (const t of recebiveis) registrar(t,titulos.has(String(t.id)));
  for (const o of ordens) registrar(o,minhas.has(String(o.id)) ||
    (normal(o.tipo)==='parcial' && chaves.has('conferencia-baixa:'+o.numero)));
  return {
    geral:false,
    permiteTitulo:(id:unknown)=>titulos.has(String(id)) || chaves.has(String(id)),
    permiteCliente:(id:unknown)=>clientes.has(String(id)) && !negados.has(String(id)),
  };
}
