import { REDES, ficha, validarEditorial } from '../../../../supabase/functions/_shared/mkt-editorial.mjs';

// Repertório sem dados de clientes. A prévia, em separado, acrescenta estados simulados.
const JANEIRO = [
  ['04','Reel','Quanto custa o metro de fachada?','Separar painel, marca e instalação.','Frente e lateral','Fachada em ACM'],
  ['05','Carrossel','Quais fotos ajudam no orçamento?','Frente, lateral, referência e entorno.','Cidade e foto','Fachada em ACM'],
  ['07','Reel','O que dá para manter na reforma?','Obra antiga, avaliação e resultado.','O que vai ficar','Reforma de fachada'],
  ['08','Foto','A mesma loja antes e depois','Antes e depois no mesmo ângulo.','Foto da loja','Reforma de fachada'],
  ['11','Reel','Sua marca aparece à noite?','Uma letra iluminada de dia e à noite.','Horário de uso','Letra iluminada'],
  ['12','Carrossel','Letra, painel ou os dois?','Comparar situações da mesma obra.','Uso e local','Letra e painel'],
  ['14','Reel','Da bancada à fachada','Mostrar acabamento e peça instalada.','Logo e largura','Letra caixa'],
  ['15','Foto','Dá para ler do outro lado da rua?','Mostrar duas distâncias reais.','Foto do acesso','Letreiro'],
  ['18','Reel','Dá para trocar só a lona?','Mostrar borda, suporte e iluminação.','Foto lateral','Fachada em lona'],
  ['19','Carrossel','De onde vem a luz da placa?','Contrastar luz frontal e interna.','Tipo de luz','Placa iluminada'],
  ['21','Reel','A vitrine precisa ficar toda coberta?','Comparar recorte e cobertura.','Área e objetivo','Vitrine'],
  ['22','Foto','Como achar a entrada da loja?','Seguir o percurso até o acesso.','Foto da entrada','Sinalização de acesso'],
  ['25','Reel','Essa porta cabe no meu vão?','Mostrar giro, piso e painel fixo.','Foto e medidas','Porta de ACM'],
  ['26','Carrossel','O que vem junto com a porta?','Distinguir painel, ferragens e puxador.','Modelo desejado','Porta de ACM'],
  ['28','Reel','Como fica a vista pelo painel vazado?','Filmar os dois lados na mesma luz.','Local de uso','Painel vazado'],
  ['29','Foto','Do desenho à entrada pronta','Projeto autorizado ao lado da obra.','Projeto e cidade','Entrada comercial'],
];

export const REPERTORIO = [
  ['Lona','Dá para manter a estrutura?','Mostre a luz pela frente e por trás. A equipe técnica avalia a estrutura.','Fotos de frente e de lado'],
  ['Porta de ACM','Essa porta cabe no meu vão?','Observe giro, piso pronto e painel fixo. Aguarde conferência do vão antes de indicar o modelo.','Fotos dos dois lados e medidas aproximadas'],
  ['Expomontes','A marca vai ficar só na frente do estande?','Numere a entrada, o fundo e os extras na planta. Abra uma ficha por ponto. Mostre fabricação e resultado autorizados.','Setor, planta, montagem e retirada'],
  ['FENICS','Quem passa pelo corredor vê a sua marca?','Compare testeira e balcão com a opção de fundo e letras.','Lados abertos, medida útil, montadora, prazo e aprovador'],
  ['Arquitetura','Como a referência ficou na obra?','Divida o quadro entre referência autorizada e solução instalada.','Aplicação e projeto'],
  ['Frotas','O adesivo encaixa no seu veículo?','Mostre porta, emendas e recortes no mesmo veículo.','Modelo e ano'],
  ['Brindes','Qual acabamento combina com a sua marca?','Gire a peça, aproxime o acabamento e mostre a diferença entre amostras.','Quantidade e data desejada'],
];
const CENAS = [
  '0 a 3 s · Fachada pronta, vista da rua\nDuas lojas com a mesma largura podem ter orçamentos diferentes. Quer ver por quê?',
  '4 a 10 s · Destacar a área revestida na foto\nAqui está o painel. A primeira pergunta é o que já existe e o que precisa sair.',
  '11 a 18 s · Mostrar letras e a iluminação da mesma obra\nAs letras e a luz entram de acordo com o projeto.',
  '19 a 24 s · Mostrar o acesso à fachada, com captação segura\nO local também muda o trabalho de retirada e instalação.',
  '25 a 30 s · Exemplo de foto frontal e lateral\nMande as duas fotos e a cidade no privado. A gente te ajuda a separar os itens.',
].join('\n\n');
export function novaPeca(mes, modelo, origem) {
  const chave = crypto.randomUUID();
  const [produto, titulo, roteiro, privado] = modelo || [];
  const base = origem ? ficha(origem) : {
    produto, titulo: titulo || 'Nova pauta', pergunta: titulo, roteiro, privado, formato: 'Reel',
    edicao: ['Expomontes','FENICS'].includes(produto) ? produto : '',
  };
  const p = { ...base, id: chave, status: 'Ideia', data: '', mes, projeto: origem?.projeto || origem?.id || chave,
    arquivo: '', revisaoArquivo: '', autorizacao: '', audio: '' };
  for (const c of REDES) p[c] = { formato: 'Reel', ...base[c], conta: '', rota: 'Manual', horario: '', origem: [c,mes,chave.slice(0,8)].join('-') };
  return { ...ficha(p), id: chave, projeto: p.projeto, status: 'Ideia' };
}

