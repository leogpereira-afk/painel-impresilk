import { documentosProntidao } from './prontidao-licitacoes.mjs';
// A prévia local usa o mesmo handler do servidor. O kit de habilitação de
// 14/12/2026 espelha o acervo; o restante desta memória continua fictício.
// O acervo publicado fica no Supabase e não é gravado por este arquivo.
import { atenderDocumentos } from '../../supabase/functions/_shared/documentos-handler.mjs';
import { vencimentosDocumentos } from '../../supabase/functions/_shared/documentos-agenda.mjs';
const empresa = '73405710-78db-461b-9d33-37a228fd62c0';
const pessoa = '63405710-78db-461b-9d33-37a228fd62c0';
const pessoaRH = '43405710-78db-461b-9d33-37a228fd62c0';
const registro = (colecao, id, dados) => ({ colecao, id, registro: { id, atualizadoEm: '2026-10-01T12:00:00Z', ...dados } });
const pessoas = [{ id: pessoaRH, nome: 'Ana · pessoa fictícia', disponivel: true }];
const PASTA_KIT = 'https://drive.google.com/drive/folders/1vhP4QOGZwDSbO_xEtaPVuWG5Dr5mMJ6Y';
const arquivoDrive = id => `https://drive.google.com/file/d/${id}/view`;
const kit = (id, dados) => ({ id, tipo: 'documento', titularId: empresa, usoLicitacoes: true, alertaDias: 30, estado: 'ativo', emissao: '', validade: '', semVencimento: false, temArquivo: false, linkOficial: '', observacao: '', orgaoEmissor: '', atualizadoEm: '2026-12-14T21:00:00.000Z', ...dados });
// Espelho local do kit de 14/12/2026. O acervo publicado continua no Supabase; estes registros só alimentam a prévia.
export const DOCUMENTOS_KIT_HABILITACAO = [
  kit('cnd-licitacoes-demo', { nome: 'CND Federal (RFB/PGFN)', categoria: 'CND Federal', kitItemId: 'cnd-federal', responsavelKit: 'olis', emissao: '2026-10-06', validade: '2027-04-04', temArquivo: true, arquivoNome: 'cnd-ficticia.pdf', linkOficial: PASTA_KIT, orgaoEmissor: 'RFB/PGFN', observacao: 'Obtida. Positiva com efeitos de negativa. Arquivo na pasta do kit.' }),
  kit('kit-cnd-estadual', { nome: 'CND Estadual (SEF/MG)', categoria: 'CND Estadual', kitItemId: 'cnd-estadual', responsavelKit: 'olis', emissao: '2026-12-14', validade: '2027-03-14', linkOficial: arquivoDrive('1LTOuRK4CKbdc3pQjfCje15KV74zKEHvz'), orgaoEmissor: 'SEF/MG', observacao: 'Negativa.' }),
  kit('kit-cnd-municipal', { nome: 'CND Municipal (Montes Claros)', categoria: 'CND Municipal', kitItemId: 'cnd-municipal', responsavelKit: 'olis', emissao: '2026-12-14', validade: '2027-01-13', linkOficial: PASTA_KIT, orgaoEmissor: 'Prefeitura de Montes Claros', observacao: 'Obtida.' }),
  kit('fgts-licitacoes-demo', { nome: 'CRF / FGTS', categoria: 'CRF do FGTS', kitItemId: 'crf-fgts', responsavelKit: 'olis', observacao: 'Pendente. A CRF do FGTS só é emitida em agência da Caixa.' }),
  kit('trabalhista-licitacoes-demo', { nome: 'CNDT (Trabalhista)', categoria: 'Certidão trabalhista', kitItemId: 'cndt', responsavelKit: 'olis', emissao: '2026-12-14', validade: '2027-06-12', linkOficial: PASTA_KIT, orgaoEmissor: 'TST', observacao: 'Obtida.' }),
  kit('kit-cgu', { nome: 'CND Correcional CGU', categoria: 'CND Correcional CGU', kitItemId: 'cgu', responsavelKit: 'olis', emissao: '2026-12-14', validade: '2027-01-13', linkOficial: PASTA_KIT, orgaoEmissor: 'CGU', observacao: 'Obtida.' }),
  kit('kit-tcu', { nome: 'Consulta consolidada TCU', categoria: 'Consulta TCU', kitItemId: 'tcu', responsavelKit: 'olis', emissao: '2026-12-14', linkOficial: PASTA_KIT, orgaoEmissor: 'TCU', observacao: 'Parcial: falta a consulta CNJ.' }),
  kit('kit-falencia', { nome: 'Certidão de falência e concordata TJMG', categoria: 'Certidão de falência e recuperação judicial', kitItemId: 'falencia', responsavelKit: 'olis', emissao: '2026-12-14', validade: '2027-03-14', linkOficial: arquivoDrive('1NWopmply3aSAgw2m-c71jM2U3dqO64XI'), orgaoEmissor: 'TJMG', observacao: 'Obtida. Negativa.' }),
  kit('kit-balanco', { nome: 'Balanço, DRE e ECD 2025', categoria: 'Balanço patrimonial', kitItemId: 'balanco-dre', responsavelKit: 'olis', observacao: 'Pendente. Balanço, DRE e ECD 2025, com os índices de liquidez, pedidos à contabilidade Olis.' }),
  kit('kit-recibos', { nome: 'Recibos SPED/DEFIS/PGDAS', categoria: 'Comprovante de regime tributário', kitItemId: 'regime-tributario', responsavelKit: 'olis', observacao: 'Não arquivado no kit.' }),
  kit('contrato-licitacoes-demo', { nome: 'Contrato social — 11ª alteração', categoria: 'Contrato social', kitItemId: 'contrato-social', responsavelKit: 'olis', emissao: '2018-04-13', semVencimento: true, temArquivo: true, arquivoNome: 'contrato-ficticio.pdf', linkOficial: arquivoDrive('1AKaV1_CdH2GZdWnjWcpcgpvoxhG0-8xy'), orgaoEmissor: 'JUCEMG', observacao: 'Vigente: 11ª alteração, que consolida o contrato, registrada na JUCEMG em 13/04/2018.' }),
  kit('kit-cnpj', { nome: 'Cartão CNPJ', categoria: 'Cartão CNPJ', kitItemId: 'cartao-cnpj', responsavelKit: 'olis', emissao: '2026-12-14', semVencimento: true, linkOficial: arquivoDrive('1espnUzlE0a6lyPrqzIme982dB8sHbG2p'), orgaoEmissor: 'Receita Federal', observacao: 'Ativa. CNAE 18.13-0-01. Porte ME. Sem validade.' }),
  kit('kit-ie', { nome: 'Comprovante de inscrição estadual (CCC)', categoria: 'Inscrição estadual', kitItemId: 'inscricao-estadual', responsavelKit: 'olis', emissao: '2026-12-14', semVencimento: true, linkOficial: arquivoDrive('1LK3faPgpiDZ_IjlKQ8h1uDOdMiQ0JGL1'), orgaoEmissor: 'SEF/MG', observacao: 'IE 4334814200050. Habilitada. Simples Nacional. Sem validade.' }),
  kit('kit-alvara', { nome: 'Alvará de localização e funcionamento 2026', categoria: 'Alvará de funcionamento', kitItemId: 'alvara', responsavelKit: 'olis', observacao: 'Pendente. Falta o alvará 2026. O último localizado é o nº 102662 (IM 856500, definitivo), emitido em 16/04/2025 e vencido em 31/03/2026.', versoes: [{ id: 'alvara-102662-2025', emissao: '2025-04-16', validade: '2026-03-31', observacao: 'Alvará nº 102662, IM 856500, definitivo. Emitido em 16/04/2025. Vencido em 31/03/2026.', anexos: [], criadoEm: '2026-12-14T21:00:00.000Z', criadoPor: 'histórico' }] }),
  kit('kit-certificado', { nome: 'Certificado digital e-CNPJ', categoria: 'Certificado digital e-CNPJ', kitItemId: 'certificado-digital', responsavelKit: 'olis', emissao: '2026-09-01', validade: '2027-09-10', linkOficial: arquivoDrive('1XpK0iEMJxUbBVGI43y5W5WwqatHVp9o_'), observacao: 'Renovado em set/2026.', versoes: [{ id: 'certificado-safeweb-2026', emissao: '2025-11-17', validade: '2026-11-17', observacao: 'Pendente. Falta certificado digital vigente. O e-CNPJ Safeweb venceu em 17/11/2026.', anexos: [], criadoEm: '2026-12-13T17:15:11.011Z', criadoPor: 'histórico' }] }),
  kit('kit-pgr', { nome: 'PGR', categoria: 'PGR', kitItemId: 'pgr', responsavelKit: 'sst', observacao: 'Pendente. Falta o PGR.' }),
  kit('kit-pcmso', { nome: 'PCMSO', categoria: 'PCMSO', kitItemId: 'pcmso', responsavelKit: 'sst', observacao: 'Pendente. Falta o PCMSO.' }),
  kit('kit-aso', { nome: 'ASO dos colaboradores', categoria: 'ASO', kitItemId: 'aso', responsavelKit: 'sst', observacao: 'Pendente. Falta a relação de ASOs.' }),
  kit('kit-nr-35', { nome: 'NR-35 (trabalho em altura)', categoria: 'NR-35', kitItemId: 'nr-35', responsavelKit: 'sst', observacao: 'Pendente. Falta o certificado NR-35.' }),
  kit('kit-nr-06', { nome: 'NR-06 (EPI)', categoria: 'NR-06', kitItemId: 'nr-06', responsavelKit: 'sst', observacao: 'Pendente. Falta o certificado NR-06.' }),
  kit('kit-nr-10', { nome: 'NR-10', categoria: 'NR-10', kitItemId: 'nr-10', responsavelKit: 'sst', observacao: 'Pendente. Falta o certificado NR-10.' }),
  kit('kit-nr-12', { nome: 'NR-12', categoria: 'NR-12', kitItemId: 'nr-12', responsavelKit: 'sst', observacao: 'Pendente. Falta o certificado NR-12.' }),
  kit('kit-nr-18', { nome: 'NR-18', categoria: 'NR-18', kitItemId: 'nr-18', responsavelKit: 'sst', observacao: 'Pendente. Falta o certificado NR-18.' }),
  kit('kit-atestado-empominas', { nome: 'Atestado Empominas', categoria: 'Atestado de capacidade técnica', kitItemId: 'atestado-empominas', responsavelKit: 'comercial', emissao: '2026-12-14', linkOficial: arquivoDrive('1E1KpfGV4582_ccMcBjMGhAR41hAnAtUw'), observacao: 'Versão final, com signatário e data, aguardando assinatura. Fachada e revestimento interno em ACM, R$ 350.000,00, 800 m², 9 meses.' }),
  kit('kit-atestado-acelen', { nome: 'Atestado Acelen', categoria: 'Atestado de capacidade técnica', kitItemId: 'atestado-acelen', responsavelKit: 'comercial', emissao: '2026-12-14', linkOficial: arquivoDrive('1Wmk56lEg2FVhPmvm3jkLahSTtMTiHGSG'), observacao: 'Para assinatura. R$ 184.904,05.' }),
  kit('kit-atestado-montes-claros', { nome: 'Atestado Prefeitura de Montes Claros', categoria: 'Atestado de capacidade técnica', kitItemId: 'atestado-montes-claros', responsavelKit: 'comercial', emissao: '2026-12-14', linkOficial: arquivoDrive('1uUQIazZJcNDc8pZMMGY4VwzeLxg1j4Pg'), observacao: 'Para assinatura. R$ 182.510,24.' }),
  kit('kit-atestado-nordisk', { nome: 'Atestado Novo Nordisk', categoria: 'Atestado de capacidade técnica', kitItemId: 'atestado-novo-nordisk', responsavelKit: 'comercial', emissao: '2026-12-14', linkOficial: arquivoDrive('1jVeQGqZvs2rmIM9OZEgRNy8_AfSzUtAk'), observacao: 'Para assinatura. R$ 64.650,05.' }),
  kit('kit-atestado-sicoob', { nome: 'Atestado Sicoob Credinor', categoria: 'Atestado de capacidade técnica', kitItemId: 'atestado-sicoob', responsavelKit: 'comercial', emissao: '2026-12-14', linkOficial: arquivoDrive('1lDtNQ-DRdHQrOECQL8i5Ex5EkS3u08t5'), observacao: 'Para assinatura. R$ 187.534,63.' }),
  kit('kit-atestado-santa-casa', { nome: 'Atestado Santa Casa', categoria: 'Atestado de capacidade técnica', kitItemId: 'atestado-santa-casa', responsavelKit: 'comercial', emissao: '2026-12-14', linkOficial: arquivoDrive('1kueP6lgCQJ9TOVdoxSGqHc8Kr1AKejXd'), observacao: 'Para assinatura. R$ 168.147,76.' }),
];
const mostrarProntidao = new URLSearchParams(globalThis.location?.search || '').get('mostra') === 'prontidao';
const registrosKit = mostrarProntidao ? documentosProntidao(kit) : DOCUMENTOS_KIT_HABILITACAO;
const idsArquivos = mostrarProntidao ? registrosKit.filter(d => d.temArquivo).map(d => d.id)
  : ['contrato-licitacoes-demo', 'cnd-licitacoes-demo', 'fgts-licitacoes-demo'];
