import { cnpjLimpo } from './licitacoes-industrias.mjs';
import { cnpjValido } from './calc/pix.js';
import { escolherSeparador, normalizarNome, separarRegistros, textoDoArquivo } from './calc/marketing-csv.js';

const MIB = 1024 * 1024;
const texto = v => String(v ?? '').trim();
export const novoId = () => crypto.randomUUID();
const colunas = {
  nome: ['nome', 'empresa', 'razao social', 'industria', 'nome fantasia'],
  cnpj: ['cnpj', 'cnpj da unidade'],
  clienteId: ['id cliente', 'id do cliente', 'id mubisys', 'clienteid', 'cliente id'],
  unidade: ['unidade', 'filial', 'matriz ou filial'],
  cidade: ['cidade', 'municipio'], uf: ['uf', 'estado'],
  segmento: ['segmento', 'ramo'], responsavel: ['responsavel', 'vendedor'],
  contato: ['contato', 'nome do contato'], cargo: ['cargo'], area: ['area', 'setor'],
  telefone: ['telefone', 'fone'], whatsapp: ['whatsapp', 'celular'], email: ['email', 'e-mail'],
  proximaAcao: ['proxima acao'], produto: ['produto de interesse', 'produto', 'oportunidade'],
};
const aliases = new Map(Object.entries(colunas).flatMap(([campo, nomes]) => nomes.map(n => [n, campo])));
export const modeloCsvIndustrias = 'Nome;CNPJ;ID cliente;Unidade;Cidade;UF;Segmento;Responsável;Contato;Cargo;Setor;Telefone;WhatsApp;E-mail;Próxima ação;Produto de interesse\r\n';

function linhaPlanilha({ linha, celulas }, campos, atualizadoEm) {
  const d = {};
  campos.forEach((campo, i) => { if (campo) d[campo] = texto(celulas[i]); });
  const { nome, clienteId, unidade, cidade, segmento, responsavel, proximaAcao } = d;
  const cnpj = cnpjLimpo(d.cnpj);
  const registro = { id: novoId(), nome, cnpj, clienteId, unidade, cidade, uf: d.uf?.toUpperCase(),
    segmento, responsavel, proximaAcao, origem: 'Planilha', atualizadoEm, status: 'andamento',
    contatos: [], produtos: [] };
  const falha = erro => ({ registro, linha, erro });
  if (celulas.length !== campos.length) return falha('Quantidade de colunas diferente do cabeçalho.');
  if (Object.values(d).some(v => v.length > 250 || /[\u202a-\u202e\u2066-\u2069]/u.test(v))) return falha('Campo muito longo ou com caracteres de controle.');
  if (Object.entries(d).some(([k, v]) => /^[=+@-]/.test(v) && !(['telefone', 'whatsapp'].includes(k) && /^\+[\d\s().-]+$/.test(v)))) return falha('Substitua fórmulas por texto ou valores.');
  if (!nome) return falha('Informe o nome da indústria.');
  if (!cnpj && !clienteId) return falha('Falta CNPJ ou ID do cliente.');
  if (cnpj && !cnpjValido(cnpj)) return falha('Confira o CNPJ completo e seus dígitos.');
  if (clienteId && !/^[a-z0-9_-]{1,64}$/i.test(clienteId)) return falha('ID do cliente inválido.');
  if (d.uf && !/^[a-z]{2}$/i.test(d.uf)) return falha('Use duas letras para a UF.');
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return falha('E-mail inválido.');
  if (d.area) registro.setores = [d.area];
  if (d.contato || d.email || d.telefone || d.whatsapp) registro.contatos.push({
    id: novoId(), nome: d.contato || '', cargo: d.cargo, area: d.area,
    telefone: d.telefone, whatsapp: d.whatsapp, email: d.email,
  });
  if (d.produto) registro.produtos.push({ id: novoId(), nome: d.produto, setor: d.area, estado: 'oportunidade', origem: 'Planilha' });
  return { registro, linha };
}

