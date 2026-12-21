import { atenderDocumentos } from '../_shared/documentos-handler.mjs';
import { dia, empresa, hoje, inclui, negar, normal, texto } from './acesso.mjs';
import { validarCRLV, ehControleCRLV, arquivoCRLVNoDrive, placa } from '../_shared/financeiro-crlv.mjs';

// A origem aplica as permissões de documento, titular, histórico e patrimônio.
// O recorte financeiro usa apenas o nível empresarial e só duas ações de leitura.
function origem(sb,corpo,revalidarSessao) {
  return atenderDocumentos({
    sb, corpo, revalidarSessao, sessao:{perms:['documentos']},
    pessoasRH:async () => [], resposta:valor => valor,
    bytesParaB64:bytes => bytes, // binário interno, nunca serializar
  });
}
const ativo = d => ['ativo','renovacao'].includes(d.estado);
const validoId = id => typeof id === 'string' && /^[\w-]{1,180}$/.test(id);
const automotivas = ['crlv / licenciamento','ipva','seguro','inspecao veicular','veiculos / frota','veiculo'];
const categorias = new Set([
  ...automotivas,
  'cartao cnpj','inscricao estadual','inscricao municipal','sicaf','crc / cadastro de fornecedor','cagef',
  'empresarial / predial','equipamentos','responsabilidade civil','transporte de carga','incendio',
  'cnd federal','cnd estadual','cnd municipal','crf do fgts','certidao trabalhista',
  'certidao de falencia e recuperacao judicial','alvara de funcionamento','licenca ambiental',
  'licenca sanitaria','garantia de proposta','contrato','boleto','nota fiscal','danfe','nfs-e','nf-e',
]);
const fiscal = ['nota fiscal','danfe','nfs-e','nf-e'];
const guardar = d => [d.id,d.titularId,d.atualizadoEm,d.versoes?.at(-1)?.id,d.identificacao,d.ativoIds,d.validade];

export function recortarDocumentos({itens,bens,requisitos,titulares},recorte,acesso) {
  const donos = new Map(titulares.filter(t => t.tipo === 'empresa' && validoId(t.id)).map(t => [t.id,empresa(t.nome)]));
  const permitida = d => categorias.has(normal(d.categoria)) && (!fiscal.includes(normal(d.categoria)) || acesso.fiscal);
  const controles = itens.filter(d => ativo(d) && d.titularTipo === 'empresa' &&
    inclui(recorte,donos.get(d.titularId)) && validoId(d.id) && permitida(d) &&
    (normal(d.categoria) !== 'crlv / licenciamento' || ehControleCRLV(d)));
  const veiculos = [], documentos = [], arquivos = new Map();
  const fichas = new Map();
  const frota = bens.filter(v => v.tipo === 'veiculo' && v.disponivel && validoId(v.id));
  for (const v of frota) {
    const ligados = itens.filter(d => ativo(d) && d.ativoIds?.includes(v.id));
    const titularesBem = new Set(ligados.map(d => d.titularId));
    const titularId = ligados[0]?.titularId;
    if (titularesBem.size !== 1 || !inclui(recorte,donos.get(titularId))) continue;
    const aplicaveis = requisitos.filter(r => r.estado === 'aplicavel' && r.titularId === titularId);
    const exigido = r => controles.find(d => d.id === r.documentoId && d.titularId === titularId && d.categoria === r.categoria);
    const obrigatorios = aplicaveis.filter(r => exigido(r)?.ativoIds?.includes(v.id)).map(r => r.documentoId);
    // Sem ID do bem, a exigência pode pertencer a qualquer carro deste titular.
    const pendencia = aplicaveis.some(r => automotivas.includes(normal(r.categoria)) &&
      !exigido(r)?.ativoIds?.some(i => frota.some(b => b.id === i)));
    const numero = placa(v.especificacao?.placa);
    const conflito = !numero || frota.some(b => b.id !== v.id && placa(b.especificacao?.placa) === numero) ||
      v.inventario?.length > 1 || v.inventario?.some(b => b.situacao === 'baixado');
    const ficha = {
      id:v.id, tipo:'veiculo', nome:texto(v.nome), titularId, empresa:donos.get(titularId),
      especificacao:{placa:texto(v.especificacao?.placa),ano:texto(v.especificacao?.ano),marcaModelo:texto(v.especificacao?.marcaModelo)},
      obrigatorios, disponivel:v.disponivel, ...(conflito ? {vinculo:'conflito'} : {}),
      ...(pendencia ? {pendencias:['Exigência de veículo sem vínculo confirmado.']} : {}),
    };
    veiculos.push(ficha);
    fichas.set(v.id,ficha);
  }
  for (const d of controles) {
    const ficha = fichas.get(d.ativoIds?.[0]);
    const crlv = ehControleCRLV(d) ? validarCRLV(ficha,itens,hoje(),dia) : null;
    const ano = crlv?.ano;
    const duvida = (crlv && (crlv.nivel !== 'conferido' || crlv.conferirIdentificacao ||
      ficha?.titularId !== d.titularId || ano !== hoje().slice(0,4))) ||
      d.ativoIds?.some(i => bens.some(v => v.id === i && v.tipo === 'veiculo') && !fichas.has(i));
    const ultima = d.versoes?.at(-1);
    const pdf = d.temArquivo === true && (ultima ? ultima.arquivo?.mime === 'application/pdf' :
      /\.pdf$/i.test(d.arquivoNome)) && (!ultima || ((ultima.validade || '') === (d.validade || '') &&
      (ultima.emissao || '') === (d.emissao || '')));
    const drive = !d.temArquivo && arquivoCRLVNoDrive(d);
    const disponivel = !duvida && (pdf || drive);
    if (disponivel) arquivosInternos(arquivos,d,drive);
    const consulta = crlv?.nivel === 'conferido' && crlv.motivo.match(/(\d\d)\/(\d\d)\/(\d{4})$/);
    documentos.push({
      id:d.id, nome:texto(d.nome), categoria:texto(d.categoria), tipo:d.tipo,
      titularId:d.titularId, empresa:donos.get(d.titularId), estado:d.estado,
      ativoIds:d.ativoIds.filter(i => fichas.has(i)), responsavel:texto(d.responsavel),
      origem:'Documento & Seguros', estabelecimento:texto(d.estabelecimento),
      emissao:dia(d.emissao), validade:dia(d.validade), semVencimento:d.semVencimento === true && !d.validade,
      alertaDias:d.alertaDias ?? 30, temArquivo:!!disponivel, arquivoId:disponivel ? d.id : null,
      drive:!!drive, versao:d.versoes.length || null,
      versoes:d.versoes.slice(0,-1).map(v => ({validade:dia(v.validade)})),
      ...(duvida ? {vinculo:'conflito'} : {}),
      ...(crlv ? {crlv, exercicio:ano, identificacao:texto(d.identificacao),
        conferidoEm:consulta ? [consulta[3],consulta[2],consulta[1]].join('-') : null} : {}),
    });
  }
  for (const r of requisitos) {
    if (r.estado !== 'aplicavel' || !inclui(recorte,donos.get(r.titularId)) ||
        !permitida(r) || r.documentoId || !validoId(r.id)) continue;
    documentos.push({id:'requisito-'+r.id,nome:texto(r.categoria),categoria:texto(r.categoria),
      tipo:'documento',estado:'ativo',ativoIds:[],titularId:r.titularId,empresa:donos.get(r.titularId),
      estabelecimento:texto(r.estabelecimento),classificacaoPendente:true});
  }
  return {documentos,veiculos,arquivos};
}

