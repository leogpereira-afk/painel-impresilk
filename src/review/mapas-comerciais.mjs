// Roteiro fictício para a prévia local. As rotas reais vêm só do servidor autenticado.
export function mapasDemo(){
  const url='https://drive.google.com/file/d/documento-exemplo/view';
  const links={pop:url,home:url,guia:url,et00:url,pop00:url,et01:url,pop01:url};
  const mapas=['Índice de demonstração','Produto de exemplo'].map((titulo,i)=>({
    titulo,rotulo:i?'Exemplo':'Comercial',etapa:'0'+i,tema:'Demonstração',
    resumo:'Simulação em duas páginas.',dica:'Use as setas para passar de página.',figura:i,
    ramos:['Início','Conversa','Medidas','Conferência','Aprovação','Entrega'].map((nome,j)=>({
      nome,figura:j+1,itens:['Cenário de treinamento','Exemplo '+(j+1)],destino:i?'guia':2
    })),atalhos:[{nome:i?'Voltar':'Continuar',destino:i?1:2}]
  }));
  const questoes=[{pergunta:'Como voltar ao começo?',opcoes:['Mapa central','Ampliar','Fechar'],correta:0,explicacao:'O mapa central abre o índice.',mapa:1}];
  const procedimentos=Object.fromEntries(mapas.map(m=>[m.etapa,{
    titulo:m.titulo,intro:'Procedimento de demonstração',como:'Como praticar',passos:['Escolha um ramo.','Volte ao início.'],
    caso:'Como navegar?',resposta:'Use as setas.',conferir:['Consultei o exemplo.','Voltei ao começo.'],pratica:'Encontre o segundo mapa.'
  }]));
  return {versao:1,edicao:'demo',mapas,links,questoes,procedimentos};
}
