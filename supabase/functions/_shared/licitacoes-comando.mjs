import { dataAgendaValida, horaAgendaValida } from './licitacoes-agenda.mjs';
import { cnpjValido } from './relacionamento-comercial.mjs';

// O status legado continua alimentando o calendário. A etapa descreve o trabalho
// interno, nunca substitui comprovação de envio, homologação ou recebimento.
const etapas = {
  avaliar: ['analise', 'identificada', 'suspensa'],
  participar: ['aprovada', 'precificacao', 'preparada', 'credenciada'],
  enviada: ['enviada', 'disputa', 'resultado', 'classificada', 'adjudicada'],
  ganha: ['ganha', 'homologada', 'assinatura', 'contratada', 'execucao', 'recebida'],
  perdida: ['perdida'],
  fora: ['desistencia', 'cancelada'],
};
export function statusComando(etapa) {
  return Object.keys(etapas).find(status => etapas[status].includes(etapa)) || '';
}
export function etapaInicial(status) {
  return typeof status === 'string' && Object.hasOwn(etapas, status) ? etapas[status][0] : 'analise';
}

function falha(texto, status = 422) {
  throw Object.assign(new Error(texto), { status });
}
const campos = (nomes, validar) => Object.fromEntries(nomes.split(' ').map(k => [k, validar]));
const objeto = regras => (dados, campo) => {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) falha(campo + ' inválido.');
  const salvo = {};
  for (const [chave, valor] of Object.entries(dados)) {
    if (!Object.hasOwn(regras, chave)) falha('Campo não permitido em ' + campo + '. Atualize a página antes de tentar novamente.');
    salvo[chave] = regras[chave](valor, campo + '.' + chave);
  }
  return salvo;
};
const lista = (validar, max) => (valor, campo) => {
  if (!Array.isArray(valor) || valor.length > max) falha(campo + ' exige uma lista de até ' + max + ' itens.');
  return valor.map((v, i) => validar(v, campo + ' [' + (i + 1) + ']'));
};
const texto = (max, multiline = false) => (valor, campo) => {
  const bloqueado = multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/;
  if (typeof valor !== 'string' || valor.length > max || bloqueado.test(valor))
    falha(campo + ' exige texto válido de até ' + max + ' caracteres.');
  return valor.trim();
};
const curto = texto(200);
const longo = texto(2000, true);
const opcoes = (...aceitas) => (valor, campo) => {
  if (valor !== '' && !aceitas.includes(valor)) falha('Opção inválida em ' + campo + '.');
  return valor;
};
// Não interpretar vírgulas, strings, vazios ou booleanos como números. A forma
// decimal canônica evita arredondar indevidamente centavos ou preços pequenos.
const numero = (casas = 4, max = 1e11) => (valor, campo) => {
  if (valor === null) return null;
  if (!Number.isFinite(valor) || valor < 0 || valor > max || Number(valor.toFixed(casas)) !== valor)
    falha(campo + ' exige número de 0 a ' + max + (casas ? ' com até ' + casas + ' casas decimais.' : ', inteiro.'));
  return valor;
};
const decimal = numero();
const inteiro = numero(0);
const total = numero(2);
const percentual = numero(4, 100);
const data = (v, campo) => {
  if (v !== '' && !dataAgendaValida(v)) falha('Data inválida em ' + campo + '.');
  return v;
};
const instante = (v, campo) => {
  if (v !== '' && (typeof v !== 'string' || v.length !== 16 || v[10] !== 'T' ||
      !dataAgendaValida(v.slice(0, 10)) || !horaAgendaValida(v.slice(11))))
    falha(campo + ' exige data e hora de Brasília, no formato AAAA-MM-DDTHH:mm.');
  return v;
};
function url(valor, campo) {
  const s = texto(4096)(valor, campo);
  if (!s) return '';
  let u;
  try { u = new URL(s); } catch { falha('Link inválido em ' + campo + '.'); }
  const host = u.hostname.replace(/\.$/, '');
  if (!host.includes('.') || host.endsWith('.localhost') || host.endsWith('.local') ||
      host.startsWith('[') || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host))
    falha(campo + ' exige o domínio público da fonte.');
  const sensivel = /^(?:access_token|refresh_token|token|password|senha|authorization|api[_-]?key|signature|x-amz-signature|x-goog-signature)$/i;
  if (!/^https:\/\/[^/]/i.test(s) || /[\\\s]/.test(s) || u.protocol !== 'https:' || u.username || u.password ||
      [...u.searchParams.keys(), ...new URLSearchParams(u.hash.slice(1)).keys()].some(k => sensivel.test(k)))
    falha(campo + ' exige um endereço HTTPS sem credenciais ou tokens.');
  if (campo === 'comando.driveUrl' && !['drive.google.com', 'docs.google.com'].includes(u.host))
    falha('Indique um link do Google Drive ou Google Docs.');
  return s;
}
function documento(valor, campo) {
  const s = curto(valor, campo).toUpperCase();
  if (s && (!/^(?:[A-Z0-9]{12}\d{2}|[A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}\/[A-Z0-9]{4}-\d{2})$/.test(s) || !cnpjValido(s)))
    falha('Informe um CNPJ de vencedor válido ou deixe em branco. CPF não é aceito.');
  return s;
}

