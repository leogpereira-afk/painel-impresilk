const dias=['Segunda','Terça','Quarta','Quinta','Sexta'];
const cenas=['Planejamento','Produção','Almoxarifado'];

// Comparar apenas o que o editor grava. O setor inferido do RH não é um campo editado.
function campos(p){
  const r=p.rotina;
  const valores=new Map([
    ['Nome',p.nome.trim()],['Setor',(p.setorManual??p.setor??'').trim()],
    ['Área ou função',r.role.trim()],['Agenda',r.agenda.trim()],['Sistema',r.system.trim()],
    ['Cena do Silk',cenas[r.pic]],
  ]);
  for(const [hora,semana] of r.rows){
    semana.forEach((texto,i)=>valores.set(dias[i]+' · '+hora,texto.trim()||'Sem atividade programada.'));
  }
  return valores;
}

export function diferencasDiario(form,alvo){
  const a=campos(form),b=campos(alvo);
  return [...new Set([...a.keys(),...b.keys()])]
    .filter(k=>a.get(k)!==b.get(k))
    .map(campo=>({campo,local:a.get(campo)||'—',salvo:b.get(campo)||'—'}));
}

// Nunca progredir a versão da escrita só porque houve um 409. Primeiro verificar
// o mesmo ciclo, as permissões e o titular. A decisão de substituir é do editor.
export function revisarDiario(base,atual,form){
  if(!atual?.direcao||!atual.idCiclo||atual.idCiclo!==base.idCiclo||
    !Number.isSafeInteger(atual.versao)||atual.versao<base.versao||!Array.isArray(atual.pessoas)){
    return {bloqueio:'O ciclo ou o acesso mudou. Copie suas alterações antes de reabrir o Diário.'};
  }
  const anteriores=new Map(base.pessoas.map(p=>[p.id,p]));
  let alvo;
  if(form.id){
    const antes=anteriores.get(form.id);
    alvo=atual.pessoas.find(p=>p.id===form.id);
    const vinculoAlterado=(alvo?.rhId||null)!==(antes?.rhId||null);
    if(!antes||!alvo||(vinculoAlterado&&(alvo.rhId!==form.rhId||diferencasDiario(form,alvo).length))){
      return {bloqueio:'A pessoa foi removida ou o vínculo mudou. Copie suas alterações antes de reabrir o Diário.'};
    }
  }else{
    // O servidor atribui o ID na inclusão. Não associar por nome ou RH isolado.
    const possiveis=atual.pessoas.filter(p=>!anteriores.has(p.id)&&
      (form.rhId?p.rhId===form.rhId:!p.rhId&&p.nome===form.nome));
    if(possiveis.length){
      if(possiveis.length!==1||diferencasDiario(form,possiveis[0]).length){
        return {bloqueio:'Há um cadastro novo com este nome ou vínculo. Confira a equipe antes de incluir outra pessoa.'};
      }
      alvo=possiveis[0];
    }
  }
  if(form.rhId&&atual.pessoas.some(p=>p.rhId===form.rhId&&p.id!==alvo?.id)){
    return {bloqueio:'Esse vínculo já tem um diário. Confira o cadastro no RH.'};
  }
  return {alvo,persistido:!!alvo&&!diferencasDiario(form,alvo).length&&(alvo.rhId||null)===(form.rhId||null),
    conflito:!!form.id&&diferencasDiario(anteriores.get(form.id),alvo).length>0};
}
