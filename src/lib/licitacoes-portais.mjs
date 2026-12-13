export const DATA_PESQUISA_PORTAIS = '2026-12-13';

// Referências públicas. A situação cadastral de cada empresa pertence à ficha privada.
// A partir de 13/12/2026 a lista recomendada reúne somente portais 100% gratuitos.
export const PORTAIS_RECOMENDADOS = [
  {
    id: 'pncp',
    nome: 'PNCP',
    prioridadeRotulo: 'Destaque · fonte gratuita oficial',
    motivo: 'Portal Nacional de Contratações Públicas: a fonte oficial e gratuita para consultar contratações, editais e o planejamento dos órgãos.',
    servicos: 'Placas, sinalização, lonas, adesivos, ACM e impressão, conforme cada contratação publicada.',
    custo: 'Consulta gratuita. Fonte oficial, conferida em 13/12/2026.',
    documentos: 'O PNCP não substitui o cadastro de fornecedor exigido pelo edital. A disputa ocorre na plataforma indicada em cada contratação.',
    limite: 'Publicação no PNCP não comprova habilitação nem prazo aberto. Confira a contratação, os anexos e as retificações na própria fonte.',
    fontes: [
      {url: 'https://pncp.gov.br/app/editais', rotulo: 'Consulta pública de editais'},
      {url: 'https://www.gov.br/pncp/pt-br', rotulo: 'PNCP no gov.br'},
    ],
    url: 'https://pncp.gov.br/app/editais',
    categoria: 'governo',
    abrangencia: 'Contratações públicas de órgãos e entidades em todo o país, com recorte operacional em Minas Gerais.',
    prioridade: 'alta',
    proximaAcao: 'Usar o PNCP como primeira leitura das oportunidades e abrir o edital indicado antes de decidir a participação.',
    gratuito: true,
    destaque: true,
  },
  {
    id: 'sicaf-comprasgov',
    nome: 'SICAF / Compras.gov.br',
    prioridadeRotulo: 'Alta · acesso federal',
    motivo: 'Abre acesso aos órgãos usuários do sistema. A Codevasf tem unidade em Montes Claros; o CISRUN também exigiu SICAF em compra de comunicação visual de 2026.',
    servicos: 'Placas, sinalização, lonas, adesivos e impressão, conforme edital.',
    custo: 'Cadastro SICAF gratuito, conforme serviço oficial. Gratuidade confirmada em 13/12/2026.',
    documentos: 'Preparar dados da empresa e do representante, documentos societários, certidões e demais níveis de habilitação aplicáveis. Seguir o manual SICAF e cada edital.',
    limite: 'Conta criada e cadastro atualizado não garantem habilitação. O processo do CISRUN citado é histórico; não representa oportunidade aberta.',
    fontes: [
      {url: 'https://www.gov.br/pt-br/servicos/cadastrar-se-como-fornecedor-da-administracao-publica', rotulo: 'Cadastro oficial e gratuidade'},
      {url: 'https://www.gov.br/compras/pt-br/sistemas/conheca-o-compras/sicaf-digital/sicaf-digital', rotulo: 'SICAF e manuais'},
      {url: 'https://cisrun.saude.mg.gov.br/wp-content/uploads/2026/07/EDITAL-015-2026-PL-028-2026-PE-SRP-014-2026-COMUNICACAO-VISUAL.pdf', rotulo: 'CISRUN: comunicação visual em 2026'},
      {url: 'https://www.gov.br/codevasf/pt-br/acesso-a-informacao/licitacoes-e-contratos/licitacoes', rotulo: 'Licitações da Codevasf'},
    ],
    url: 'https://www.gov.br/pt-br/servicos/cadastrar-se-como-fornecedor-da-administracao-publica',
    categoria: 'governo',
    abrangencia: 'Órgãos federais e demais usuários do sistema, inclusive no Norte de Minas.',
    prioridade: 'alta',
    proximaAcao: 'Conferir o cadastro existente, completar os níveis aplicáveis e validar o acesso de fornecedor ao Compras.gov.br.',
    gratuito: true,
  },
  {
    id: 'cagef-mg',
    nome: 'CAGEF · Compras MG',
    prioridadeRotulo: 'Alta · cadastro estadual',
    motivo: 'Canal de cadastro para compras dos órgãos usuários do sistema estadual de Minas Gerais.',
    servicos: 'Comunicação visual e materiais gráficos, conforme os grupos e editais aplicáveis.',
    custo: 'Cadastro gratuito no portal estadual. Gratuidade confirmada em 13/12/2026.',
    documentos: 'Conferir a orientação vigente do CAGEF para documentos societários, representação e regularidade, além das exigências do edital.',
    limite: 'O cadastro estadual não substitui a habilitação de cada processo. Antes de iniciar outro pedido, conferir se já existe cadastro ou solicitação em andamento.',
    fontes: [
      {url: 'https://www.cagef.mg.gov.br/fornecedor-web/', rotulo: 'Acesso oficial ao CAGEF'},
      {url: 'https://www.compras.mg.gov.br/', rotulo: 'Portal oficial de Compras MG'},
    ],
    url: 'https://www.cagef.mg.gov.br/fornecedor-web/',
    categoria: 'governo',
    abrangencia: 'Órgãos e entidades usuários de Compras MG.',
    prioridade: 'alta',
    proximaAcao: 'Consultar o CAGEF pelo portal oficial e conferir situação, exigências e validade do cadastro existente.',
    gratuito: true,
  },
  {
    id: 'fiemg',
    nome: 'FIEMG · SESI/SENAI',
    prioridadeRotulo: 'Média · acompanhar processos',
    motivo: 'O sistema mantém cadastro próprio e já convocou fornecedores gráficos para a Editora SESI-MG.',
    servicos: 'Serviços gráficos e comunicação visual quando previstos no processo.',
    custo: 'Cadastro gratuito no portal do Sistema FIEMG. Gratuidade confirmada em 13/12/2026.',
    documentos: 'Seguir o formulário e o manual do portal, além da habilitação específica do edital. O portal pede cadastro com antecedência mínima de 72 horas úteis.',
    limite: 'A chamada gráfica encontrada é de 2024 e trata de impressos didáticos. Não foi confirmado edital recente isolado de comunicação visual no Norte de Minas.',
    fontes: [
      {url: 'https://compras.fiemg.com.br/Empresa/CadastroExterno/ApresentacaoCadastro', rotulo: 'Cadastro e antecedência exigida'},
      {url: 'https://compras.fiemg.com.br/upload/display/1/Anexos/wbc202002121718024670168.pdf', rotulo: 'Manual vinculado pelo portal'},
      {url: 'https://www.fiemg.com.br/fiemg/noticias/oportunidade-para-industrias-graficas-com-a-editora-sesi-minas/', rotulo: 'Chamada de fornecedores gráficos de 2024'},
      {url: 'https://compras.fiemg.com.br/portal/Mural.aspx', rotulo: 'Mural de processos'},
    ],
    url: 'https://compras.fiemg.com.br/Empresa/CadastroExterno/ApresentacaoCadastro',
    categoria: 'instituicao',
    abrangencia: 'Entidades e unidades do Sistema FIEMG em Minas Gerais.',
    prioridade: 'media',
    proximaAcao: 'Consultar o mural e preparar o cadastro com pelo menos 72 horas úteis de antecedência ao processo de interesse.',
    gratuito: true,
  },
  {
    id: 'sebrae-minas',
    nome: 'Sebrae Minas',
    prioridadeRotulo: 'Média · catálogo e aderência dos produtos',
    motivo: 'O catálogo permite localizar fornecedores para cotações. O credenciamento gráfico regional é uma rota separada, com produtos específicos.',
    servicos: 'Informar no catálogo os serviços efetivamente prestados. O credenciamento 009/2025 trata de guia, apostila ou livreto e folder em papel.',
    custo: 'Catálogo de fornecedores gratuito. Gratuidade confirmada em 13/12/2026.',
    documentos: 'Conferir os campos do catálogo. Se houver aderência ao credenciamento, o edital pede formulário, documentos societários, certidões, FGTS e atestado técnico.',
    limite: 'Catálogo não é habilitação nem garante convite. O credenciamento 009/2025 não cobre ACM, banners, faixas ou adesivos; só avaliar essa rota se houver produção dos impressos e acabamentos previstos.',
    fontes: [
      {url: 'https://oferta.sebraemg.com.br/catalogo-de-fornecedores', rotulo: 'Catálogo e finalidade das cotações'},
      {url: 'https://credenciamento.sebraemg.com.br/edital/73', rotulo: 'Credenciamento gráfico separado'},
      {url: 'https://api-credenciamento.sebraemg.com.br/storage/uploads/edital/73/PUBCREDENCIAMENTON0092025SERVICOSGRAFIICOSREV03MANIFESTO1_2026-02-04-11-43-53.pdf', rotulo: 'Edital e produtos do anexo'},
    ],
    url: 'https://oferta.sebraemg.com.br/catalogo-de-fornecedores',
    categoria: 'instituicao',
    abrangencia: 'Minas Gerais; o credenciamento específico inclui a Regional Norte.',
    prioridade: 'media',
    proximaAcao: 'Avaliar a inclusão no catálogo; só preparar o credenciamento gráfico após confirmar aderência aos produtos do anexo.',
    gratuito: true,
  },
  {
    id: 'cemig',
    nome: 'Cemig',
    prioridadeRotulo: 'Média · preparar habilitação',
    motivo: 'A relação oficial de serviços inclui os grupos 1214, de placas, letreiros e painéis, e 1215, de gráfica.',
    servicos: 'Placas, letreiros, painéis e serviços gráficos.',
    custo: 'Cadastro de fornecedor gratuito. Gratuidade confirmada em 13/12/2026.',
    documentos: 'Documentos societários e de regularidade, balanço e DRE conforme enquadramento. Os grupos 1214 e 1215 exigem atestado de capacidade técnico-operacional.',
    limite: 'O enquadramento nos grupos foi confirmado, mas não foi demonstrada compra recente específica no Norte de Minas. Conferir exigências e validade antes de enviar documentos.',
    fontes: [
      {url: 'https://www.cemig.com.br/fornecedores/cadastro-de-fornecedores/', rotulo: 'Cadastro oficial da Cemig'},
      {url: 'https://www.cemig.com.br/wp-content/uploads/2025/10/relacao-grupos-servicos.xlsx', rotulo: 'Grupos de serviços e requisitos'},
      {url: 'https://www.cemig.com.br/wp-content/uploads/2025/08/Instrucoes-Cadastro-de-Fornecedor_ultimaversao_13.03.23.pdf', rotulo: 'Instruções de cadastro vinculadas pelo portal'},
    ],
    url: 'https://www.cemig.com.br/fornecedores/cadastro-de-fornecedores/',
    categoria: 'instituicao',
    abrangencia: 'Processos da Cemig abrangidos por seu Portal de Compras.',
    prioridade: 'media',
    proximaAcao: 'Conferir o enquadramento nos grupos 1214 e 1215 e separar atestados compatíveis antes da solicitação.',
    gratuito: true,
  },
  {
    id: 'copasa',
    nome: 'Copasa',
    prioridadeRotulo: 'Alta · demanda regional comprovada',
    motivo: 'Contrato de junho de 2025 para a Regional Januária incluiu placas em ACM, faixas, banners e adesivos.',
    servicos: 'Placas de identificação e sinalização, ACM, lonas, banners e adesivos.',
    custo: 'Cadastro de fornecedor gratuito. Gratuidade confirmada em 13/12/2026.',
    documentos: 'Documentação jurídica, fiscal, econômico-financeira e técnica conforme cadastro e edital. Manter os documentos válidos para preservar o CRC.',
    limite: 'A evidência é um contrato passado, não edital aberto. O Portal de Compras recebe propostas de fornecedores convidados; cadastro não garante convite.',
    fontes: [
      {url: 'https://wwwapp.copasa.com.br/servicos/RDC/Rdc/', rotulo: 'Cadastro e processos da Copasa'},
      {url: 'https://wwwapp.copasa.com.br/servicos/RDC/_Documentos/Contratos_Copasa_jun25.pdf', rotulo: 'Contrato de comunicação visual em Januária'},
      {url: 'https://wwwapp.copasa.com.br/servicos/RDC/ModeloDocumento/Download?IdArquivo=903afc92-0000-c217-b0db-75f2cab515cd', rotulo: 'Regulamento e registro cadastral'},
    ],
    url: 'https://wwwapp.copasa.com.br/servicos/RDC/Rdc/',
    categoria: 'instituicao',
    abrangencia: 'Unidades da Copasa em Minas Gerais, com compra pertinente comprovada em Januária.',
    prioridade: 'alta',
    proximaAcao: 'Abrir a seção Cadastro, conferir os documentos exigidos e acompanhar os processos das regionais atendidas.',
    gratuito: true,
  },
  {
    id: 'prefeitura-montes-claros',
    nome: 'Prefeitura de Montes Claros',
    prioridadeRotulo: 'Alta · cadastro municipal complementar',
    motivo: 'O município oferece cadastro de fornecedores e publicou em 2026 ata para confecção e instalação de placas de identificação.',
    servicos: 'Placas, identificação e sinalização, conforme cada contratação.',
    custo: 'Cadastro municipal de fornecedores gratuito. Gratuidade confirmada em 13/12/2026.',
    documentos: 'O formulário orienta dados empresariais, CNPJ, inscrições, regularidade e atestados quando aplicáveis, sujeitos à análise municipal.',
    limite: 'A ata publicada é evidência de compra anterior. O formulário não foi confirmado como requisito universal nem substitui a plataforma de disputa de cada edital.',
    fontes: [
      {url: 'https://licitacoes.montesclaros.mg.gov.br/cadastro-de-fornecedores', rotulo: 'Formulário municipal de fornecedores'},
      {url: 'https://licitacoes.montesclaros.mg.gov.br/arp/pregao/processo-n-0602026-pregao-eletronico-n-0232026', rotulo: 'Ata de 2026 para placas de identificação'},
    ],
    url: 'https://licitacoes.montesclaros.mg.gov.br/cadastro-de-fornecedores',
    categoria: 'governo',
    abrangencia: 'Secretarias e órgãos municipais de Montes Claros.',
    prioridade: 'alta',
    proximaAcao: 'Conferir as exigências do formulário e preparar o cadastro complementar sem duplicar inscrição existente.',
    gratuito: true,
  },
];

