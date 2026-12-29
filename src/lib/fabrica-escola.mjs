// O Painel conhece os destinos. O documento isolado não escolhe domínio, sessão
// ou URL, nem confirma uma prova. A Escola valida a pessoa na nova aba.
const base = 'https://leogpereira-afk.github.io/pops-fabricacao/#/';
const rotas = new Map([
  ['trilha', ['Meus cursos', '']],
  ['catalogo', ['Catálogo da Escola', 'catalogo']],
  ['avaliacoes', ['Minhas avaliações', 'avaliacoes']],
  ['resultados', ['Meu histórico', 'conquistas']],
  ['pops', ['Biblioteca de POPs', 'pops']],
  ['etica', ['Código de Ética e Conduta', 'treinamento/tre-etica']],
  ['jornada', ['Jornada de fabricação', 'jornada/', /^jor-[a-z][a-z-]{0,49}$/]],
  ['curso', ['Curso na Escola', 'formacao/', /^[a-z0-9][a-z0-9_-]{0,95}$/]],
  ['pop', ['Procedimento', 'pop/', /^pop-[a-z]{2,5}-[0-9]{2}$/]],
]);

const fabricantes = new Map([
  ['flama', ['Manual da Flama', 'https://boxersoldas.com.br/wp-content/uploads/2026/01/MANUAL-FLAMA-161-BV-2-1.pdf#page=19']],
  ['mig', ['Manual MIGFLEX', 'https://boxersoldas.com.br/wp-content/uploads/2025/12/MANUAL-MIGFLEX-250.pdf#page=20']],
  ['prool', ['Demonstração Prool', 'https://prool.com.br/prool-refiladeira/']],
  ['gweike', ['Gweike LCW1500II', 'https://www.gwklaser.com/about/exhibition/zh-20231120.html']],
  ['metalique', ['Ficha Metalique', 'https://metalique.com.br/produto/laser-fiber']],
  ['esab', ['Manuais ESAB', 'https://manuals.esab.com/']],
  ['roland', ['Manual SG-540', 'https://downloadcenter.rolanddg.com/contents/manuals/SG-300_540_USE_EN_R1_POR_DIB.pdf#page=56']],
  ['baydtf', ['Ficha BN-300', 'https://cnbaysoon.com/baysoon-bn-300uv-30cm-uv-dtf-sticker-printer/']],
  ['bayroll', ['Família BN-1602Li', 'https://cnbaysoon.com/baysoon-bn-1602li-1802li-1-8m-eco-solvent-printer-for-vinyl/']],
  ['myprinter', ['Variantes Z4', 'https://www.arkombrasil.com.br/plotter-de-impressao-myprinter-z4-1801']],
  ['magic', ['Família Magic CCD', 'https://akad.com.br/products/novacut-magic-1325-130w-cnc-laser-co-com-ccd']],
  ['schulz', ['Assistência Schulz', 'https://www.schulz.com.br/pt_BR/pos-venda#assistencia-autorizada']],
  ['ninal', ['Ficha NinaCut 2516L', 'https://bannerjet.com.br/ninacut-2516l/']],
  ['plotter', ['Linha NovaCut', 'https://akad.com.br/collections/plotter-de-recorte-novacut']],
]);

// Os identificadores do Drive vêm exclusivamente do pacote autenticado.
const guias = new Map([
  ['sgdrive','SG-540 no Drive'],
  ['caderno','Caderno 03'],
  ['novajet','Manual UV'],
  ['acabamento','Caderno 05'],
  ['gwprec','Cuidados Gweike'],
  ['codigo','Código de Ética e Conduta'],
  ['ampla','Manual da linha Targa XT'],
  ['ninacut','Ficha de instalação da NinaCut'],
]);
export function guiasDaEscola(html) {
  const dados = /\/\*escola3d-guias\*\/(\{[^}]{1,460}\})\/\*fim-guias\*\//.exec(html)?.[1];
  const ids = new Map();
  if (dados) {
    try {
      const lista = JSON.parse(dados);
      for (const chave of guias.keys()) {
        const id = lista[chave];
        if (typeof id === 'string' && /^[a-zA-Z0-9_-]{20,95}$/.test(id)) ids.set(chave,id);
      }
    } catch { return new Map(); }
  }
  return ids;
}