// A planilha não é enviada. Confira o diretório do ZIP antes de descompactar
// para limitar o volume de XML e recusar arquivos protegidos ou com macros.
function validarXlsx(buffer) {
  const v = new DataView(buffer);
  const invalido = () => { throw Error('Escolha um XLSX íntegro, sem senha nem macros e com até 16 MB descompactados.'); };
  if (buffer.byteLength < 22 || v.getUint32(0, true) !== 0x04034b50) invalido();
  let fim = buffer.byteLength - 22;
  while (fim >= Math.max(0, buffer.byteLength - 65557) && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < Math.max(0, buffer.byteLength - 65557) || v.getUint32(fim + 4, true)) invalido();
  const entradas = v.getUint16(fim + 10, true);
  if (!entradas || entradas > 1000) invalido();
  let pos = v.getUint32(fim + 16, true), total = 0;
  for (let i = 0; i < entradas; i++) {
    if (pos + 46 > fim || v.getUint32(pos, true) !== 0x02014b50 || v.getUint16(pos + 8, true) & 1) invalido();
    const tamanho = v.getUint16(pos + 28, true);
    total += v.getUint32(pos + 24, true);
    if (pos + 46 + tamanho > fim || total > 16 * MIB) invalido();
    const caminho = new TextDecoder().decode(new Uint8Array(buffer, pos + 46, tamanho));
    if (/vbaProject\.bin|\.\.\//i.test(caminho)) invalido();
    pos += 46 + tamanho + v.getUint16(pos + 30, true) + v.getUint16(pos + 32, true);
  }
  if (pos !== fim) invalido();
}

export async function lerPlanilhaIndustrias(arquivo) {
  if (!/\.(csv|xlsx)$/i.test(arquivo?.name || '') || !Number.isFinite(arquivo.size) || arquivo.size <= 0 || arquivo.size > 2 * MIB)
    throw Error('Escolha um CSV ou XLSX de até 2 MB.');
  const buffer = await arquivo.arrayBuffer();
  let registros;
  if (/\.csv$/i.test(arquivo.name)) {
    const csv = textoDoArquivo(buffer).replace(/\r\n?/g, '\n').trimStart();
    if (csv.includes('\0') || csv.split('\n', 2100).length === 2100) throw Error('Salve como CSV UTF-8 com até 2.000 linhas.');
    const resultado = separarRegistros(csv, escolherSeparador(csv));
    if (resultado.aspasAbertasEm) throw Error(`Aspas abertas na linha ${resultado.aspasAbertasEm}.`);
    registros = resultado.registros;
  } else {
    validarXlsx(buffer);
    try {
      const { readSheet } = await import('read-excel-file/universal');
      const linhas = await readSheet(buffer, 1, { parseNumber: v => v });
      registros = linhas.map((celulas, i) => ({ linha: i + 1, celulas }));
    } catch { throw Error('Não foi possível ler a primeira aba. Confira o XLSX.'); }
  }
  const [cabecalho, ...dados] = registros.filter(r => r.celulas.some(v => texto(v)));
  if (!dados.length) throw Error('Inclua o cabeçalho e ao menos uma indústria.');
  if (dados.length > 2000 || cabecalho.celulas.length > 60) throw Error('Use até 2.000 indústrias e 60 colunas por planilha.');
  const campos = cabecalho.celulas.map(c => aliases.get(normalizarNome(c).replaceAll('_', ' ')));
  const reconhecidos = campos.filter(Boolean);
  if (!campos.includes('nome') || !(campos.includes('cnpj') || campos.includes('clienteId')))
    throw Error('Inclua as colunas Nome e CNPJ ou ID cliente. Consulte o modelo.');
  if (new Set(reconhecidos).size !== reconhecidos.length) throw Error('Há colunas repetidas para o mesmo campo. Confira o cabeçalho.');
  const ignoradas = cabecalho.celulas.filter((v, i) => texto(v) && !campos[i]).map(v => texto(v).slice(0, 60));
  const agora = new Date().toISOString();
  return { linhas: dados.map(d => linhaPlanilha(d, campos, agora)),
    avisos: ignoradas.length ? [`Colunas ignoradas — ${ignoradas.join(', ')}.`] : [] };
}

function indices(registros) {
  const porCnpj = new Map(), porCliente = new Map();
  function inserir(mapa, chave, item) {
    if (!chave) return;
    if (!mapa.has(chave)) mapa.set(chave, []);
    mapa.get(chave).push(item);
  }
  for (const r of registros) {
    inserir(porCnpj, cnpjLimpo(r.cnpj), r);
    inserir(porCliente, texto(r.clienteId), r);
  }
  return r => [...new Set([...(porCnpj.get(cnpjLimpo(r.cnpj)) || []), ...(porCliente.get(texto(r.clienteId)) || [])])];
}

function divergente(a, b) {
  return (a.clienteId && b.clienteId && texto(a.clienteId) !== texto(b.clienteId)) ||
    (a.cnpj && b.cnpj && cnpjLimpo(a.cnpj) !== cnpjLimpo(b.cnpj));
}

// Nunca atualiza o cadastro por cima de alterações locais. Homônimos e
// filiais com identificadores distintos não participam da mesma comparação.
export function previaIndustrias(linhas, empresas) {
  const local = indices(empresas), arquivo = indices(linhas.filter(l => !l.erro).map(l => l.registro));
  return linhas.map(l => {
    if (l.erro) return l;
    const r = l.registro, existentes = local(r);
    if (existentes.length) {
      const conflito = existentes.length > 1 || existentes.some(e => divergente(e, r));
      const campos = ['nome', 'cidade', 'unidade', 'uf', 'segmento', 'responsavel'].filter(k =>
        existentes[0][k] && r[k] && normalizarNome(existentes[0][k]) !== normalizarNome(r[k]));
      const motivo = conflito ? 'Conflito entre ID e CNPJ' : campos.length ?
        `Conflito em ${campos.map(k => k === 'responsavel' ? 'responsável' : k).join(', ')}` : 'Já cadastrada';
      return { ...l, erro: `${motivo} · ${existentes[0].nome}. Ficha preservada.` };
    }
    const grupo = arquivo(r);
    if (grupo.some(g => divergente(g, r))) return { ...l, erro: 'Conflito entre ID e CNPJ na origem. Confira os registros.' };
    return grupo.length > 1 ? { ...l, repetidos: grupo.map(g => g.id), aviso: 'Duplicidade na origem. Escolha uma linha.' } : l;
  });
}

export function confirmarSelecao(previa, selecionadas) {
  const itens = previa.filter(l => selecionadas.has(l.registro.id));
  if (!itens.length || itens.length !== selecionadas.size || itens.some(l => l.erro || l.repetidos?.filter(id => selecionadas.has(id)).length > 1))
    throw Error('Revise as unidades selecionadas e as duplicidades antes de importar.');
  return itens.map(l => l.registro);
}
