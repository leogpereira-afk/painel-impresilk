export const diasDoDiario = ['Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira'];
export function diaUtilAtual(data = new Date()) {
  const dia = data.getDay()-1;
  return dia >= 0 && dia < diasDoDiario.length ? dia : 0;
}
const chave = nome => String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();

export function agruparDiarios(pessoas = [], rotinasSetor = []) {
  const setores = new Map();
  function obter(nome) {
    const id = chave(nome);
    if (!setores.has(id)) setores.set(id,{id,nome,pessoas:[],rotina:null});
    return setores.get(id);
  }
  for (const rotina of rotinasSetor) obter(rotina.setor).rotina = rotina;
  for (const pessoa of pessoas) obter(pessoa.setor || 'Setor a definir').pessoas.push(pessoa);
  for (const setor of setores.values()) setor.pessoas.sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
  return [...setores.values()].sort((a,b)=>Number(a.nome==='Setor a definir')-Number(b.nome==='Setor a definir') || a.nome.localeCompare(b.nome,'pt-BR'));
}

export function buscarNoDiario(grupos, consulta) {
  const termo = chave(consulta);
  if (!termo) return [];
  const resultados = [];
  for (const grupo of grupos) {
    const corresponde = chave(grupo.nome).includes(termo);
    if (corresponde && grupo.rotina) {
      resultados.push({id:'setor:'+grupo.id, nome:grupo.nome, detalhe:'Rotina do setor'});
    }
    for (const pessoa of grupo.pessoas) {
      if (corresponde || chave(pessoa.nome).includes(termo)) {
        resultados.push({id:pessoa.id, nome:pessoa.nome, detalhe:grupo.nome});
      }
    }
  }
  return resultados;
}

export function jornadaDaPessoa(pessoa, dia, expandido) {
  const indices = dia === 'semana' ? [0,1,2,3,4] : [Number(dia)];
  return indices.map(i=>{
    const linhas = (pessoa.rotina.rows || []).map(([hora,atividades])=>({hora,texto:atividades[i]?.trim()}))
      .filter(l=>l.texto && l.texto!=='Sem atividade programada.');
    if (expandido) return {titulo:diasDoDiario[i],linhas,ocultas:0};
    const turnos = new Map();
    for (const {hora,texto} of linhas) {
      const inicio = parseInt(hora,10);
      const turno = inicio<12 ? 'Manhã' : inicio<18 ? 'Tarde' : 'Noite';
      if (!turnos.has(turno)) turnos.set(turno,new Set());
      turnos.get(turno).add(texto);
    }
    const destaques = [], limite = 2;
    let ocultas = 0;
    for (const [turno,atividades] of turnos) {
      const tarefas = [...atividades];
      destaques.push(...tarefas.slice(0,limite).map((texto,j)=>({hora:j===0?turno:'',texto})));
      ocultas += Math.max(0,tarefas.length-limite);
    }
    return {titulo:diasDoDiario[i],linhas:destaques,ocultas};
  });
}

function secaoDoSetor(bloco, expandido) {
  const modo = expandido ? 'atividades' : 'resumo';
  if (Array.isArray(bloco.colunas) && bloco.colunas.length >= 2) {
    const linhas = bloco.linhas.map(linha => ({
      celulas: [linha.quando, ...linha[modo]],
    }));
    const formato = bloco.formato==='etapas' && bloco.colunas.length===2 ? 'etapas' : 'tabela';
    return {titulo:bloco.frequencia, formato, colunas:bloco.colunas, linhas, nota:bloco.nota, ocultas:0};
  }
  const textos = expandido ? bloco.atividades : [bloco.resumo];
  return {titulo:bloco.frequencia, linhas:textos.map(texto=>({texto})), nota:bloco.nota, ocultas:0};
}

// A tela e o arquivo usam o mesmo documento, inclusive na seleção de dia/semana.
export function documentoDiario(setor,pessoa,periodo,expandido) {
  if (!pessoa) return {
    titulo:setor.nome, subtitulo:setor.rotina?.subtitulo || 'Rotina do setor',
    secoes:(setor.rotina?.blocos || []).map(b=>secaoDoSetor(b,expandido)),
  };
  const secoes=jornadaDaPessoa(pessoa,periodo,expandido);
  if (expandido) {
    secoes.push({titulo:'Registros de trabalho',linhas:[{hora:'Na agenda',texto:pessoa.rotina.agenda},{hora:'No sistema',texto:pessoa.rotina.system}].filter(l=>l.texto),ocultas:0});
  }
  return {titulo:pessoa.nome,subtitulo:[setor.nome,pessoa.rotina.role].filter((s,i,a)=>s && a.indexOf(s)===i).join(' · '),secoes};
}
