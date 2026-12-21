import { compararCobrancas } from '../../lib/calc/compararCobrancas.js';

const dinheiro = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const horario = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit',
});
export const real = n => dinheiro.format(n / 100).replace(/\u00a0/g,' ');
export const data = d => d.split('-').reverse().join('/');
export const momento = d => Number.isFinite(Date.parse(d)) ? horario.format(new Date(d)).replace(',',' às') : 'sem horário';
export const percentual = (v,total) => total ? (100*v/total).toFixed(1).replace('.',',')+'%' : '—';
export const quantidade = (n,os=false) => n + (os ? ' O.S.' : n===1?' título':' títulos');
export function referencia(l) {
  return [l.os && 'OS '+l.os.split('-').join(', '),l.nf && 'NF '+l.nf].filter(Boolean).join('  ·  ') || '—';
}
function empresas(secao) {
  const mapa=new Map();
  for (const grupo of secao.grupos) for (const l of grupo.linhas) {
    const nome=l.empresa==='—'?'Empresa a conferir':l.empresa;
    mapa.set(nome,(mapa.get(nome)||0)+l.centavos);
  }
  return [...mapa].sort((a,b)=>b[1]-a[1]).map(([empresa,valor])=>empresa+' '+real(valor)).join('   ·   ');
}

function bloco(r,chave,nome,subtitulo) {
  const secao=r[chave], os=chave==='os';
  const grupos=secao.grupos.map((g,i)=>{
    const ultima=g.linhas.at(-1);
    const texto=os?'mais antiga de '+data(ultima.data):'até '+g.linhas[0].dias+(g.linhas[0].dias===1?' dia':' dias')+' de atraso';
    return {...g, titulo:(i+1)+'. '+g.cliente, detalhe:quantidade(g.linhas.length,os)+' · '+texto};
  });
  const clientes=grupos.length+(grupos.length===1?' cliente':' clientes');
  return { ...secao,chave,nome,subtitulo,grupos,empresas:empresas(secao),
    resumo:quantidade(secao.quantidade,os)+' · '+clientes };
}

function movimentacoes(comparativo, baixas) {
  return comparativo.flatMap(c=>{
    const linha=(l,motivo)=>({grupo:c.nome,ref:l.numero?'OS '+l.numero:'Título '+l.id,
      cliente:l.cliente,centavos:l.centavos,motivo});
    return [
      ...c.sairam.map(l=>linha(l, l.outroGrupo?'Passou para '+l.outroGrupo:
        l.id && baixas.has(String(l.id))?'Pagamento registrado':'Saiu da lista · conferir no ERP')),
      ...c.entraram.map(l=>linha(l,l.outroGrupo?'Veio de '+l.outroGrupo:'Entrou na lista')),
      ...c.alterados.map(({antes,depois})=>linha(depois,'Antes '+real(antes.centavos)+' em '+data(antes.data)+' · agora em '+data(depois.data))),
    ];
  });
}

// Uma única visão alimenta o painel e o arquivo baixado. Os valores permanecem
// em centavos até a impressão. Um novo dia não transforma uma saída em baixa.
export function visaoCobrancas(r,{em,anterior,anteriorEm,simulacao=false,avisos=[],baixas=[],destaques=[]}={}) {
  const secoes=[
    bloco(r,'vencidos','Títulos vencidos','Por cliente, do maior saldo para o menor. Títulos em ordem de vencimento.'),
    bloco(r,'os','Não faturados','O.S. normais com saldo sem título e R$ 0,00 recebido. Permutas, cancelamentos e retrabalhos ficam fora.'),
    bloco(r,'hojeTitulos','Vencendo hoje',data(r.hoje)),
    bloco(r,'proximos','Próximos 7 dias','A partir de amanhã'),
  ];
  const comparativo=compararCobrancas(anterior,r);
  // Só sinalize pagamento se a baixa cobrir todo o saldo anterior e
  // for posterior ao dia da leitura de referência. O histórico tem
  // data, sem hora, e não distingue duas leituras no mesmo dia.
  const recebidos=new Set();
  if(anterior){
    const saidas=new Map(comparativo.flatMap(c=>c.sairam).filter(t=>t.id).map(t=>[String(t.id),t]));
    for(const b of baixas){
      if(b.em>anterior.hoje && b.em<=r.hoje && b.valor>0){
        const t=saidas.get(String(b.id));
        if(t&&Math.round(100*b.valor)>=t.centavos)recebidos.add(String(b.id));
      }
    }
  }
  const vendedor=r.vendedor||'Todos os vendedores';
  const notasOS=[
    r.internas.quantidade+' O.S. identificadas como internas, já incluídas ('+real(r.internas.centavos)+').',
    r.parciais.quantidade+' O.S. com recebimento parcial ficam fora desta lista ('+real(r.parciais.centavos)+' sem título).',
  ];
  const porDia=secoes.slice(2).map(s=>({...s,linhas:s.grupos.flatMap(g=>g.linhas)
    .sort((a,b)=>a.data.localeCompare(b.data)||b.centavos-a.centavos)}));
  return {secoes,porDia,hoje:r.hoje,vendedor,em,anteriorEm,simulacao,notasOS,
    faixas:r.faixas,comparativo,movimentos:movimentacoes(comparativo,recebidos),destaques,
    avisos:[...new Set([...avisos,...r.avisos])],
    soma:r.vencidos.centavos+r.os.centavos};
}
