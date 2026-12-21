// Negar em caso de falha, revogação ou divergência, inclusive na segunda
// conferência antes da resposta.
export const negar = () => { throw Object.assign(Error('Sem acesso'), { acessoNegado: true }); };
export function exigir(condicao) {
  if (!condicao) throw Error('Fonte incompleta');
}
export const texto = v => typeof v === 'string' && v.trim().length <= 200 ? v.trim() : '';
export const normal = v => texto(v).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');
export const hoje = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
export const dia = v => typeof v === 'string' && /^20\d{2}-\d\d-\d\d$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v ? v : null;
export function empresa(v) {
  const nome = normal(v);
  if (['impresilk','impresilk comunicacao visual','impresilk comunicacao visual ltda','impresilk c. v. ltda'].includes(nome)) return 'impresilk';
  if (['universo','universo comunicacao visual','universo comunicacao visual ltda','universo c. v ltda','universo c. v. ltda'].includes(nome)) return 'universo';
  return null;
}
export const inclui = (recorte, nome) => !!nome && (recorte === 'todas' || nome === recorte);
export async function ler(consulta) {
  const {data, error} = await consulta;
  exigir(!error);
  return data;
}

export async function conferirVigencia(sb, sessao) {
  const revogado = await ler(sb.rpc('acesso_revogado', {
    p_sistema:'painel',p_sub:sessao.sub,p_papel:String(sessao.papel || ''),
  }));
  if (revogado !== false || sessao.exp <= Date.now()/1000) negar();
}

export function ehDirecaoTitular(sessao, usuarioDirecao) {
  return Boolean(usuarioDirecao) && sessao?.master === true && sessao.sub === usuarioDirecao;
}

export async function autorizar(sb, sessao, usuarioDirecao) {
  const usuario = texto(sessao?.sub);
  const titular = ehDirecaoTitular(sessao, usuarioDirecao);
  if (!usuario || usuario !== sessao.sub || !Number.isFinite(sessao.exp) || sessao.exp <= Date.now()/1000 ||
      sessao.trocarSenha || (sessao.sis && sessao.sis !== 'painel') ||
      (!titular && (!Array.isArray(sessao.perms) || !sessao.perms.includes('financeiro')))) negar();
  const [, conta, painel] = await Promise.all([
    conferirVigencia(sb,sessao),
    ler(sb.from('acesso_conta').select('id,ativo,tipo,trocar_senha,colaborador_id,valido_ate')
      .eq('usuario', usuario).maybeSingle()),
    titular ? null : ler(sb.from('painel_contas').select('permissoes').eq('usuario', usuario).maybeSingle()),
  ]);
  if (!conta?.id || conta.ativo !== true || conta.trocar_senha !== false ||
      conta.tipo !== 'pessoa' || (!titular && !texto(conta.colaborador_id)) ||
      (conta.valido_ate != null && (!dia(conta.valido_ate) || conta.valido_ate < hoje()))) negar();
  const ficha = (colecao, id, campos) => ler(sb.from('registros').select('id,' + campos)
    .eq('colecao',colecao).eq('apagado',false).eq('id',id).maybeSingle());
  const [papel, rh] = await Promise.all([
    ler(sb.from('acesso_papel').select('ativo,login,permissoes').eq('conta_id',conta.id)
      .eq('sistema','painel').maybeSingle()),
    titular ? null : ficha('colaboradores', conta.colaborador_id,
      'area:registro->>areaId,cargo:registro->>cargoId,situacao:registro->>statusId,saida:registro->>dataDesligamento,empresa:registro->>empresa'),
  ]);
  if (papel?.ativo !== true || (papel.login && papel.login !== usuario)) negar();
  // A autorização integral pertence ao titular validado no servidor. Para a
  // equipe, a concessão continua nominal nas três origens.
  const possui = id => titular || [sessao.perms,painel?.permissoes,papel.permissoes]
    .every(lista => Array.isArray(lista) && lista.includes(id));
  if (!possui('financeiro')) negar();
  // A Direção pode delegar consulta a uma conta específica. A autorização
  // privada fica vinculada ao ID da conta central, com escopo de consulta.
  const delegacao = titular ? null : await ler(sb.from('painel_registros').select('registro')
    .eq('colecao','financeiro_delegacoes').eq('id',String(conta.id)).maybeSingle());
  const consultaDelegada = delegacao?.registro?.ativo === true;
  if (!titular) await conferirVinculoRh(sb, ficha, conta.colaborador_id, rh, consultaDelegada);
  return {
    contaId:conta.id, fichaId:conta.colaborador_id,
    acesso:{ usuario, pessoas:!consultaDelegada && possui('financeiro-pessoas'),
      fiscal:!consultaDelegada && possui('financeiro-fiscal'),
      conferencia:possui('financeiro-conferencia'), exportar:!consultaDelegada && possui('financeiro-exportar'),
      documentos:!consultaDelegada && (possui('financeiro-documentos') || possui('documentos')),
      bancos:!consultaDelegada && possui('bancos') },
  };
}

async function conferirVinculoRh(sb, ficha, colaboradorId, rh, consultaDelegada) {
  if (!texto(rh?.area) || !texto(rh?.situacao) || ['inativo','abandono'].includes(rh.situacao) ||
      rh.saida || !empresa(rh.empresa)) negar();
  const [area, status, versao] = await Promise.all([
    consultaDelegada ? null : ficha('areas', rh.area, 'nome:registro->>nome'),
    ficha('status', rh.situacao, 'ativo:registro->>contaComoAtivo'),
    consultaDelegada ? null : ler(sb.from('painel_organograma_versoes').select('versao,documento')
      .order('versao',{ascending:false}).limit(1).maybeSingle()),
  ]);
  if (String(status?.ativo) !== 'true') negar();
  if (consultaDelegada) return;
  const mapa = versao?.documento;
  if (mapa?.schema !== 1 || !Array.isArray(mapa.setores) ||
      !Array.isArray(mapa.pessoas) || !Array.isArray(mapa.fora) || mapa.fora.includes(colaboradorId)) negar();
  const setores = mapa.setores.filter(s=>s?.id==='financeiro');
  const membros = mapa.pessoas.filter(p=>p?.id===colaboradorId);
  if (setores.length !== 1 || setores[0].ativo !== true ||
      !['financeiro','financeiro e rh'].includes(normal(setores[0].nome)) ||
      membros.length !== 1 || membros[0].setorId !== 'financeiro' || membros[0].ausente !== false) negar();
  // A área administrativa reúne várias equipes. O setor misto sozinho
  // também não identifica o Financeiro. Exigir cargo do catálogo vinculado.
  if (normal(area?.nome) === 'gestao') {
    if (!texto(rh.cargo)) negar();
    const cargo = await ficha('cargos',rh.cargo,'nome:registro->>nome,area:registro->>areaId');
    if (cargo?.area !== rh.area || !['assistente financeiro','analista financeiro','auxiliar financeiro',
      'coordenador financeiro','gerente financeiro'].includes(normal(cargo.nome))) negar();
  } else if (normal(area?.nome) !== 'financeiro') negar();
}