export function destinoEscola(destino, id, documentos) {
  if (fabricantes.has(destino)) {
    const [nome, link] = fabricantes.get(destino);
    return {tipo:'ensino', alvo:destino, nome, link, fabricante:true};
  }
  if (guias.has(destino) && documentos?.has(destino)) {
    return {tipo:'ensino', alvo:destino, nome:guias.get(destino), drive:true,
      link:'https://drive.google.com/file/d/' + documentos.get(destino) + '/view'};
  }
  const rota = rotas.get(destino);
  if (!rota) return null;
  const [nome, caminho, formato] = rota;
  if (formato && (typeof id !== 'string' || !formato.test(id))) return null;
  return {tipo:'ensino', alvo:destino, nome, link:base + caminho + (formato ? id : '')};
}

const curso = id => typeof id === 'string' && /^(?:etica|maq-[a-f0-9]{64}|jor-[a-z][a-z-]{0,49})$/.test(id);
const objeto = v => v && typeof v === 'object' && !Array.isArray(v);
const indice = i => Number.isInteger(i) && i >= 0 && i < 100;
const vazio = '{"ultima":"","cursos":{}}';
const limite = 16 * 1024;

// A lista permitida exclui notas, questões, respostas, anexos e anotações.
function progresso(valor) {
  if (typeof valor !== 'string' || valor.length > limite || new TextEncoder().encode(valor).length > limite) return null;
  const v = JSON.parse(valor);
  if (!objeto(v) || !objeto(v.cursos) || (v.ultima !== '' && !curso(v.ultima))) return null;
  const cursos = {};
  for (const [id, c] of Object.entries(v.cursos)) {
    if (!curso(id) || !objeto(c) || !indice(c.etapa) || !Array.isArray(c.lidas)
        || !c.lidas.every(indice) || typeof c.pratica !== 'boolean') return null;
    cursos[id] = {etapa:c.etapa, lidas:[...new Set(c.lidas)], pratica:c.pratica};
  }
  const limpo = JSON.stringify({ultima:v.ultima, cursos});
  return limpo.length <= limite ? limpo : null;
}

// A chave depende apenas do usuário autenticado do Painel. O quadro não a recebe.
export function atenderTrilha(usuario, msg, abrir = () => window.localStorage) {
  const tipo = 'impresilk:escola:trilha';
  if (msg?.tipo !== tipo || !['ler','gravar'].includes(msg.acao)) return null;
  const falha = {tipo, acao:'falha'};
  try {
    if (typeof usuario !== 'string' || !usuario.trim()) return falha;
    const chave = 'painel:escola3d:v1:' + encodeURIComponent(usuario);
    if (msg.acao === 'ler') {
      const raw = abrir().getItem(chave);
      const valor = raw === null ? vazio : progresso(raw);
      return valor ? {tipo, acao:'lido', valor} : falha;
    }
    const valor = progresso(msg.valor);
    if (!valor) return falha;
    abrir().setItem(chave, valor);
    return {tipo, acao:'gravado'};
  } catch {
    return falha;
  }
}

// Uma correção de estudo por vez. O gabarito, os cabeçalhos e a credencial
// ficam fora do quadro. Os resultados são enviados somente à porta do pedido.
export function canalDoSimulado(consultar) {
  let ativo = null;
  let encerrado = false;
  return {
    async atender(msg, portas) {
      if (msg?.tipo !== 'impresilk:escola:simulado' || portas?.length !== 1) return;
      const porta = portas[0];
      const respostas = msg.respostas;
      if (encerrado || ativo || !curso(msg.id) || !Array.isArray(respostas)
          || !respostas.length || respostas.length > 40
          || ![...respostas].every(i => Number.isInteger(i) && i >= 0 && i <= 7)) {
        porta.postMessage({erro:true});
        porta.close();
        return;
      }
      const ctl = new AbortController();
      ativo = ctl;
      const limite = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await consultar({
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id:msg.id, respostas}), cache:'no-store',
          signal:ctl.signal,
        });
        if (!r.ok || !/^application\/json\b/i.test(r.headers.get('Content-Type') || '')) throw Error();
        const dados = await r.json();
        if (!encerrado) porta.postMessage(!ctl.signal.aborted && objeto(dados) ? dados : {erro:true});
      } catch {
        if (!encerrado) porta.postMessage({erro:true});
      } finally {
        clearTimeout(limite);
        ativo = null;
        porta.close();
      }
    },
    fechar() {
      encerrado = true;
      ativo?.abort();
    },
  };
}
