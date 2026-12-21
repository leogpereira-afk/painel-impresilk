// Somente no modo local de revisão. Todas as operações e referências são inventadas.
import { hojeBrasilia, deslocar } from '../lib/financeiro/operacao.js';
import {exemploFiscal} from './financeiroFiscal.js';
import {exemploConferencia} from './financeiroConferencia.js';

function amostraPDF(id){
  const ref=String(id).normalize('NFD').replace(/[^\w-]/g,'').slice(0,50);
  const conteudo='BT /F1 18 Tf 60 750 Td (IMPRESILK  /  PREVIA LOCAL) Tj 0 -55 Td (Exemplo de acesso a um documento) Tj 0 -40 Td /F1 13 Tf (Referencia ficticia '+ref+') Tj 0 -35 Td (Sem valor fiscal ou documental.) Tj ET';
  const objetos=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+conteudo.length+' >>\nstream\n'+conteudo+'\nendstream'];
  let pdf='%PDF-1.4\n', indice='xref\n0 6\n0000000000 65535 f \n';
  objetos.forEach((obj,i)=>{indice+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  return new Blob([pdf+indice+'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n'+pdf.length+'\n%%EOF'],{type:'application/pdf'});
}
export function respostaFinanceira(sessao,{acao,empresa,arquivoId,baixar},hoje=hojeBrasilia()){
  const pode=p=>sessao.permissoes.includes(p);
  const acesso={usuario:sessao.usuario,pessoas:pode('financeiro-pessoas'),fiscal:pode('financeiro-fiscal'),conferencia:pode('financeiro-conferencia'),documentos:pode('financeiro-documentos')||pode('documentos'),bancos:pode('bancos'),exportar:pode('financeiro-exportar')};
  if(sessao.usuario!=='operador-exemplo'||!pode('financeiro')) throw Error('Simulação sem acesso.');
  if(acao==='acesso')return {acesso};
  if(acao==='arquivo'){
    if((baixar&&!acesso.exportar)||!acesso.documentos)throw Error('Acesso restrito.');
    return amostraPDF(arquivoId);
  }
  const dia=n=>deslocar(hoje,n);
  const clientes=['Horizonte Eventos','Ateliê Ipê','Estúdio Violeta','Mercado das Artes','Casa Farol','Instituto Parque','Vitrine Sul','Rede Travessia'];
  const fornecedores=['Lâminas do Vale','Oficina Central','Cemig · unidade de teste','Transportes Cedro','Gráfica Oficina','Conexão Digital','Polímeros Norte','Metal do Cerrado'];
  const titulos=[],vendas=[];
  const novo=(tipo,n,i,d,v,pago=0,op={})=>{
    const receber=tipo==='receber', empresa=op.empresa||(i%3===1?'universo':'impresilk');
    const nome=(receber?clientes:fornecedores)[i], id=(receber?'R':'P')+'-'+n, pessoaId=(receber?'cli':'for')+i;
    const banco=op.banco||'Sicoob', forma=op.forma||['Pix','Boleto','Transferência'][i%3], emissao=dia(Math.min(0,d-1));
    const parcial=pago>0&&pago<v;
    const t={id,empresa,nome,pessoaId,tipo,forma,banco,parcela:'1/1',emissao,vencimento:dia(d),competencia:emissao.slice(0,7),valor:v,saldo:Math.round((v-pago)*100)/100,juros:0,abatimento:0,
      os:receber?String(n):null,pedido:!receber?'PC-'+n:null,compraConfirmada:!receber,documento:'NF '+n,arquivoId:acesso.documentos?'demo-'+id:null,
      responsavel:n%3===0?'equipe-teste':sessao.usuario, vendedor:receber?'Equipe Comercial':null, ultimaCobranca:receber&&d<0?dia(-1):null,
      centro:'Produção',conta:receber?'1.1.1.7.2 · MDF 6 mm':'2.9.4.3.2 · MDF 6 mm',contaId:'plano-'+tipo,centroId:'cc-02',versaoPlano:'Teste 01',classificacaoValidada:true,
      baixasCompletas:true,baixas:pago?[{id:'demo-b-'+n,data:dia(parcial?Math.min(0,d):0),valor:pago,principal:pago,banco,forma}]:[],...op};
    titulos.push(t);
    if(receber)vendas.push({id:'v-'+n,os:t.os,cliente:nome,clienteId:pessoaId,empresa,banco,data:emissao,valor:v,margem:Math.round(v*28)/100});
  };
  novo('pagar',301,0,0,5270);
  novo('pagar',302,2,0,1650.45,0,{conta:'2.4.3 · Energia',uc:'000123',centro:'Administração',classificacaoValidada:false,arquivoId:acesso.documentos?'demo-fatura':null});
  novo('pagar',303,3,-2,2590,0,{conta:'2.8.9.4 · Frete',faltaDocumento:true,arquivoId:null,classificacaoValidada:false});
  novo('pagar',304,4,0,1420,0,{conta:'2.8.9.3 · Gráfica rápida'});
  novo('pagar',305,6,1,3860,3860);
  novo('receber',401,0,0,14580);
  novo('receber',402,1,0,4820,1200);
  novo('receber',403,3,0,2540.50);
  novo('receber',404,4,0,1590);
  novo('receber',405,6,0,5050,5050);
  novo('receber',101,0,0,1000,1000,{forma:'Crédito à vista',banco:'Stone'});
  novo('receber',102,1,0,560,560,{forma:'Crédito à vista'});
  [4,10,21,37,66,101].forEach((d,i)=>novo('receber',410+i,i,-d,[5360,3800,2610,1200,850,420][i],i===0?900:0));
  [7220,3040,5200,8900,0,3140,6200,4900,10200,6800,3550,0,5600].forEach((v,i)=>{
    if(v)novo('receber',501+i,i%8,i+1,v);
    if(i!==6)novo('pagar',601+i,i%8,i+1,[3180,1800,3860,2300,1600,4950,0,1140,3400,4890,6400,2690,2110][i]);
  });
  const protestos=[{id:'caso-1',tituloId:'R-415',tipo:'receber',empresa:'impresilk',situacao:'Protesto confirmado',cartorio:'Cartório de demonstração',protocolo:'SIM-125',data:dia(-14),custas:48,evidencia:'Comprovante fictício',proxima:'Conferir retorno do cartório'}];
  const eventos=acesso.pessoas?['Colaborador A','Colaboradora B','Colaborador C'].flatMap((nome,i)=>['Adiantamento','Reembolso','Horas extras','Encargos patronais','Custo por competência'].map((rubrica,j)=>({id:'e-'+i+'-'+j,pessoaId:'demo-'+i,vinculoConfirmado:true,empresa:i===2?'universo':'impresilk',nome,setor:['Produção','Atendimento','Instalação'][i],competencia:hoje.slice(0,7),rubrica,valor:[1200+i*75,150+i*10,135,340,3420][j],banco:'Sicoob',data:j===2?null:hoje,pendente:j===2,encargo:j===3,custoCompetencia:j===4,arquivoId:acesso.documentos?'demo-evento-'+i+j:null}))):[];
  const dados={acesso,titulos,vendas,eventos,protestos,completo:{receber:true,pagar:true},fontes:['Mubisys','Bancos','RH','Fiscal','Documentos'].map((nome,i)=>({nome,atualizadoEm:hoje+'T0'+(8-i)+':15:00-03:00',situacao:i===1?'parcial':'ok',detalhe:i===1?'Somente cartões com OFX demonstrativo.':'Exemplo local'})),...exemploConferencia(hoje),...exemploFiscal(hoje)};
  if(!acesso.fiscal)Object.assign(dados,{notas:[],empresas:[]});
  if(!acesso.documentos)Object.assign(dados,{veiculos:[],documentos:[]});
  if(!acesso.conferencia)Object.assign(dados,{cartoes:[],regras:[]});
  if(empresa!=='todas')for(const campo of ['titulos','vendas','eventos','protestos','cartoes','regras','notas','documentos','veiculos','empresas'])
    dados[campo]=dados[campo].filter(x=>x.empresa===empresa);
  return dados;
}
