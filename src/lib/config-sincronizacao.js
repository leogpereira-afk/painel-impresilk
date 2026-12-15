// Sincronização por sessão: não apresenta uma edição local como gravação feita.
const copiar = (v) => structuredClone(v);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// No JSONB a ordem das propriedades pode mudar. A ordem das listas continua importante.
function mesmoValor(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  return Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(k => Object.hasOwn(b, k) && mesmoValor(a[k], b[k]));
}
function gravado(patch, banco) {
  if (!banco || typeof banco !== 'object' || Array.isArray(banco)) return false;
  return Object.entries(patch).every(([k,v]) => k === 'parametros'
    ? Object.entries(v).every(([campo, valor]) => mesmoValor(valor, banco.parametros?.[campo]))
    : Object.hasOwn(banco, k) && mesmoValor(v, banco[k]));
}
export async function confirmarGravacao(patch, enviar, reler) {
  let resposta;
  try {
    resposta = await enviar();
  } catch (erro) {
    if (erro?.status !== 409) throw erro;
    // A tentativa anterior pode ter gravado e perdido apenas a resposta.
    // Não substitui a versão de outra pessoa nem faz mais uma escrita.
    const valor = await reler();
    if (!gravado(patch, valor)) throw erro;
    return {ok: true, valor};
  }
  if (resposta?.ok !== true || !gravado(patch, resposta.valor)) {
    throw new Error('O servidor não confirmou os campos enviados. A edição continua nesta tela.');
  }
  return resposta;
}
export function diferencaConfig(antes, depois) {
  const patch = {};
  for (const chave of new Set([...Object.keys(antes || {}), ...Object.keys(depois || {})])) {
    if (chave === 'parametros') {
      const campos = {};
      for (const k of new Set([...Object.keys(antes?.parametros || {}), ...Object.keys(depois?.parametros || {})])) {
        if (!igual(antes?.parametros?.[k], depois?.parametros?.[k])) campos[k] = depois?.parametros?.[k] ?? null;
      }
      if (Object.keys(campos).length) patch.parametros = campos;
    } else if (!igual(antes?.[chave], depois?.[chave])) patch[chave] = depois?.[chave] ?? null;
  }
  return patch;
}
const aplicar = (base, patch) => ({ ...base, ...patch, parametros: { ...base?.parametros, ...patch?.parametros } });
export function criarSincronizacao({ salvar, aoMudar, normalizar = v => v }) {
  let geracao = 0, revisao = 0, config = null, confirmado = null, banco = null, status = 'carregando', erro = '', enviando = false;
  let confirmadoEm = null, pendenteDesde = null, duracaoMs = null, conflito = false;
  function zerarTempos() {
    confirmadoEm = pendenteDesde = duracaoMs = null;
    conflito = false;
  }
  const estado = () => ({ config: copiar(config), status, erro, confirmadoEm, pendenteDesde, duracaoMs, conflito });
  const avisar = () => aoMudar(estado());
  return {
    estado,
    limpar() { zerarTempos(); geracao++; revisao = 0; config = confirmado = banco = null; status = 'carregando'; erro = ''; enviando = false; avisar(); },
    carregar(valor, original = valor) { zerarTempos(); config = copiar(valor); confirmado = copiar(valor); banco = copiar(original); status = 'salvo'; erro = ''; avisar(); },
    alterar(fn) {
      if (!confirmado) throw new Error('Aguarde carregar as configurações antes de editar.');
      config = fn(copiar(config)); pendenteDesde ??= Date.now(); conflito = false; revisao++; status = 'pendente'; erro = ''; avisar();
    },
    async salvar() {
      if (!confirmado || enviando) return;
      const epoch = geracao;
      enviando = true;
      try {
        do {
          const patch = diferencaConfig(confirmado, config);
          if (!Object.keys(patch).length) { pendenteDesde = null; status = 'salvo'; avisar(); break; }
          const envio = copiar(config), rev = revisao;
          const inicio = Date.now();
          conflito = false;
          status = 'salvando'; erro = ''; avisar();
          const resposta = await salvar(patch, copiar(banco));
          if (epoch !== geracao) return;
          if (!resposta?.valor) throw new Error('O servidor não confirmou a configuração.');
          confirmadoEm = Date.now();
          duracaoMs = Math.max(0, confirmadoEm - inicio);
          if (rev === revisao) pendenteDesde = null;
          banco = copiar(resposta.valor);
          confirmado = normalizar(banco);
          config = rev === revisao ? copiar(confirmado) : aplicar(confirmado, diferencaConfig(envio, config));
          status = rev === revisao ? 'salvo' : 'pendente'; avisar();
        } while (status === 'pendente');
      } catch (e) {
        if (epoch !== geracao) return;
        conflito = e.status === 409;
        status = 'erro'; erro = e.message || 'Não foi possível salvar.'; avisar();
      } finally { if (epoch === geracao) enviando = false; }
    },
  };
}