// Quatro semanas editoriais. Prioriza seg/ter/qui/sex e recua a primeira
// semana para dias úteis anteriores quando o último bloco cair no mês seguinte.
function diasDaPauta(mes, folgas) {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('Confira o mês do catálogo.');
  const uteis = [], preferidos = [];
  for (let n=1;n<=31;n++) {
    const dia=mes+'-'+String(n).padStart(2,'0');
    const d=new Date(dia+'T12:00:00Z');
    if (!Number.isFinite(+d)||!d.toISOString().startsWith(dia)||folgas.includes(dia)||![1,2,3,4,5].includes(d.getUTCDay())) continue;
    if (mes==='2027-01' && n<4) continue;
    uteis.push(dia);
    if (d.getUTCDay()!==3) preferidos.push(dia);
  }
  return [...preferidos,...uteis.filter(d=>!preferidos.includes(d))].slice(0,16).sort();
}
export function roteirosDoMes(mes, existentes=[], folgas=[]) {
  const datas = diasDaPauta(mes,folgas);
  const normalizar=s=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const titulos = new Set(existentes.filter(p=>(p.data?.slice(0,7)||p.mes)===mes).map(p=>normalizar(p.titulo)));
  const ids = new Set(existentes.map(p=>p.id));
  return criarRoteiros(mes,datas).map(p=>({...p,existe:ids.has(p.id)||titulos.has(normalizar(p.titulo))}));
}
function criarRoteiros(mes,datas) {
  return JANEIRO.map(([dia,formato,titulo,cena,privado,produto],i) => {
    const data = datas[i] || '';
    const p = {
      id: 'pauta-' + mes + '-' + dia, mes, data, formato, produto, titulo, status: 'Ideia', pergunta: titulo,
      etapa: 'Avaliação', segmento: 'Lojistas que vão abrir ou reformar um ponto', cidade: 'Montes Claros e região',
      objetivo: 'Receber um pedido com fotos, cidade e escopo.', objecao: 'Dificuldade de comparar propostas.',
      hipotese: i ? 'Uma referência visual ajuda a detalhar o pedido.' : 'Comparar a abertura sobre preço com “O que dá para manter da sua fachada quando a loja muda de marca?”. Avaliar pedidos aceitos e orçamentos qualificados em 7 e 30 dias, separando os formatos e a distribuição.',
      responsavel: '', equipe: 'Atendimento comercial', amostra: '',
      capa: titulo, duracao: formato === 'Reel' ? '30 s' : formato === 'Foto' ? 'Imagem única' : '4 páginas',
      roteiro: i ? '1 · Plano geral\n' + titulo + '\n\n2 · Detalhe\n' + cena + '\n\n3 · Próximo passo\nPeça em particular — ' + privado.toLowerCase() + '.' : CENAS,
      acessibilidade: 'Legendar a fala, conferir contraste e descrever as diferenças visuais.', alternativa: cena,
      privado: i ? privado : 'Frente e lateral. Cidade, o que será mantido, dimensão aproximada e prazo desejado. O PCP valida a execução.',
      sugestao: 'A gente te ajuda a entender os itens do orçamento. Pode chamar no privado e contar o que gostaria de mudar?',
    };
    for (const c of REDES) {
      const ig = c === 'instagram';
      const texto = ig
        ? 'Vai renovar a fachada? Antes de comparar o preço por metro, confira se os dois orçamentos incluem painel, letras, iluminação, retirada e instalação. Envie uma foto de frente, outra de lado e a cidade no privado.'
        : 'O que dá para aproveitar da fachada da sua loja? Veja como separamos o revestimento, o letreiro e a instalação. Se quiser conversar sobre o seu projeto, mande duas fotos pelo atendimento.';
      p[c] = {
        formato, conta: '', rota: 'Manual',
        horario: '', recorte: formato === 'Reel' ? 'Vertical 9∶16' : 'Retrato 4∶5',
        legenda: i ? (ig ? titulo + ' ' + cena + ' Conte o seu caso no privado.' : titulo + ' Veja este exemplo de ' + produto.toLowerCase() + '. Fale com a equipe pelo atendimento.') : texto,
        chamada: ig ? 'Chamar no privado' : 'Falar com o atendimento', origem: c + '-' + mes + '-' + dia, destino: ig ? 'Direct' : 'Página da empresa',
      };
    }
    return p;
  });
}
export function pecasPiloto(mes = '2027-01') {
  if (mes !== '2027-01') return [];
  return criarRoteiros(mes,diasDaPauta(mes,[])).map((p,i) => {
    const data=p.data, dia=data.slice(-2);
    Object.assign(p,{id:'pauta-demo-'+dia,responsavel:'Equipe de conteúdo',amostra:'Cenário ilustrativo de loja. Substituir por obra e local liberados.'});
    if (i < 4) Object.assign(p, { arquivo: 'midia-demo-' + dia, revisaoArquivo: '1', autorizacao: 'Simulação · sem licença de uso real', audio: 'Simulação sem trilha' });
    Object.assign(p.instagram,{conta:'1000000001',horario:data+'T10:00'});
    Object.assign(p.facebook,{conta:'1000000002',horario:data+'T10:10',rota:'Compartilhamento nativo'});
    const ctx = { quem: 'Gestão · demonstração', gestao: true, agora: data + 'T12:00:00.000Z' };
    let [atual] = validarEditorial('pecas', [p], [], ctx);
    const avancar = patch => { [atual] = validarEditorial('pecas', [{ ...atual, ...patch }], [atual], ctx); };
    if (i < 4) avancar({status:'Produção'});
    if ([0,2,3].includes(i)) avancar({status:'Aprovação'});
    if (i === 0 || i === 3) {
      avancar({status:'Aprovada'});
      avancar({status:'Programada'});
    }
    if (i === 0) for (const c of REDES) {
      ctx.agora = data + 'T13:15:00.000Z';
      avancar({[c]:{ ...atual[c], status:'Confirmada', remoto:'demo-' + c + '-' + dia,
        url:'https://www.' + c + '.com/p/amostra-' + dia, publicadoEm:atual[c].horario }});
    }
    return atual;
  });
}
export function respostasPiloto(pecas) {
  const p = pecas[0];
  if (!p || p.status !== 'Publicada') return [];
  return validarEditorial('respostas', ['facebook','instagram'].map((canal,i) => ({
    id: 'resposta-demo-' + canal, pecaId: p.id, canal, tipo: 'Comentário', intencao: i ? 'Dúvida' : 'Pedido de orçamento',
    remoto: 'exemplo-' + canal, entrada: p.data + 'T11:00', responsavel: 'Atendimento comercial', status: 'Novo',
  })), [], { pecas, quem: 'Equipe · demonstração', agora: p.data + 'T14:00:00Z' });
}
