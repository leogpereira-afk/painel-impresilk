import test from 'node:test'
import assert from 'node:assert/strict'
import {resumirMudancas,permitida,postosVisor} from '../src/lib/fabrica-visor.mjs'
test('aceita só janela e aba sem áudio, recusa tela inteira e fontes sem tipo',()=>{
 for (const [tipo,sim] of [['browser',true],['window',true],['monitor',false],[undefined,false]]) {
 const m = {getVideoTracks:()=>[{getSettings:()=>({displaySurface:tipo})}],getAudioTracks:()=>[]}
 assert.equal(permitida(m),sim)
 assert.equal(permitida({...m,getAudioTracks:()=>[{}]}),false)
 }
})
test('mede apenas mudanças de imagem por quadro, ignora bordas e relógio',()=>{
 const a=new Uint8ClampedArray(96*96*4),b=a.slice()
 assert.equal(resumirMudancas(null,a,2),null)
 assert.equal(resumirMudancas(a,b,0),null)
 for(let y=49;y<55;y++)for(let x=49;x<95;x++)b.fill(255,(y*96+x)*4,(y*96+x+1)*4)
 assert.deepEqual(resumirMudancas(a,b,2),[0,0,0,0])
 for(let y=63;y<87;y++)for(let x=61;x<89;x++)b.fill(190,(y*96+x)*4,(y*96+x+1)*4)
 const q=resumirMudancas(a,b,2)
 assert(q[3]>35&&q[3]<100);assert.deepEqual(q.slice(0,3),[0,0,0])
})
test('somente opções de setor ou máquina com identificação única',()=>{
 const a=postosVisor({opcoes:[{id:'maq:A1',nome:'A'},{id:'maq:A1',nome:'B'},{id:'area:a',nome:'C',pessoa:'ignorar'},{id:'x',nome:'D'}]})
 assert.deepEqual(a,[{id:'area:a',nome:'C'}])
})