function arquivosInternos(arquivos,d,drive) {
  // O cliente só recebe o ID do controle. A versão e o caminho vêm da origem.
  const token = drive && d.linkOficial.match(/\/file\/d\/([\w-]+)\//)?.[1];
  arquivos.set(d.id, {versao:JSON.stringify(guardar(d)), idVersao:d.versoes?.at(-1)?.id, drive:token ? 'https://drive.google.com/file/d/'+token+'/view' : null});
}

async function acervo(sb,recorte,acesso,revalidarSessao) {
  const dados = await origem(sb,{action:'listarDocumentos'},revalidarSessao);
  return recortarDocumentos(dados,recorte,acesso);
}
export async function consultarDocumentos(sb,recorte,acesso,revalidarSessao) {
  const {documentos,veiculos,arquivos} = await acervo(sb,recorte,acesso,revalidarSessao);
  // O indicador verde de um CRLV exige existência do PDF vigente no bucket.
  // Para Drive o acesso continua sujeito ao login na origem.
  const pendentes = documentos.filter(d => d.crlv && d.arquivoId && !d.drive);
  for (let n = 0; n < pendentes.length; n += 4) {
    await Promise.all(pendentes.slice(n,n+4).map(async d => {
      const versao = arquivos.get(d.id).idVersao;
      if (versao && !validoId(versao)) return;
      const pasta = versao ? 'documentos/' + d.id : '';
      const nome = versao || d.id;
      try {
        const {data,error} = await sb.storage.from('painel-arquivos').list(pasta, {search:nome,limit:5});
        const pdf = !error && data?.find(a => a.name === nome && a.id);
        d.arquivoAcessivel = !!pdf && pdf.metadata?.mimetype === 'application/pdf' && Number(pdf.metadata.size)>0;
      } catch { d.consultaFalhou = true; }
    }));
  }
  return {documentos,veiculos,fonte:{nome:'Documentos',situacao:'parcial',atualizadoEm:new Date().toISOString(),
    detalhe:'Consulta ao acervo empresarial. Prazos ou requisitos não confirmados exigem revisão.'}};
}

export async function abrirCopia(sb,recorte,arquivoId,baixar,acesso,revalidarSessao) {
  const anterior = (await acervo(sb,recorte,acesso,revalidarSessao)).arquivos.get(arquivoId);
  if (!anterior) negar();
  if (anterior.drive) {
    if (baixar) negar();
    return {drive:anterior.drive};
  }
  const resposta = await origem(sb,{action:'lerVersaoDocumento',id:arquivoId},revalidarSessao)
    .catch(() => negar());
  const pdf = resposta.base64;
  if (resposta.mime !== 'application/pdf' || !(pdf instanceof ArrayBuffer) ||
      new TextDecoder().decode(pdf.slice(0,5)) !== '%PDF-') negar();
  // Reavalia titular, versão, placa e vínculos se houve uma renovação durante o download.
  const atual = (await acervo(sb,recorte,acesso,revalidarSessao)).arquivos.get(arquivoId);
  if (!atual || atual.drive || anterior.versao !== atual.versao) negar();
  return {pdf};
}
