import {appendFileSync} from 'node:fs';
import {verificarCarga} from './lib/conferir-atualizacao.mjs';

const depois=process.argv.includes('--depois');
try {
  const recarregar=await verificarCarga(process.env.PAINEL_TOKEN,depois);
  if(depois) console.log('As seis fontes passaram na conferência de atualização.');
  else {
    console.log(recarregar?'Atualização necessária.':'As seis fontes estão recentes.');
    appendFileSync(process.env.GITHUB_OUTPUT,'recarregar='+recarregar+'\n');
  }
} catch(e) {
  if(depois) throw e;
  console.warn('Não foi possível conferir o horário das fontes. A carga será tentada e verificada ao final.');
  appendFileSync(process.env.GITHUB_OUTPUT,'recarregar=true\n');
}
