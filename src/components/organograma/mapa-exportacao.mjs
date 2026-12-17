import { equipePorChefia, funcaoChefia } from './chefia.mjs';
import { retrato } from './arquivo-vetorial.mjs';

const titulos={salarios:'Salários',custos:'Custos',vendas:'Vendas',entregas:'Entregas'};

function pessoasVisiveis(s,campos) {
  if(s.resumido || !s.equipe || !(campos.pessoas||campos.lideres))return [];
  return equipePorChefia(s).filter(p=>funcaoChefia(s,p)?campos.lideres:campos.pessoas);
}

// Projeção explícita. O arquivo não recebe o objeto usado no backup, IDs do RH,
// títulos de acessibilidade, eventos, campos de edição ou nomes dos ocultos.
export function recorteSetor(s,campos) {
  const equipe = pessoasVisiveis(s,campos).map((p)=>{
    const funcao=campos.lideres ? funcaoChefia(s,p) : '';
    return {
      nome: campos.nomes ? p.nome || '' : '',
      cargo: campos.cargos ? p.cargo || '' : '',
      funcao: funcao && !campos.cargos ? 'Liderança' : funcao,
      retrato: campos.fotos ? p.foto : '',
      equipe: campos.equipes ? s.equipes?.find((g)=>g.membros?.includes(p.id))?.nome || '' : '',
    };
  });
  return {
    nome: s.nome,
    equipe,
    lotacao: !s.resumido && campos.lotacao ? s.alvo : null,
    quantidade: !s.resumido && campos.quantidades ? s.efetivo : null,
    vagas: !s.resumido && campos.vagas ? (s.vagas||[]).reduce((total,v)=>total+v.quantidade,0) : null,
    cobertura: !s.resumido && campos.cobertura ? s.descobertos?.length : null,
    grupos: campos.equipes && !s.resumido ? (s.equipes||[]).map((g)=>g.nome) : [],
  };
}

function lerIndicadores(cartao,campos,parcial) {
  const linhas=[];
  for(const [chave,nome] of Object.entries(titulos)){
    if(!cartao || !campos[chave] || (parcial && ['salarios','custos'].includes(chave))) continue;
    const item=cartao.querySelector('.orc-'+chave);
    const numero=item?.querySelector('.orc-numero');
    if(!numero?.getClientRects().length || getComputedStyle(numero).visibility!=='visible')continue;
    const rotulo=item.querySelector('.orc-parcial')?.innerText.trim() || '';
    const valor=numero.innerText.trim();
    if(valor)linhas.push({nome:nome+(rotulo?' · parcial':''),valor});
  }
  return linhas;
}

function visivel(r, limite) {
  return r.width>0 && r.height>0 && (!limite || (r.right>limite.left && r.left<limite.right && r.top<limite.bottom && r.bottom>limite.top));
}

function coletarTracos(mapa,selecionados,campos) {
  const caminhos=[];
  const vistos=new Set();
  for(const p of mapa.querySelectorAll('path[data-origem][data-destino][data-tipo]')){
    const {origem,destino,tipo}=p.dataset;
    if(['nova','antiga'].includes(p.dataset.estado) || !['principal','funcional','lateral'].includes(tipo) || !campos[tipo] ||
      !selecionados.has(origem) || !selecionados.has(destino))continue;
    const par=[origem,destino,tipo].join('/');
    const m=p.getScreenCTM();
    if(!m || vistos.has(par) || !p.getAttribute('d') || getComputedStyle(p).display==='none')continue;
    const tamanho=p.getTotalLength();
    if(!tamanho)continue;
    vistos.add(par);
    // O caminho já contorna os cartões. Mantém trechos retos como segmentos
    // únicos e amostra as curvas de quina sem interpretar marcação SVG.
    const pontos=[];
    const total=Math.min(4096,Math.max(2,Math.ceil(tamanho/4)));
    for(let i=0;i<=total;i++){
      const {x,y}=p.getPointAtLength(i*tamanho/total).matrixTransform(m);
      const a=pontos.at(-2),b=pontos.at(-1);
      if(a && ((Math.abs(x-b[0])<.001&&Math.abs(b[0]-a[0])<.001) ||
        (Math.abs(y-b[1])<.001&&Math.abs(b[1]-a[1])<.001)))pontos.pop();
      pontos.push([x,y]);
    }
    if(tipo==='principal')pontos.reverse();
    caminhos.push({pontos,tipo,origem,destino});
  }
  return caminhos;
}

export async function medirProjecao(mapa,setores,campos,atual=false) {
  if(!mapa)throw Error('Abra o mapa para preparar a exportação.');
  const janela=atual && (mapa.querySelector('.ovp-janela, .ov-map-scroll') || mapa.closest('.ovp-janela, .ov-map-scroll'));
  const limite=janela && (janela.scrollHeight>janela.clientHeight+1 || janela.scrollWidth>janela.clientWidth+1) ? janela.getBoundingClientRect() : null;
  const autorizados=new Map(setores.map((s)=>[s.id,s]));
  const vistos=new Set();
  const caixas=[];
  const fotos=[];
  for(const item of mapa.querySelectorAll('[data-setor], [data-cartao]')) {
    const id=item.dataset.setor || item.dataset.cartao;
    if(vistos.has(id) || !autorizados.has(id))continue;
    const r=item.getBoundingClientRect();
    if(!visivel(r,limite)) continue;
    const s=autorizados.get(id);
    const setor=recorteSetor(s,campos);
    const raiz=item.classList.contains('ov-root') || !!item.querySelector('.ov-root');
    const cor=getComputedStyle(item).getPropertyValue('--area').trim();
    const indicadores=s.resumido ? [] : lerIndicadores(item.querySelector('.orc-setor'),campos,s.parcialVisao);
    const escala=r.width/(item.offsetWidth||r.width);
    const caixa={
      id,raiz,indicadores,setor,escala,
      cor:/^#[a-f\d]{6}$/i.test(cor)?cor:'#32629a',
      x:r.left,y:r.top,w:r.width,h:r.height,
    };
    caixas.push(caixa);
    vistos.add(id);
    const individuais=new Map([...item.querySelectorAll('[data-pessoa]')].map((el)=>[el.dataset.pessoa,el]));
    const ordem=pessoasVisiveis(s,campos);
    for(const [i,p] of setor.equipe.entries()){
      const linha=individuais.get(ordem[i]?.id);
      p.indicadores=linha?lerIndicadores(linha,campos,false):[];
      const src=p.retrato;
      delete p.retrato;
      if(src)fotos.push(retrato(src).then((foto)=>{p.foto=foto}));
    }
  }
  if(!caixas.length)throw Error('Não há setores neste recorte. Ajuste o mapa ou escolha outros setores.');
  const tracos=coletarTracos(mapa,vistos,campos);
  await Promise.all(fotos);
  return {caixas,tracos};
}
