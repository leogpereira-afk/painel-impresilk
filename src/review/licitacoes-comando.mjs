import {statusComando} from '../../supabase/functions/_shared/licitacoes-comando.mjs';
import {diaBrasilia} from '../lib/licitacoes-cadastros.mjs';

// Cenário opcional da prévia. Entidades, valores, processos e endereços fictícios.
// A data civil vem de Brasília. O deslocamento em UTC evita adiantá-la em outro fuso.
export function fichasComandoDemo(agora=new Date()) {
  const base=Date.parse(diaBrasilia(agora)+'T12:00:00Z');
  const dia=n=>new Date(base+n*86400000).toISOString().slice(0,10);
  const em=(n,h)=>dia(n)+'T'+h;
  const cultura='Fundação Cultural do Vale das Orquídeas';
  const campus='Instituto Intermunicipal do Alto Pinhão';
  const esporte='Secretaria de Esportes de Vila Safira';
  const banner={produto:'Banner com bastões',material:'Lona fosca',espessura:'440 g/m²',
    acabamento:'Bastões e cordão',instalacao:'nao',quantidade:240,municipio:'Vila Safira',uf:'MG',distanciaKm:62};
  const placa={produto:'Placa de orientação',material:'ACM',espessura:'3 mm',acabamento:'Recorte e vinil',
    instalacao:'sim',quantidade:40,municipio:'Mirante do Alecrim',uf:'GO',distanciaKm:310};
  const adesivo={produto:'Adesivo de vitrine',material:'Vinil branco',espessura:'0,08 mm',
    acabamento:'Recorte eletrônico',instalacao:'nao',quantidade:90,municipio:'Lagoa das Andorinhas',uf:'BA',distanciaKm:185};

  function ficha(n,nome,identificacao,etapa,produto,referencia,diaSessao,proximaAcao,extras={},acomp={}) {
    const raiz=`https://example.org/previa/${n}/`;
    const status=statusComando(etapa);
    const processo=`SIM-${100+n}/${dia(diaSessao).slice(0,4)}`;
    const envio=['enviada','ganha','perdida'].includes(status);
    const comando={
      versao:1,etapa,natureza:'disputa',processo,item:'1',codigoItem:'VIS-'+(700+n),criterio:'unitario',loteCompleto:'nao',
      ...produto,totalPublicado:Math.round(referencia*produto.quantidade*100)/100,preco:{unidade:'m²',referencia},
      dataBase:dia(diaSessao-16),conferidoEm:em(diaSessao-12,'14:30'),
      propostaEm:em(diaSessao,'09:00'),sessaoEm:em(diaSessao,'09:40'),fonteEdital:raiz+'edital',portalUrl:raiz+'sala',
      ...(envio?{envioEm:em(diaSessao-1,'16:30'),protocolo:'SIM-ENVIO-'+n,comprovanteUrl:raiz+'recibo'}:{}),
      ...(extras.resultadoEm?{situacaoResultado:'homologado',fonteResultado:raiz+'resultado',
        valorVencedor:Math.round(produto.quantidade*extras.precoVencedor*100)/100}:{}),
      ...extras,
    };
    return {
      id:'demo-comando-'+n,tipo:'licitacao',nome,identificacao,edital:processo,
      categoria:comando.natureza==='credenciamento'?'Credenciamento':'Pregão eletrônico',
      responsavel:n<=2?'Equipe de propostas':status==='ganha'?'Gestão de contratos':'Equipe comercial',
      status,validade:dia(diaSessao),hora:comando.sessaoEm.slice(11),url:comando.portalUrl,valor:comando.totalPublicado,
      acompanhamento:{proximaAcao,checklist:[],...acomp},comando,
    };
  }

  return [
    ficha(1,'Banners para o festival de inverno',cultura,'precificacao',banner,106.5,2,
      'Confirmar o custo da menor remessa e validar o kit',{
        esclarecimentoEm:em(1,'15:00'),impugnacaoEm:em(1,'15:00'),habilitacao:'apta',habilitacaoConfirmadaEm:dia(-2),
        atestado:'ok',exclusividade:'dispensado',amostra:'dispensado',visita:'dispensado',garantiaExigida:'ok',
        diasEntrega:8,prazoPagamento:'30 dias após o aceite',fontePreco:'https://example.org/previa/1/cotacao',
        justificativaPreco:'Frete por viagem. Mesma área com duas ou seis peças no pedido mínimo.',
        preco:{unidade:'m²',referencia:106.5,lance:91.5,material:13,maoObra:8,impressao:9,embalagem:1,acabamento:4,
          instalacao:0,frete:80,deslocamento:0,hospedagem:0,alimentacao:0,administrativo:12,garantia:4,
          tributos:9,capitalMes:1.3,dias:30,margemMin:18,margemAlvo:25,
          cenarios:[{quantidade:6,pecas:2,viagens:1},{quantidade:6,pecas:6,viagens:1},{quantidade:24,pecas:8,viagens:1}]},
        avaliacao:{aderencia:95,habilitacao:85,logistica:75,capacidade:95,historico:80,mercado:70,
          justificativa:'Produção própria e material conhecido. A entrega mínima exige frete dedicado.'},
        pesos:{aderencia:20,habilitacao:15,logistica:15,capacidade:10,historico:10,mercado:10,margem:20},
      },{prazoAcao:dia(0),checklist:[{id:'sim-medidas',texto:'Revisar dimensões do anexo',feito:true}]}),
    ficha(2,'Sinalização dos laboratórios',campus,'analise',placa,534,2,
      'Escalar apoio para a segunda sala e confirmar o atestado',{
        propostaEm:em(2,'09:15'),sessaoEm:em(2,'09:55'),atestado:'pendente',visita:'pendente',habilitacao:'pendente',
        impedimento:'A instalação em altura ainda depende de vistoria.',retificacaoEm:em(-1,'10:00'),
      },{prazoAcao:dia(1)}),
    ficha(3,'Identificação das vitrines da feira local','Consórcio das Lagoas de Âmbar','analise',adesivo,68,7,
      'Validar a distribuição das ordens por município',{
        natureza:'credenciamento',credenciamentoEm:em(7,'17:00'),propostaEm:'',sessaoEm:'',
      },{prazoAcao:dia(3)}),
    ficha(4,'Placas do parque tecnológico',campus,'resultado',placa,495,-4,
      'Verificar a diligência e anexar a comprovação na ficha',{
        diligenciaEm:em(1,'11:30'),precoOfertado:474.25,
      },{prazoAcao:dia(0)}),
    ficha(5,'Banners dos jogos escolares',esporte,'execucao',banner,102,-79,
      'Confirmar o saldo vencido e a próxima entrega',{
        precoOfertado:85,precoVencedor:85,colocacao:1,resultadoEm:dia(-70),tipoContrato:'ata',
        contrato:'ATA-SIM-05',valorAta:20400,inicio:dia(-62),fim:dia(303),ordens:[
          {id:'10000000-0000-4000-9000-000000000051',numero:'PED-51',osNumero:'SIM-51',quantidade:60,
            solicitado:5100,executado:5100,faturado:5100,recebido:3100,custoReal:2870,
            solicitadaEm:dia(-53),entregaEm:dia(-43),entregueEm:dia(-45),notaFiscal:'NF-SIM-51',faturadaEm:dia(-44),
            vencimentoEm:dia(-14),recebidaEm:dia(-16),observacoes:'Primeira parcela recebida.'},
          {id:'10000000-0000-4000-9000-000000000052',numero:'PED-52',osNumero:'SIM-52',quantidade:24,
            solicitado:2040,executado:1020,faturado:0,recebido:0,custoReal:580,solicitadaEm:dia(-4),
            entregaEm:dia(4),entregueEm:dia(-1),observacoes:'Metade do pedido entregue. Aguardar aceite para faturar.'},
        ],
      },{prazoAcao:dia(0)}),
    ficha(6,'Banners do circuito de artes',cultura,'perdida',banner,99.8,-25,
      'Renegociar o transporte das remessas pequenas',{
        resultadoEm:dia(-18),precoOfertado:89.9,precoVencedor:82.35,colocacao:2,vencedor:'Estúdio Lume de Papel',
        motivoPerda:'Preço',licao:'Consolidar rotas somente se o prazo das ordens permitir.',
      }),
    ficha(7,'Banners para a corrida de rua',esporte,'perdida',banner,104,-51,
      'Separar o atestado com medidas por item',{
        resultadoEm:dia(-42),precoOfertado:84.25,precoVencedor:87.4,colocacao:3,vencedor:'Oficina Prisma do Vale',
        motivoPerda:'Atestado',licao:'Demonstrar o volume executado na unidade do edital.',
      }),
    ficha(8,'Adesivos para as bibliotecas','Rede de Leitura das Andorinhas','perdida',adesivo,74,-20,
      'Rever o custo do vinil e das viagens',{
        resultadoEm:dia(-12),precoOfertado:69.25,precoVencedor:61.5,colocacao:2,vencedor:'Ateliê Traço Dourado',
        motivoPerda:'Preço',
      }),
    ficha(9,'Sinalização do centro de pesquisa',campus,'recebida',placa,515,-108,
      'Comparar os custos finais ao orçamento',{
        resultadoEm:dia(-98),precoOfertado:485,precoVencedor:485,colocacao:1,tipoContrato:'contrato',
        contrato:'CT-SIM-09',inicio:dia(-92),fim:dia(-10),ordens:[
          {id:'10000000-0000-4000-9000-000000000091',numero:'PED-91',osNumero:'SIM-91',quantidade:40,
            solicitado:19400,executado:19400,faturado:19400,recebido:19400,custoReal:13860,notaFiscal:'NF-SIM-91',
            solicitadaEm:dia(-82),entregaEm:dia(-63),entregueEm:dia(-65),faturadaEm:dia(-64),
            vencimentoEm:dia(-34),recebidaEm:dia(-35)},
        ],
      },{valorContratado:19400}),
    ficha(10,'Sinalização do teatro municipal','Fundação Arboreto das Artes','ganha',placa,540,-10,
      'Obter a homologação oficial e confirmar o item vencedor',{}, {prazoAcao:dia(1)}),
    ficha(11,'Ambientação da mostra itinerante',cultura,'analise',banner,115,9,
      'Esclarecer a divergência e confirmar a exigência de lote completo',{
        criterio:'lote',lote:'B',loteCompleto:'sim',coberturaLote:'pendente',totalPublicado:27700,
      },{prazoAcao:dia(2)}),
  ];
}
