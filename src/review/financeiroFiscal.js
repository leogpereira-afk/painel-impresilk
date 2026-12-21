// Somente dados inventados para a revisão local. Nenhum arquivo externo.
import { amostraFiscal } from './fiscal.mjs';

export function exemploFiscal(hoje) {
  const dia = d => new Date(Date.parse(hoje) + d * 86400000).toISOString().slice(0, 10);
  const mes = hoje.slice(0,7), ano = hoje.slice(0,4);
  const base = amostraFiscal();
  const empresas = ['impresilk','universo'].map((empresa,i) => ({
    empresa, cnpj:'CNPJ demonstrativo ' + (i+1),
    ...(i === 0 ? {regime:'Simples Nacional', inicio:'2025-01-01', validade:ano + '-12-31',
      fonte:'Termo de opção de exemplo', regrasValidadas:[mes]} : {}),
    meses:base.filter(m => m.empresa === empresa && m.mes <= mes)
      .map(m => m.mes === mes ? {...m, ate:hoje} : m),
  }));
  const veiculos = ['impresilk', 'universo'].map((empresa, i) => ({
    id:'veiculo-'+i, empresa, titularId:'titular-'+i, nome:'Furgão compacto', tipo:'veiculo',
    especificacao:{placa:i ? 'DEM2A02' : 'DEM1A01', ano: i ? '2023/2024' : '2022/2023'},
    obrigatorios:['crlv-'+i, 'seguro-'+i, 'ipva-'+i],
  }));
  const comum = {tipo:'documento', estado:'ativo', conferido:true, temArquivo:true, emissao:dia(-90),
    responsavel:'Equipe financeira', versao:1, origem:'Documento & Seguros', conferidoEm:hoje};
  const frota = veiculos.flatMap((v, i) => {
    const doc = {...comum, empresa:v.empresa, titularId:v.titularId, ativoIds:[v.id], identificacao:v.especificacao.placa};
    return [
      {...doc,id:'crlv-'+i, nome:'CRLV-e '+ano, exercicio:ano, categoria:'CRLV / licenciamento', validade:dia(180),
        observacao:'Consulta de '+hoje.split('-').reverse().join('/')+'. CRLV '+ano+' conferido no Portal MG.'},
      {...doc,id:'seguro-'+i, tipo:'seguro', categoria:'Veículos / frota', nome:'Seguro da frota', validade:dia(i ? 7 : 120),
        versao:2, versoes:[{id:'anterior-'+i, validade:dia(-91)}]},
      {...doc,id:'ipva-'+i, nome:'Comprovante de IPVA', categoria:'IPVA', semVencimento:true},
    ];
  });
  const doc = {...comum, empresa:'impresilk', titularId:'titular-0'};
  const documentos = [...frota,
    {...doc, id:'cnd', nome:'Certidão estadual', categoria:'CND Estadual', validade:dia(-2), estabelecimento:'Sede'},
    {...doc, id:'alvara', nome:'Alvará de funcionamento', validade:hoje, categoria:'Alvará', estabelecimento:'Sede'},
    {...doc, id:'contrato', nome:'Contrato da O.S. 9001', categoria:'Contrato', semVencimento:true},
    {...doc, id:'contrato-2', nome:'Termo de entrega da O.S. 9002', categoria:'Entrega', semVencimento:true,
      ausente:true, temArquivo:false, conferido:false},
  ].map(d => ({...d, arquivoAcessivel:d.temArquivo, arquivoId:d.temArquivo ? 'previa-'+d.id : null}));
  const operacao = { data:hoje, prazo:hoje, empresa:'impresilk', operacao:'produto', responsavel:'Equipe fiscal',
    regimeConferido:true, obrigacao:true, entrega:dia(-1), documentado:0, contrato:'CT 18', documentoIds:['contrato'] };
  const notas = [
    {...operacao,id:'nf-1', os:'9001', cliente:'Papelaria Exemplo', valor:4800, documentado:1200,
      numero:'NF-e parcial 0100', itens:[{nome:'Material de exposição', unidade:'un', quantidade:10, valor:4800, ncm:'12345678', ncmValidado:true,
        xml:'Entrada 010', cfop:'Conferido', cst:'Conferido'}]},
    {...operacao,id:'nf-2', os:'9002', cliente:'Loja Modelo', valor:3200, itens:[{nome:'Fachada com instalação'}],
      operacao:'mista', documentoIds:['contrato-2'], motivo:'Conferir a entrega, os materiais e a natureza da instalação.'},
    {...operacao,id:'nf-3', os:'9003', cliente:'Galeria Modelo', valor:2250, itens:[{nome:'Placas'}],
      documentoIds:[], contrato:null, motivo:'Falta contrato e comprovante de entrega.'},
    {...operacao,id:'nf-4', os:'9004', cliente:'Ateliê Exemplo', valor:760, documentado:760, numero:'NFS-e 0101',
      operacao:'servico', empresa:'universo', autorizada:true, obrigacao:false, itens:[{nome:'Serviço de instalação'}], contrato:null, documentoIds:[]},
    {...operacao,id:'nf-5', os:'9005', cliente:'Estúdio Modelo', valor:940, estado:'substituida', numero:'NF-e 0102',
      obrigacao:false, contrato:null, documentoIds:[], itens:[{nome:'Lona impressa'}]},
  ];
  return {empresas, notas, documentos, veiculos};
}
