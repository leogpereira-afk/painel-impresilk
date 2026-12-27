// O vídeo, os pixels e a associação dos quadros nunca saem do navegador.
export function permitida(fluxo) {
  const t=fluxo.getVideoTracks()
  return t.length===1 && !fluxo.getAudioTracks().length &&
    ['window','browser'].includes(t[0].getSettings().displaySurface)
}

export function postosVisor(msg) {
  if (!Array.isArray(msg?.opcoes)||msg.opcoes.length>180) return []
  const ids=new Map()
  for(const o of msg.opcoes){
    if(typeof o?.id!=='string'||!/^(maq|area):[a-z0-9_-]{1,52}$/i.test(o.id)||typeof o.nome!=='string'||!o.nome.trim()) continue
    ids.set(o.id,ids.has(o.id)?null:{id:o.id,nome:o.nome.slice(0,88)})
  }
  return Array.from(ids.values()).filter(Boolean)
}

// Compara duas miniaturas de 96 × 96. Desconsidera a faixa de títulos e as bordas.
// Uma mudança de luz também altera os pixels. Nenhum estado é atribuído ao operador.
export function resumirMudancas(a,b,n) {
  if(![1,2,3,4].includes(n)||a?.length!==96*96*4||b?.length!==a.length) return null
  const lado=96/n
  return Array.from({length:n*n},(_,k)=>{
    const x=k%n*lado,y=Math.floor(k/n)*lado
    let mudou=0,total=0
    for(let j=y+Math.ceil(lado*.17);j<y+lado-2;j++){
      for(let i=x+2;i<x+lado-2;i++){
        const p=4*(j*96+i)
        const delta=Math.abs(b[p]-a[p])+2*Math.abs(b[p+1]-a[p+1])+Math.abs(b[p+2]-a[p+2])
        if(delta>104)mudou++
        total++
      }
    }
    return Math.round(100*mudou/total)
  })
}
