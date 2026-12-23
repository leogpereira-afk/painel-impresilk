import { API } from '../lib/api.js';
import { comCracha, getToken, mensagemDoStatus } from '../lib/sessao.js';
import { leituraComPrazo } from './leituraComPrazo.js';

export async function consultarPcpComercial(body, signal) {
  const leitura = ['listar','detalhe','retrabalhos','pessoas','metricas','fotos','foto'].includes(body?.action);
  if (!leitura && !['observar','mover','atribuir','aprovacao','anexar'].includes(body?.action)) {
    throw Object.assign(new Error('Comando de PCP inválido.'), { status:400 });
  }
  async function enviar(sinal) {
    const resposta = await comCracha(`${API}/painel-pcp-comercial`, {
      method:'POST', cache:'no-store', signal:sinal,
      headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify(body),
    });
    const dados = await resposta.json().catch(()=>null);
    if (!resposta.ok || dados?.erro || dados?.ok === false) {
      const aviso = dados?.erro || mensagemDoStatus(resposta.status);
      throw Object.assign(new Error(aviso), { status:resposta.ok ? 502 : resposta.status });
    }
    const valida = body.action==='fotos'?Array.isArray(dados?.fotos)&&dados.fotos.every(f=>typeof f?.id==='string'&&f.id)
      : body.action==='foto'?dados?.foto?.id===body.fotoId&&dados?.foto?.imagem?.startsWith('data:image/jpeg;base64,')
      : body.action==='anexar'?dados?.ok===true&&!!body.fotoId&&dados?.id===body.fotoId
      : body.action === 'pessoas'
      ? Array.isArray(dados?.pessoas) && dados.pessoas.every(p=>typeof p?.id==='string'&&p.id&&p.nome)
      : body.action === 'listar' || body.action === 'metricas'
      ? Array.isArray(dados?.ordens) && dados.ordens.every(o=>o?.id != null && typeof o.etapa === 'string')
        && (body.action==='listar'||(Number.isFinite(Date.parse(dados.consultadoEm))&&dados.ordens.every(o=>Array.isArray(o.passagens))))
      : body.action === 'retrabalhos'
      ? Number.isFinite(Date.parse(dados?.consultadoEm)) && Array.isArray(dados?.ocorrencias)
        && dados.ocorrencias.every(o=>o?.id != null && typeof o.emRetrabalho === 'boolean')
      : dados?.ordem?.id != null && String(dados.ordem.id) === String(body.id) &&
        Array.isArray(dados.observacoes) && Array.isArray(dados.movimentacoes);
    if (!valida) {
      const aviso = leitura ? 'Resposta incompleta do PCP. Atualize para conferir.'
        : 'Não foi possível confirmar a gravação. Confira a O.S. antes de repetir.';
      throw Object.assign(new Error(aviso), { status:502 });
    }
    return dados;
  }
  // A sessão pode mudar em outra aba durante a consulta ou a gravação.
  const sessao = getToken();
  function validarSessao() {
    if (sessao !== getToken()) {
      throw Object.assign(new Error('A sessão mudou. Abra o PCP novamente.'), { status:401 });
    }
  }
  try {
    // Uma gravação pode ser aceita mesmo se a resposta se perder.
    return await (leitura ? leituraComPrazo(enviar, { signal }) : enviar(signal));
  } finally {
    validarSessao();
  }
}
