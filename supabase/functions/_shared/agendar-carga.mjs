// Apenas o relógio interno pode pedir a carga. O fluxo no GitHub continua
// serializado e sempre confere as seis fontes ao terminar.
const base = 'https://api.github.com/repos/leogpereira-afk/painel-impresilk/actions/workflows/cache-mubisys.yml';

export async function agendarCarga({precisaAtualizar, token, reservar, requisitar=fetch}) {
  if (!precisaAtualizar) return {estado:'recente'};
  if (!token) return {estado:'sem_autorizacao'};
  const headers = {
    Accept:'application/vnd.github+json',
    Authorization:'Bearer ' + token,
    'User-Agent':'Impresilk-Painel-Vigia',
    'X-GitHub-Api-Version':'2022-11-28',
  };
  const chamar = (sufixo, opcoes={}) => requisitar(base+sufixo,{
    headers, signal:AbortSignal.timeout(8000), redirect:'error', ...opcoes,
  });
  try {
    const lista=await chamar('/runs?branch=main&per_page=10');
    if (!lista.ok) return {estado:'consulta_recusada',http:lista.status};
    const {workflow_runs:runs}=await lista.json();
    if (!Array.isArray(runs)) return {estado:'consulta_invalida'};
    if (runs.some(r=>r.status!=='completed')) return {estado:'em_execucao'};
    // Evita repetir o disparo enquanto ele ainda não aparece na fila.
    if (!await reservar()) return {estado:'ja_solicitada'};
    const envio=await chamar('/dispatches',{
      method:'POST',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({ref:'main'}),
    });
    return {estado:envio.ok?'solicitada':'disparo_recusado',http:envio.status};
  } catch {
    // Sem corpo remoto, URL, autorização ou erro de rede no registro.
    return {estado:'nao_confirmada'};
  }
}