const linhas = [
  registro('documentos_titulares', empresa, { tipo: 'empresa', nome: mostrarProntidao ? 'Impresilk · simulação' : 'Impresilk' }),
  registro('documentos_titulares', pessoa, { tipo: 'pessoa', nome: pessoas[0].nome, pessoaId: pessoaRH }),
  registro('ativo', 'certidao-demo', { tipo: 'documento', nome: 'Certidão fiscal · exemplo', categoria: 'Certidão fiscal', titularId: empresa, usoLicitacoes: false, emissao: '2026-01-01', validade: '2026-10-05', alertaDias: 30, estado: 'ativo', responsavelId: pessoaRH, responsavel: pessoas[0].nome, temArquivo: true, arquivoNome: 'certidao-exemplo.pdf', linkOficial: 'https://example.com/certidao-ficticia' }),
  ...registrosKit.map(item => registro('ativo', item.id, item)),
  registro('ativo', 'crlv-demo', {
    tipo: 'documento', nome: '🟢 EXE1A23 · Utilitário · CRLV 2026', identificacao: 'EXE1A23', categoria: 'CRLV / licenciamento',
    titularId: empresa, ativoIds: ['car-demo'], alertaDias: 30, estado: 'ativo',
    observacao: 'Consulta de 17/12/2026. CRLV 2026 conferido na Senatran.\nConferir placa e chassi antes da viagem. Exemplo de divergência de identificação.',
    linkOficial: 'https://drive.google.com/file/d/crlv-ficticio-utilitario/view?usp=drivesdk',
  }),
  registro('ativo', 'crlv-moto-demo', {
    tipo: 'documento', nome: '🔴 EXE2B34 · Moto de entregas · CRLV 2025 · Multas pendentes', identificacao: 'EXE2B34', categoria: 'CRLV / licenciamento',
    titularId: empresa, ativoIds: ['moto-crlv-demo'], alertaDias: 30, estado: 'ativo',
    observacao: 'Consulta de 17/12/2026. Licenciamento 2026 pendente. 1 multa exigível de R$ 100,00 em valor nominal. IPVA e taxa de licenciamento de 2026 pagos.\nMultas por placa no Drive — https://drive.google.com/file/d/multas-ficticias-moto/view?usp=drivesdk',
    linkOficial: 'https://drive.google.com/file/d/crlv-ficticio-moto/view?usp=drivesdk',
  }),
  registro('ativo', 'ipva-demo', { tipo: 'documento', nome: 'IPVA · exemplo', categoria: 'IPVA', titularId: empresa, ativoIds: ['car-demo'], validade: '2026-11-01', alertaDias: 30, estado: 'ativo', obrigacaoPagamento: 'Parcela de demonstração', pagamentoSituacao: 'pendente' }),
  registro('ativo', 'garantia-demo', { tipo: 'garantia', nome: 'Garantia da impressora · exemplo', categoria: 'Equipamento', titularId: empresa, ativoIds: ['maq-demo'], compra: '2026-01-10', emissao: '2026-01-10', validade: '', alertaDias: 30, estado: 'ativo', fornecedor: 'Fornecedor fictício', acionamentos: [] }),
  registro('ativo', 'seguro-demo', { tipo: 'seguro', nome: 'Seguro da frota · exemplo', categoria: 'Veículos / frota', titularId: empresa, ativoIds: ['car-demo', 'maq-demo'], seguradora: 'Seguradora fictícia', identificacao: 'EXEMPLO-01', emissao: '2026-11-01', validade: '2027-11-01', estado: 'ativo', alertaDias: 30, contato: { nome: 'Corretor fictício', email: 'corretor@example.com' }, valor: 1200, valorSegurado: 10000 }),
  registro('ativo', 'pessoal-demo', { tipo: 'documento', nome: 'Documento pessoal · exemplo', categoria: 'Documento pessoal', titularId: pessoa, validade: '2026-10-20', estado: 'ativo' }),
  registro('documentos_requisitos', 'requisito-demo', { titularId: empresa, categoria: 'Alvará de funcionamento', estabelecimento: 'Estabelecimento fictício', estado: 'aplicavel', documentoId: '' }),
  registro('arquivo', 'certidao-demo', { nome: 'certidao-exemplo.pdf', mime: 'application/pdf' }),
  ...idsArquivos.map(id => registro('arquivo', id, { nome: `${id}.pdf`, mime: 'application/pdf' })),
];
function pdfExemplo() {
  const texto = 'BT /F1 16 Tf 40 140 Td (Documento ficticio de demonstracao) Tj ET';
  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>', `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n', offsets = [0];
  objetos.forEach((obj, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`; });
  const inicio = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n => String(n).padStart(10,'0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${inicio}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
const arquivos = new Map(['certidao-demo', ...idsArquivos].map(id => [id, { bytes: pdfExemplo(), mime: 'application/pdf' }]));
let fisicos;
function prepararFisicos(bens = []) {
  if (fisicos) return;
  fisicos = bens;
  for (const bem of bens) linhas.push({ colecao: 'ativo', id: bem.id, registro: bem });
}
function bancoMemoria() {
  return {
    from() {
      const filtros = []; let de = 0, ate = Infinity, insercao;
      const matches = r => filtros.every(([k,v]) => (k.startsWith('registro->>') ? r.registro[k.slice(11)] : r[k]) === v);
      const resultado = () => {
        if (insercao) {
          if (linhas.some(r => r.id === insercao.id && r.colecao === insercao.colecao)) return { data: null, error: { code: '23505', message: 'ID já cadastrado.' } };
          linhas.push(structuredClone(insercao)); insercao = undefined;
        }
        return { data: structuredClone(linhas.filter(matches).slice(de,ate+1)), error: null };
      };
      const q = {
        select() { return q; }, eq(k,v) { filtros.push([k,v]); return q; }, order() { return q; }, range(a,b) { de = a; ate = b; return q; },
        insert(r) { insercao = r; filtros.push(['colecao',r.colecao],['id',r.id]); return q; },
        async maybeSingle() { const r = resultado(); return { ...r, data: r.data?.[0] || null }; }, async single() { return q.maybeSingle(); },
        then(a,b) { return Promise.resolve(resultado()).then(a,b); },
      }; return q;
    },
    async rpc(nome,p) {
      const colecao = nome === 'painel_registro_gravar' ? p.p_colecao : nome === 'painel_ativo_restaurar' ? 'ativo_lixeira' : 'ativo';
      const anterior = linhas.find(r => r.colecao === colecao && r.id === p.p_id);
      if (JSON.stringify(anterior?.registro || null) !== JSON.stringify(p.p_anterior || null)) return { data: null, error: { code: '40001', message: 'O cadastro mudou. Atualize.' } };
      if (nome === 'painel_registro_gravar') {
        if (anterior) anterior.registro = structuredClone(p.p_registro);
        else linhas.push({ colecao: p.p_colecao, id: p.p_id, registro: structuredClone(p.p_registro) });
        return { data: structuredClone(p.p_registro), error: null };
      }
      if (nome === 'painel_documento_retirar') {
        linhas.push({ ...anterior, colecao: 'ativo_lixeira', registro: { ...anterior.registro, _apagadoEm: new Date().toISOString() } });
      } else if (nome === 'painel_ativo_restaurar') {
        if (linhas.some(r => r.colecao === 'ativo' && r.id === p.p_id)) return { data: null, error: { code: '23505', message: 'Cadastro já restaurado.' } };
        const restaurado = { ...anterior.registro }; delete restaurado._apagadoEm;
        linhas.push({ ...anterior, colecao: 'ativo', registro: restaurado });
      } else return { data: null, error: { message: 'Ação não implementada na simulação.' } };
      linhas.splice(linhas.indexOf(anterior),1); return { data: true, error: null };
    },
    storage: { from() { return {
      async upload(chave,bytes,opts) { if (arquivos.has(chave)) return { error: { message: 'Arquivo já cadastrado.' } }; arquivos.set(chave,{ bytes: new Uint8Array(bytes), mime: opts.contentType }); return { error: null }; },
      async download(chave) { const a = arquivos.get(chave); return { data: a ? new Blob([a.bytes],{type:a.mime}) : null, error: a ? null : {message:'Arquivo ausente na simulação.'} }; },
      async remove(chaves) { chaves.forEach(k => arquivos.delete(k)); return { error: null }; },
    }; } },
  };
}
export { bancoMemoria as bancoDocumentosDemo, prepararFisicos as prepararDocumentosDemo };
// Mantém o mesmo cadastro fictício entre Acompanhamento e os vínculos dos kits.
export function sincronizarLicitacoesDocumentosDemo(itens){
 for(const item of itens){
  const existente=linhas.find(r=>r.colecao==='ativo'&&r.id===item.id);
  if(existente)existente.registro=structuredClone(item);
  else linhas.push({colecao:'ativo',id:item.id,registro:structuredClone(item)});
 }
}
const responder = (dados,status=200) => new Response(JSON.stringify(dados),{status,headers:{'Content-Type':'application/json'}});
const actions = new Set(['listarDocumentos','salvarControle','renovarControle','lerVersaoDocumento','removerControle','lixeiraDocumentos','restaurarControle','salvarTitular','salvarRequisito','previaDocumentos']);
export async function respostaDocumentos(corpo,sessao,bens) {
  if (!actions.has(corpo.action)) return null;
  prepararFisicos(bens);
  try {
    return await atenderDocumentos({ sb: bancoMemoria(), sessao, corpo, resposta: responder, quem: 'Conta de demonstração', revalidarSessao:async()=>{}, pessoasRH: async () => structuredClone(pessoas), bytesParaB64: bytes => btoa(Array.from(new Uint8Array(bytes),b => String.fromCharCode(b)).join('')) });
  } catch (e) { return responder({ok:false,erro:e.message},e.status || 409); }
}
export function agendaDocumentosDemo(mes,sessao,bens) {
  prepararFisicos(bens);
  return vencimentosDocumentos(linhas.filter(r => r.colecao === 'ativo').map(r => r.registro),linhas.filter(r => r.colecao === 'documentos_titulares').map(r => r.registro),sessao,mes,bens);
}
