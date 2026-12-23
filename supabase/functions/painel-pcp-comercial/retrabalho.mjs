// O formulário e o servidor usam o mesmo vocabulário. O setor descreve a
// origem da falha, independentemente da etapa em que a equipe a encontrou.
export const SETORES = Object.freeze([
  'Comercial','Medição','Arte e projeto','Impressão','Corte e usinagem','Dobra','Metalurgia',
  'Pintura','Acabamento','Montagem','Expedição','Instalação','Fornecedor','Em apuração',
]);
export const TIPOS = Object.freeze([
  'Sem classificação','Medida incorreta','Arte incorreta','Cor divergente','Falha no acabamento',
  'Peça danificada','Encaixe ou fixação','Material incorreto','Outro',
]);
export const motivoValido = v => typeof v==='string' && v.length<=500 &&
  !v.includes('\u0000') && /[\p{L}\p{N}]/u.test(v);

export function causa({setor,tipoFalha=TIPOS[0],motivo}) {
  return SETORES.includes(setor)&&TIPOS.includes(tipoFalha)&&motivoValido(motivo)
    ? {setor,tipoFalha,motivo:motivo.trim()} : null;
}

// O diário é imutável. Uma correção anula o movimento identificado e
// preserva os dois passos para consulta no histórico individual.
function anuladas(movimentos) {
  return new Set(movimentos.filter(m=>m.desfazerDe).map(m=>m.desfazerDe));
}
// A correção é um evento próprio. Nunca substitui a informação registrada
// na abertura do retrabalho, nem se torna uma passagem a mais pela etapa.
export function responsavelAtual(m,atribuicoes) {
  const correcao=atribuicoes.find(c=>c.eventoId===m.chave);
  return (correcao?correcao.responsavel:m.responsavel)||null;
}
function vinculo(m,atribuicoes,podeCorrigir){
  const responsavel=responsavelAtual(m,atribuicoes);
  return {...(responsavel?{responsavel}:{}),...(podeCorrigir&&m.chave?{eventoId:m.chave}:{})};
}
export function historico(movimentos,verMotivos,gestao,podeCorrigir,atribuicoes=[]) {
  const ignorar=anuladas(movimentos);
  return movimentos.map(m=>{
    const {autor,em,de,para}=m;
    const linha={autor,em,de,para};
    if(verMotivos&&para==='retrabalho')Object.assign(linha,causa(m));
    if(gestao&&linha.motivo&&!m.desfazerDe&&m.chave){
      Object.assign(linha,vinculo(m,atribuicoes,podeCorrigir&&!ignorar.has(m.chave)));
      const log=atribuicoes.filter(c=>c.eventoId===m.chave);
      if(log.length)linha.atribuicoes=log.map(({autor,em,anterior,responsavel,justificativa})=>
        ({autor,em,anterior,responsavel,justificativa}));
    }
    if(ignorar.has(m.chave))linha.desfeita=true;
    if(m.desfazerDe)linha.desfaz=true;
    return linha;
  });
}

export function movimentosEfetivos(movimentos) {
  const ignorar=anuladas(movimentos);
  return movimentos.filter(m=>!m.desfazerDe&&!ignorar.has(m.chave));
}

export function ocorrenciasDaOrdem(ordem,movimentos,noPeriodo,atribuicoes=[],podeCorrigir=false) {
  const {id,numero,cliente,vendedor}=ordem;
  const registro=(m,emRetrabalho)=>{
    const dados=causa(m);
    return {id,numero,cliente,vendedor,em:m.em||null,autor:m.autor||'',de:m.de||null,
      ...(dados||{setor:'Em apuração',tipoFalha:TIPOS[0],motivo:''}),
      ...(dados&&m.chave?vinculo(m,atribuicoes,podeCorrigir):{}),emRetrabalho,semRegistro:!dados};
  };
  // As movimentações chegam da mais recente para a mais antiga. Só a
  // última válida pode coincidir com um retrabalho ainda em andamento.
  const validos=movimentosEfetivos(movimentos);
  const ativa=ordem.etapa==='retrabalho';
  const linhas=[];
  if(ativa && validos[0]?.para!=='retrabalho')linhas.push(registro({},true));
  for(const m of validos){
    if(m.para==='retrabalho'&&noPeriodo(m.em))linhas.push(registro(m,ativa&&m===validos[0]));
  }
  return linhas;
}
