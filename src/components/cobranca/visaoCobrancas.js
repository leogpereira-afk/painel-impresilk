import { compararCobrancas } from '../../lib/calc/compararCobrancas.js';
import { faixaAtraso } from '../../lib/calc/relatorioCobrancas.js';

export const ordensCobranca = {
  novas:'Mais recentes', maior:'Maiores valores', menor:'Menores valores', antigas:'Mais antigos',
};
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

const compararTexto = new Intl.Collator('pt-BR',{numeric:true}).compare;
function criterio(ordem) {
  const porData=ordem==='novas'||ordem==='antigas';
  const sentido=ordem==='novas'||ordem==='maior'?-1:1;
  const linhas=(a,b)=>sentido*(porData ? compararTexto(a.data,b.data) : a.centavos-b.centavos)
    || compararTexto(a.data,b.data) || compararTexto(a.id??a.numero,b.id??b.numero);
  // Na ordem por data a primeira parcela já é o extremo pedido pelo usuário.
  const grupos=(a,b)=>(porData ? sentido*compararTexto(a.linhas[0].data,b.linhas[0].data)
    : sentido*(a.centavos-b.centavos)) || compararTexto(a.cliente,b.cliente);
  const descricao=porData
    ? (ordem==='novas'?'da mais recente para a mais antiga':'da mais antiga para a mais recente')
    : (ordem==='maior'?'do maior para o menor saldo':'do menor para o maior saldo');
  return {linhas,grupos,descricao,porData};
}

const numerar=(g,i)=>({...g,titulo:(i+1)+'. '+g.cliente});
function bloco(secao,chave,nome,subtitulo,ordem) {
  const os=chave==='os';
  const grupos=secao.grupos.map(g=>{
    const antiga=g.linhas.reduce((a,b)=>a.data<=b.data?a:b);
    const texto=os?'mais antiga de '+data(antiga.data):'até '+antiga.dias+(antiga.dias===1?' dia':' dias')+' de atraso';
    return {...g,linhas:[...g.linhas].sort(ordem.linhas),detalhe:quantidade(g.linhas.length,os)+' · '+texto};
  }).sort(ordem.grupos).map(numerar);
  const clientes=grupos.length+(grupos.length===1?' cliente':' clientes');
  // O ranking do resumo não acompanha a ordenação da lista.
  const maiores=[...grupos].sort((a,b)=>b.centavos-a.centavos||compararTexto(a.cliente,b.cliente)).slice(0,10).map(numerar);
  return { ...secao,chave,nome,subtitulo,grupos,maiores,empresas:empresas(secao),
    resumo:quantidade(secao.quantidade,os)+' · '+clientes };
}

// Filtrar dentro dos grupos autorizados. Um título identifica o grupo inclusive
// quando dois clientes têm o mesmo nome. A ficha inclui todas as faixas desse grupo.
function detalheVencidos(r,{faixa,titulo},ordem,subtitulo){
  if(!titulo&&!r.faixas[faixa])return null;
  const grupos=[];
  let total=0,n=0;
  for(const g of r.vencidos.grupos){
    if(titulo&&!g.linhas.some(l=>l.id===titulo))continue;
    const linhas=titulo?g.linhas:g.linhas.filter(l=>faixaAtraso(l.dias)===faixa);
    if(!linhas.length)continue;
    const centavos=linhas.reduce((s,l)=>s+l.centavos,0);
    grupos.push({...g,linhas,centavos,totalCliente:g.centavos});
    total+=centavos;
    n+=linhas.length;
  }
  const nome=titulo?'Todos os vencidos do cliente':'Títulos vencidos · '+r.faixas[faixa].nome;
  const detalhe=bloco({grupos,quantidade:n,centavos:total},'vencidos',nome,subtitulo,ordem);
  return {...detalhe,faixa,clienteSelecionado:!!titulo};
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
export function visaoCobrancas(r,{em,anterior,anteriorEm,simulacao=false,avisos=[],baixas=[],destaques=[],ordem='maior',selecao={}}={}) {
  const regra=criterio(ordem);
  const subtitulo=regra.porData
    ? 'Clientes e títulos por data de vencimento, '+regra.descricao+'.'
    : 'Por cliente, '+regra.descricao+'. Os títulos seguem a mesma ordem de valor.';
  const ordemOS=regra.porData?'Por data da O.S., '+regra.descricao+'.':'Por cliente, '+regra.descricao+'.';
  const secoes=[
    bloco(r.vencidos,'vencidos','Títulos vencidos',subtitulo,regra),
    bloco(r.os,'os','Não faturados',ordemOS+' O.S. normais com saldo sem título e R$ 0,00 recebido. Permutas, cancelamentos e retrabalhos ficam fora.',regra),
    bloco(r.hojeTitulos,'hojeTitulos','Vencendo hoje',data(r.hoje),regra),
    bloco(r.proximos,'proximos','Próximos 7 dias','A partir de amanhã',regra),
  ];
  const recorte=detalheVencidos(r,selecao,regra,subtitulo);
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
  const pagas=r.pagas||{quantidade:0,centavos:0};
  const notasOS=[
    r.internas.quantidade+' O.S. identificadas como internas, já incluídas ('+real(r.internas.centavos)+').',
    r.parciais.quantidade+' O.S. com recebimento parcial ficam fora desta lista ('+real(r.parciais.centavos)+' sem título).',
    pagas.quantidade+' O.S. que constam como pagas no ERP ficam fora desta lista ('+real(pagas.centavos)+').',
  ];
  const porDia=secoes.slice(2).map(s=>({...s,linhas:s.grupos.flatMap(g=>g.linhas)
    .sort(regra.linhas)}));
  return {secoes,recorte,porDia,hoje:r.hoje,vendedor,em,anteriorEm,simulacao,notasOS,
    faixas:r.faixas,comparativo,movimentos:movimentacoes(comparativo,recebidos),destaques,
    avisos:[...new Set([...avisos,...r.avisos])],
    soma:r.vencidos.centavos+r.os.centavos};
}
