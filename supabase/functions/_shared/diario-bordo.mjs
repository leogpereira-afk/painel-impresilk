import {ErroVirada, idValido} from './virada.mjs';

const fail = (mensagem, status = 422) => { throw new ErroVirada(mensagem, status); };
function texto(valor, limite, obrigatorio = false) {
  if (typeof valor !== 'string' || valor.trim().length > limite || (obrigatorio && !valor.trim())) fail('Revise os textos da rotina.');
  return valor.trim();
}
function validarRotina(raw) {
  const v = raw || {};
  if (!Array.isArray(v.rows) || v.rows.length < 1) fail('Informe os horários da semana.');
  if (![0, 1, 2].includes(v.pic)) fail('Cena inválida.');
  const padrao = /^([01]\d|2[0-3])h([0-5]\d)–([01]\d|2[0-3])h([0-5]\d)$/;
  let fimAnterior = 0;
  if (v.rows.length > 24) fail('O limite é de 24 horários.');
  const rows = v.rows.map(linha => {
    if (!Array.isArray(linha) || linha.length !== 2) fail('Faixa de horário inválida.');
    const [horario, dias] = linha;
    const partes = typeof horario === 'string' && horario.match(padrao);
    if (!partes || !Array.isArray(dias) || dias.length !== 5) fail('Informe um horário e os cinco dias úteis.');
    const inicio = Number(partes[1]) * 60 + Number(partes[2]);
    const fim = Number(partes[3]) * 60 + Number(partes[4]);
    if (inicio < fimAnterior || fim <= inicio) fail('Confira a ordem e os limites dos horários.');
    fimAnterior = fim;
    return [horario, dias.map(dia => texto(dia, 400) || 'Sem atividade programada.')];
  });
  return { role: texto(v.role, 180, true), agenda: texto(v.agenda, 600, true), system: texto(v.system, 600, true), pic: v.pic, rows };
}


export function verDiario(ciclo, ator) {
  const todos = ciclo?.diarioBordo || [];
  const pessoas = todos.filter(p => ator.direcao || (ator.rhId && p.rhId === ator.rhId));
  return {ok:true, idCiclo:ciclo?.id ?? null, versao:ciclo?.versao ?? 0, direcao:ator.direcao, pessoas};
}

export function alterarDiario(ciclo, ator, pedido, cadastros, uuid = () => crypto.randomUUID()) {
  if (!ator.direcao) fail('Somente a direção pode editar os painéis.', 403);
  if (!ciclo) fail('Configure o ciclo de liderança antes de criar o primeiro painel.', 409);
  if (pedido.idCiclo !== ciclo.id || pedido.versao !== ciclo.versao) fail('A equipe mudou. Atualize os dados antes de salvar.', 409);
  const perfis = ciclo.diarioBordo || [];
  const anterior = pedido.id ? perfis.find(p => p.id === pedido.id) : null;
  if (pedido.id && (!idValido(pedido.id) || !anterior)) fail('Perfil não encontrado.', 404);
  if (!anterior && perfis.length >= 120) fail('O limite do ciclo é de 120 pessoas.');
  const rhId = pedido.rhId || null;
  if (rhId && (typeof rhId !== 'string' || rhId.length > 200)) fail('Vínculo inválido.');
  if (anterior?.rhId && rhId !== anterior.rhId) fail('Este diário já tem um titular. Confira o cadastro.');
  if (rhId && rhId !== anterior?.rhId && !cadastros.some(p => p.id === rhId)) fail('Selecione um cadastro ativo do RH.');
  if (rhId && perfis.some(p => p.id !== anterior?.id && p.rhId === rhId)) fail('Essa pessoa já tem um painel.', 409);
  const nome = texto(pedido.nome, 130, true), rotina = validarRotina(pedido.rotina);
  const novo = {id: anterior?.id || uuid(), nome, rhId, rotina};
  const em = new Date().toISOString();
  return {...ciclo, versao:ciclo.versao+1, atualizadoEm:em,
    diarioBordo:anterior ? perfis.map(p => p.id === anterior.id ? novo : p) : [...perfis, novo],
    historico:[...(ciclo.historico || []), {id:uuid(), acao:anterior?'editou_diario':'incluiu_diario', contexto:novo.id, em, autor:{rhId:ator.rhId || null}}]};
}
