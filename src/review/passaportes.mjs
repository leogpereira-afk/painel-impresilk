import { exemplosIndustrias } from './industrias.mjs';
import { SERVICOS } from '../lib/passaporte-industrial.mjs';

export function previaIndustrial(hoje) {
  const dia = n => new Date(Date.parse(hoje+'T12:00:00Z') + n*86400000).toISOString().slice(0,10);
  const nomes=['Ana Lima','Rafael Reis','Camila Luz','João Alves','Marina Dias','Ícaro Ribeiro','Sofia Melo','Lucas Ramos','Nina Pereira','Diego Lopes','Alice Cardoso','Artur Silva'];
  const rh=nomes.map((nome,i)=>({id:'rh-'+i,nome,ativo:i!==11,
    setor:['Instalação','Montagem','Serralheria','Produção'][i%4],
    cargo:['Instaladora','Montador','Serralheira','Operador de CNC'][i%4],
    competencias:[i%2?'Montagem':'Sinalização','Comunicação visual']}));
  const ex=exemplosIndustrias(hoje);
  const unidades=['Aurora','Metalvale','Veredas','Aurora','Horizonte'].map((nome,i)=>({
    ...(ex[[0,2,1][i]]||{setores:['Engenharia','Marketing'],produtos:[],contatos:[],uf:'MG',cidade:'Montes Claros'}),
    id:'demo-'+i,nome,unidade:['Matriz','Usina Sul','Pirapora','Filial Norte','Fábrica 2'][i],cnpj:'',
    status:i===4?'andamento':'homologado',origem:'Demonstração',dataHomologacao:i===4?'':dia(-90),
    validade:i===4?'':dia([148,83,127,26,0][i]),protocolo:i===4?'':'EX-0'+(i+34),
    responsavel:'Comercial',requisitos:['NR-01','NR-06','NR-07',...(i===1?['NR-10']:[])],
  }));
  const pessoas=rh.slice(0,8).map(({id},i)=>({
    id,competencias:[],treinamentos:['NR-01','NR-06','NR-07','NR-35','Altura','NR-10','NR-18','NR-12','PEMT']
      .filter(k=>!(i%3===2&&k==='NR-10') && !(i===7&&k==='NR-35'))
      .map((nome,j)=>({id:'demo-'+i+'-'+j,nome,semVencimento:false,emissao:dia(-116),
        validade:dia(i===2&&j===3?9:i===1&&j===2?21:i===6&&j===1?-3:i===4&&j===7?45:85+12*j+i),
        comprovante:'Exemplo '+i+'-'+j})),
    habilitacoes:unidades.filter((_,j)=>!((j>2&&i%3===1)||(j===2&&i===7))).map(u=>{
      const j=unidades.indexOf(u);
      const status=j===4||i===4&&j===0||i===0&&j===2?'pendente':i===5&&j===0?'bloqueado':i===3&&j===2?'na':'aprovado';
      return {unidadeId:u.id,status,validade:status==='aprovado'?dia(i===0&&j===1?6:105+i*5):'',
        integracao:dia(-58),comprovante:status==='aprovado'?'Protocolo de exemplo '+i+j:'',
        observacao:'',servicos:Object.keys(SERVICOS)};
    }),
  }));
  const equipamentos=['Plataforma elevatória','Kit de ferramentas','Guincho elétrico'].map((nome,i)=>({
    id:'eq-'+i,nome,codigo:'EQ-0'+(i+1),validade:dia([125,34,-8][i]),comprovante:'Inspeção simulada',unidades:unidades.slice(0,3).map(u=>u.id),
  }));
  return {rh,versao:1,podeEditar:true,historico:[{versao:1,autor:'Demonstração',motivo:'Carga de exemplos',salvoEm:hoje+'T14:00:00Z'}],
    dados:{unidades,pessoas,equipamentos,custos:{'NR-10':280,'NR-35':210},equipes:[
      {id:'e1',nome:'Equipe Norte',unidadeId:unidades[1].id,servico:'Sinalização',inicio:dia(2),fim:dia(3),quantidade:2,extras:[],equipamentoIds:[],pessoaIds:['rh-3','rh-4'],observacao:''},
    ]}};
}
