// O CNPJ identifica o emissor somente durante a carga. O restante do painel
// recebe a chave da empresa e os totais mensais, sem documentos individuais.
const empresas = ['impresilk', 'universo'];
const campos = [
  'nfe', 'nfse', 'revenda', 'producao', 'servicos', 'outras', 'retencoes',
  'canceladas', 'canceladasNfe', 'canceladasNfse', 'excluidas', 'revisar', 'competencia',
];
const zerado = () => Object.fromEntries(campos.map(campo => [campo, 0]));
const chave = (empresa, mes) => empresa + '/' + mes;
const estrutura = (obj, nomes) =>
  obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === nomes.length && nomes.every(nome => Object.hasOwn(obj, nome));
const cnpjValido = valor => typeof valor === 'string' && /^[0-9]{14}$/.test(valor);
const mesValido = mes => typeof mes === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(mes);

function dataValida(dia) {
  if (typeof dia !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(dia)) return false;
  const data = new Date(dia + 'T00:00:00Z');
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === dia;
}

const valorNfe = d => d.revenda + d.producao + d.outras;

function dadosValidos(d) {
  if (!estrutura(d, campos) || campos.some(k => !Number.isSafeInteger(d[k]) || d[k] < 0))
    return false;
  const notas = d.nfe + d.nfse;
  const mercadorias = valorNfe(d);
  return Number.isSafeInteger(notas + d.excluidas + d.canceladas) &&
    Number.isSafeInteger(mercadorias + d.servicos) &&
    d.canceladasNfe + d.canceladasNfse === d.canceladas &&
    d.competencia <= notas && d.revisar <= notas &&
    (d.nfe > 0 || mercadorias === 0) && (d.nfse > 0 || d.servicos === 0) &&
    (notas > 0 || d.retencoes === 0);
}

// Rejeita também retorno incompleto do banco. Nunca repassa colunas adicionais.
export function mesPublico({ empresa, mes, dados, ate, atualizado_em }) {
  if (!empresas.includes(empresa) || !mesValido(mes) || !dataValida(ate) ||
      !ate.startsWith(mes) || !dadosValidos(dados) ||
      typeof atualizado_em !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(atualizado_em) ||
      !Number.isFinite(Date.parse(atualizado_em)))
    throw Error('Mês indisponível');
  return { empresa, mes, dados, ate, atualizado_em };
}

export class CargaInvalida extends Error {}
function exigir(ok) {
  if (!ok) throw new CargaInvalida('Carga fiscal inválida ou incompleta.');
}

function identificar(emitentes) {
  if (!Array.isArray(emitentes) || emitentes.length !== empresas.length)
    throw Error('Cadastro indisponível');
  const mapa = new Map(emitentes.map(e => [e.cnpj, e.empresa]));
  if (mapa.size !== empresas.length || !emitentes.every(e => cnpjValido(e.cnpj)) ||
      !empresas.every(nome => emitentes.some(e => e.empresa === nome)))
    throw Error('Cadastro inconsistente');
  return mapa;
}

export function montarMeses(body, emitentes, anteriores, hoje) {
  exigir(estrutura(body, ['desde', 'ate', 'linhas']));
  const { desde, ate, linhas } = body;
  exigir(dataValida(hoje) && dataValida(desde) && dataValida(ate) &&
    desde.endsWith('-01') && desde <= ate && ate <= hoje);
  exigir(Array.isArray(linhas) && linhas.length > 0);
  const inicio = desde.slice(0, 7), fim = ate.slice(0, 7);
  const mapa = identificar(emitentes);
  const recebidos = new Map();
  for (const linha of linhas) {
    exigir(estrutura(linha, ['cnpj', 'mes', 'dados']));
    const { cnpj, mes, dados } = linha;
    exigir(cnpjValido(cnpj) && mapa.has(cnpj) && mesValido(mes) && mes >= inicio && mes <= fim);
    const id = chave(mapa.get(cnpj), mes);
    exigir(!recebidos.has(id) && dadosValidos(dados) &&
      dados.nfe + dados.nfse + dados.canceladas + dados.excluidas > 0);
    recebidos.set(id, dados);
  }
  exigir(linhas.some(({ dados }) => dados.nfe > 0 || dados.nfse > 0));

  const salvos = new Map();
  for (const anterior of anteriores) {
    const { empresa, mes, dados, ate: limite } = anterior;
    const id = chave(empresa, mes);
    if (!empresas.includes(empresa) || !mesValido(mes) || !dataValida(limite) ||
        !limite.startsWith(mes) || !dadosValidos(dados) || salvos.has(id))
      throw Error('Histórico inconsistente');
    salvos.set(id, anterior);
  }

  // Uma carga histórica não toca os meses posteriores. A data de corte de
  // cada mês fechado é o último dia real daquele mês, inclusive em ano bissexto.
  const resultado = [];
  const cursor = new Date(desde + 'T00:00:00Z');
  while (cursor.toISOString().slice(0, 7) <= fim) {
    const mes = cursor.toISOString().slice(0, 7);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    const limite = mes === fim ? ate : new Date(cursor.getTime() - 86400000).toISOString().slice(0, 10);
    for (const empresa of empresas) {
      const id = chave(empresa, mes);
      const dados = recebidos.get(id) ?? zerado();
      const salvo = salvos.get(id);
      if (salvo) {
        exigir(salvo.ate <= limite);
        // Só novos cancelamentos da própria fonte podem explicar o zeramento.
        const antes = salvo.dados;
        exigir(!(antes.canceladas || antes.excluidas) || recebidos.has(id));
        if (antes.nfe > 0 && (dados.nfe === 0 || (valorNfe(antes) > 0 && valorNfe(dados) === 0)))
          exigir(dados.canceladasNfe >= antes.canceladasNfe + antes.nfe);
        if (antes.nfse > 0 && (dados.nfse === 0 || (antes.servicos > 0 && dados.servicos === 0)))
          exigir(dados.canceladasNfse >= antes.canceladasNfse + antes.nfse);
      }
      resultado.push({ empresa, mes, ate: limite, dados });
    }
  }
  return resultado;
}
