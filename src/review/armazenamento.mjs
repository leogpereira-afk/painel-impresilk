// Cenário sintético incluído exclusivamente no build de revisão.
let registro;
export function medicaoExemplo(registrar){
  const agora=Date.now(),dia=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
  const em=ms=>new Date(agora-ms).toISOString();
  const sistemas=['painel','pcp','rh','dre','brief','compras','pops','vof'];
  const d={dia:dia(agora),versao:1,coletadoEm:em(0),bancoBytes:720000000,arquivosBytes:600000000,
    tabelas:[{sistema:'painel',tabela:'painel_ordens',bytes:120000000,indices:15000000,quantidade:1},
      {sistema:'pcp',tabela:'pcp_registros',bytes:88000000,indices:7000000,quantidade:1}],
    objetos:[{sistema:'pcp',pasta:'pcp-arquivos',tipo:'imagem',quantidade:300,maior:4100000,bytes:400000000},
      {sistema:'pops',pasta:'pops-escola-letras',tipo:'video',quantidade:14,maior:24000000,bytes:200000000}],
    backups:Object.fromEntries(sistemas.filter(id=>id!=='vof').map((id,i)=>[id,{ok:id!=='pcp',em:em((2+i)*3600000),ultimoValido:em(26*3600000)}])),
    alteracoes:Object.fromEntries(sistemas.map((id,i)=>[id,em((1+i)*2160000)])),
    tempoMs:180,exemplo:true,infra:{coletadoEm:em(0),disco:{usado:1700000000,capacidade:8000000000,livre:6300000000},ram:{usado:800000000,capacidade:1000000000,livre:200000000}},
    historico:[7,30].map(n=>({dia:dia(agora-n*86400000),coletado_em:em(n*86400000),arquivos_bytes:600000000-n*4000000,banco_bytes:720000000-n*1000000,por_sistema:{pcp:400000000-n*4000000,pops:200000000}}))
  };
  if(registrar && registro?.dia!==d.dia){registro={dia:d.dia,coletado_em:d.coletadoEm,banco_bytes:d.bancoBytes,arquivos_bytes:d.arquivosBytes};d.registrou=true}
  if(registro?.dia===d.dia)d.historico.push(registro);
  return d;
}