// Plataformas privadas em que o fornecedor paga para disputar. Ficam fora do radar padrão.
// O cadastro já feito nesses portais continua no acompanhamento; só a recomendação e o recorte mudam.
export const PLATAFORMAS_PAGAS = [
  {
    id: 'portal-compras-publicas',
    nome: 'Portal de Compras Públicas',
    hosts: ['portaldecompraspublicas.com.br', 'compras.api.portaldecompraspublicas.com.br', 'wcompras.com.br'],
    nota: 'O regulamento prevê cobrança pelo uso do fornecedor.',
  },
  {
    id: 'bll',
    nome: 'BLL',
    hosts: ['bll.org.br', 'bllcompras.com', 'bllcompras.com.br'],
    nota: 'Plataforma privada de disputa, fora dos portais gratuitos.',
  },
  {
    id: 'licitanet',
    nome: 'Licitanet',
    hosts: ['licitanet.com.br'],
    nota: 'Plataforma privada de disputa, fora dos portais gratuitos.',
  },
];

function hostHttps(valor) {
  if (typeof valor !== 'string' || /[\s\\\u0000-\u001f\u007f]/.test(valor)) return '';
  try {
    const url = new URL(valor);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return url.hostname.toLowerCase().replace(/\.$/, '');
  } catch { return ''; }
}

export function plataformaPagaDoHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  return PLATAFORMAS_PAGAS.find(portal => portal.hosts.some(oficial => host === oficial || host.endsWith(`.${oficial}`))) || null;
}

function urlsDaOportunidade(item) {
  const urls = [item?.oficialUrl, item?.linkSistemaOrigem];
  const datas = item?.datasEdital;
  if (datas && typeof datas === 'object') {
    for (const valor of Object.values(datas)) {
      if (valor && typeof valor === 'object') urls.push(valor.fonteUrl);
    }
  }
  return urls;
}

export function classificarPortalOportunidade(item) {
  let plataforma = null;
  let pncp = false;
  for (const url of urlsDaOportunidade(item)) {
    const host = hostHttps(url);
    if (!host) continue;
    if (host === 'pncp.gov.br' || host.endsWith('.pncp.gov.br')) pncp = true;
    plataforma ||= plataformaPagaDoHost(host);
  }
  return {
    paga: !!plataforma,
    plataforma,
    pncp,
    radarPadrao: !plataforma,
  };
}

export function oportunidadeForaDoRadar(item) {
  return classificarPortalOportunidade(item).paga;
}