const preco = objeto({
  unidade: curto,
  ...campos('referencia lance material maoObra impressao embalagem acabamento instalacao frete deslocamento hospedagem alimentacao administrativo garantia', decimal),
  ...campos('tributos capitalMes margemMin margemAlvo', percentual),
  dias: inteiro,
  cenarios: lista(objeto({ quantidade: decimal, pecas: inteiro, viagens: inteiro }), 3),
});
const notas = campos('aderencia habilitacao logistica capacidade historico mercado', percentual);
const avaliacao = objeto({ ...notas, justificativa: longo });
const padraoPesos = { ...notas, margem: percentual };
function pesos(valor, campo) {
  const p = objeto(padraoPesos)(valor, campo);
  if (Object.keys(padraoPesos).some(k => p[k] == null) ||
      Object.values(p).reduce((s, n) => s + Math.round(n * 10000), 0) !== 1000000)
    falha('Preencha todos os pesos para que a soma seja 100%.');
  return p;
}
const ordem = objeto({
  id(v) {
    if (typeof v !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v))
      falha('Identificador de ordem inválido.');
    return v;
  },
  ...campos('numero osId osNumero pcpId notaFiscal', curto),
  pcpMes(v) {
    if (v !== '' && (typeof v !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(v))) falha('Mês do PCP inválido.');
    return v;
  },
  ...campos('solicitado executado faturado recebido custoReal', total),
  quantidade: decimal,
  ...campos('solicitadaEm entregaEm entregueEm faturadaEm vencimentoEm recebidaEm', data),
  observacoes: longo,
});

const estrutura = objeto({
  versao(v) { if (v !== 1) falha('Versão do comando inválida.'); return v; },
  etapa: curto,
  ...campos('processo item lote', texto(1000)),
  ...campos('codigoItem municipio uf espessura protocolo cadastroId contrato', curto),
  ...campos('produto material acabamento vencedor prazoPagamento', texto(1000)),
  ...campos('observacoes impedimento motivoPerda licao justificativaPreco distribuicao', longo),
  ...campos('instalacao loteCompleto', opcoes('sim', 'nao')),
  ...campos('quantidade distanciaKm precoVencedor precoOfertado totalPublicado', decimal),
  ...campos('propostaEm sessaoEm credenciamentoEm esclarecimentoEm impugnacaoEm recursoEm diligenciaEm retificacaoEm envioEm conferidoEm convocacaoEm', instante),
  ...campos('fonteEdital portalUrl driveUrl fonteResultado comprovanteUrl fontePreco', url),
  habilitacao: opcoes('pendente', 'apta', 'impedida'),
  ...campos('atestado exclusividade amostra visita garantiaExigida', opcoes('pendente', 'ok', 'dispensado', 'impede')),
  ...campos('diasEntrega colocacao', inteiro),
  ...campos('resultadoEm inicio fim dataBase habilitacaoConfirmadaEm', data),
  cnpjVencedor: documento,
  ...campos('valorVencedor valorAta', total),
  tipoContrato: opcoes('contrato', 'ata', 'empenho'),
  criterio: opcoes('unitario', 'lote', 'global', 'desconto', 'outro'),
  situacaoResultado: opcoes('preliminar', 'homologado', 'anulado'),
  coberturaLote: opcoes('pendente', 'ok', 'impede'),
  natureza: opcoes('disputa', 'credenciamento'),
  preco, avaliacao, pesos, ordens: lista(ordem, 300),
});

