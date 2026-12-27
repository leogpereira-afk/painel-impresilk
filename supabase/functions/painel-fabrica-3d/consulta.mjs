// Versão fixa e consulta privada individual. A URL não leva identificadores.
export async function titularAtivo(sb, sessao, titular) {
  if (!titular || sessao?.master !== true || sessao.sub !== titular || sessao.trocarSenha ||
      !Number.isFinite(sessao.exp) || sessao.exp <= Date.now()/1000 ||
      (sessao.sis && sessao.sis !== 'painel')) return false;
  const [revogacao, conta] = await Promise.all([
    sb.rpc('acesso_revogado', {p_sistema:'painel', p_sub:sessao.sub, p_papel:String(sessao.papel || '')}),
    sb.from('acesso_conta').select('id,ativo,tipo,trocar_senha,valido_ate')
      .eq('usuario', titular).maybeSingle()
  ]);
  if (revogacao.error || conta.error) throw Error('Validação indisponível');
  const c = conta.data;
  if (revogacao.data !== false || !c?.id || c.ativo !== true || c.tipo !== 'pessoa' || c.trocar_senha !== false)
    return false;
  if (c.valido_ate != null) {
    const hoje = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'}).format(new Date());
    if (!/^20\d\d-\d\d-\d\d$/.test(c.valido_ate) || c.valido_ate < hoje) return false;
  }
  const papel = await sb.from('acesso_papel').select('ativo,login')
    .eq('conta_id', c.id).eq('sistema','painel').maybeSingle();
  if (papel.error) throw Error('Acesso indisponível');
  return papel.data?.ativo === true && (!papel.data.login || papel.data.login === titular)
    && sessao.exp > Date.now()/1000;
}

export async function atenderFabrica(req, { autenticar, autorizado, obter, versao, perfil }) {
  const origem = 'https://leogpereira-afk.github.io';
  const headers = {
    'Cache-Control':'private, no-store, max-age=0',
    'Vary':'Origin, Authorization',
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; sandbox",
    'Access-Control-Allow-Methods':'GET, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, content-type, x-ficha-rh',
  };
  const erro = (status, mensagem) => Response.json({erro:mensagem,...(status===401 ? {semSessao:true} : {})},{headers,status});
  if (req.headers.has('origin')) {
    if (req.headers.get('origin') !== origem) return erro(403,'Origem não permitida.');
    headers['Access-Control-Allow-Origin'] = origem;
  }
  if (req.method === 'OPTIONS') return new Response(null,{headers,status:204});
  if (req.method !== 'GET') return erro(405,'Método não permitido.');
  try {
    const sessao = req.headers.has('x-token') ? null : await autenticar(req);
    if (!sessao?.sub || !Number.isFinite(sessao.exp) || sessao.exp <= Date.now()/1000)
      return erro(401,'Entre no Painel para abrir a Fábrica 3D.');
    if (!await autorizado(sessao)) return erro(403,'Acesso restrito à Direção.');
    if (req.headers.has('x-ficha-rh')) {
      const chave=req.headers.get('x-ficha-rh');
      if (!/^[a-f0-9]{24}$/.test(chave)||!perfil) return erro(403,'Ficha indisponível.');
      headers.Vary+=', x-ficha-rh';
      const ficha=await perfil(sessao,chave);
      if (!ficha||!await autorizado(sessao)) return erro(403,'Acesso restrito à administração do RH.');
      return Response.json(ficha,{headers});
    }
    const pacote = await obter();
    if (pacote?.size !== versao.bytes) throw Error('Pacote incompleto');
    const dados = await pacote.arrayBuffer();
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',dados)),
      n=>n.toString(16).padStart(2,'0')).join('');
    if (sha !== versao.sha) throw Error('Versão inválida');
    if (!await autorizado(sessao)) return erro(403,'Acesso indisponível.');
    return new Response(dados,{headers:{...headers,
      'Content-Type':'application/octet-stream',
      'Content-Disposition':'attachment; filename="fabrica.gz"',
    }});
  } catch {
    return erro(503,'Não foi possível carregar a Fábrica 3D.');
  }
}