// Ausência de comando identifica o formulário antigo. Ele só muda a etapa se
// o status mudar de fato. Preserva preços, resultados e ordens já informados.
export function validarComando(dados, anterior, contexto) {
  const { status, statusAnterior, origemPesquisa, autor, em, acompanhamento } = contexto;
  const legado = dados === undefined;
  if (legado && (!anterior || status === statusAnterior)) return anterior;
  if (anterior && anterior.versao !== 1) falha('Atualize o painel antes de alterar esta versão da ficha.', 409);
  if (legado && !Object.hasOwn(etapas, status)) falha('Situação da licitação inválida.');
  if (!legado && acompanhamento !== undefined) {
    if (!acompanhamento || typeof acompanhamento !== 'object' || Array.isArray(acompanhamento)) falha('Acompanhamento inválido.');
    if (Object.hasOwn(acompanhamento, 'valorContratado')) total(acompanhamento.valorContratado, 'Valor contratado');
    if (Object.hasOwn(acompanhamento, 'prazoAcao')) data(acompanhamento.prazoAcao, 'Prazo da ação');
    if (Object.hasOwn(acompanhamento, 'checklist') && (!Array.isArray(acompanhamento.checklist) ||
        acompanhamento.checklist.some(c => !c || typeof c !== 'object' || Array.isArray(c))))
      falha('Checklist inválido. Recarregue a ficha antes de salvar.');
  }
  const novo = legado ? { ...anterior, etapa: etapaInicial(status) } : estrutura(dados, 'comando');
  if (novo.versao !== 1 || !statusComando(novo.etapa) || statusComando(novo.etapa) !== status)
    falha('A versão, etapa e situação da licitação devem ser compatíveis.');
  for (const k of ['processo', 'item', 'lote']) {
    const origem = origemPesquisa?.[k]?.trim();
    if (!origem) continue;
    if (novo[k] && novo[k] !== origem) falha('O campo ' + k + ' está vinculado à pesquisa original e não pode ser alterado.');
    delete novo[k]; // a origem já mantém a identificação canônica
  }
  if (!legado) {
    const atuais = new Set((anterior?.ordens || []).map(o => o.id));
    if (atuais.size && !Object.hasOwn(novo, 'ordens')) falha('Recarregue as ordens existentes antes de salvar.', 409);
    const ids = new Set((novo.ordens || []).map(o => o.id));
    if (ids.has(undefined) || ids.size !== (novo.ordens || []).length)
      falha('Toda ordem deve ter um identificador único.');
    if ([...atuais].some(id => !ids.has(id)) && [...ids].some(id => !atuais.has(id)))
      falha('O identificador da ordem não pode mudar. Salve a remoção antes de incluir outra ordem.');
  }

  const de = anterior?.etapa || (Object.hasOwn(etapas, statusAnterior) ? etapaInicial(statusAnterior) : '');
  const historico = anterior?.historico || [];
  if (!Array.isArray(historico)) falha('Histórico incompatível. Releia a ficha antes de alterar.', 409);
  novo.historico = de === novo.etapa ? historico : [...historico, { em, autor, de, para: novo.etapa }];
  if (new TextEncoder().encode(JSON.stringify(novo)).length > 512 * 1024)
    falha('A ficha supera o limite de 512 KB. Reduza os textos antes de salvar.', 413);
  return novo;
}
