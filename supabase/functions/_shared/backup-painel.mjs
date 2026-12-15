// Cópia no Hub. O JSON de restauro continua na versão 3. Os únicos dados
// duráveis entre chamadas são metadados de arquivos já confirmados.
import {copiarArquivosIncremental} from './backup-pcp.mjs';
import {base64} from './backup-partes.mjs';
const BUCKETS = ['painel-arquivos', 'painel-publico', 'virada-evidencias'];
const SHA_GIT = /^[a-f0-9]{40}$/;
const SHA256 = /^[a-f0-9]{64}$/;

// O nome no repositório é o SHA-256 dos bytes. O índice do Git identifica
// cada blob pelo hash do cabeçalho e dos bytes, inclusive para arquivos grandes.
async function idBlob(bytes) {
  const prefixo = new TextEncoder().encode('blob ' + bytes.length + '\0');
  const blob = new Uint8Array(prefixo.length + bytes.length);
  blob.set(prefixo);
  blob.set(bytes, prefixo.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', blob));
  return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
}

async function indiceArquivos(pedir) {
  // Contents limita diretórios grandes a mil itens. Buscar só a árvore
  // arquivos/painel evita consultar cada foto ou listar outros sistemas.
  const indice = new Map();
  const raiz = await pedir('contents/arquivos');
  if (raiz.status === 404) return indice;
  if (!raiz.ok) throw new Error('Não foi possível consultar o diretório de cópias.');
  const pastas = await raiz.json();
  if (!Array.isArray(pastas)) throw new Error('Diretório de cópias inválido.');
  const pasta = pastas.find(p => p.name === 'painel');
  if (!pasta && pastas.length < 1000) return indice;
  if (pasta?.type !== 'dir' || !SHA_GIT.test(pasta.sha)) throw new Error('Pasta de cópias do Painel inválida.');
  const res = await pedir('git/trees/' + pasta.sha);
  if (!res.ok) throw new Error('Não foi possível consultar o índice de cópias.');
  const {tree, truncated} = await res.json();
  if (!Array.isArray(tree) || truncated !== false) throw new Error('Índice de cópias incompleto.');
  for (const item of tree) {
    if (item.type === 'blob' && SHA256.test(item.path) && SHA_GIT.test(item.sha)) indice.set(item.path, item);
  }
  return indice;
}

export async function copiarArquivosPainel({anterior, bucketDe, pedir, relogio = () => Date.now()}) {
  const inicio = relogio();
  const indice = await indiceArquivos(pedir);
  const estado = {buckets:{}};
  for (const bucket of BUCKETS) {
    const vistos = estado.buckets[bucket] = Object.create(null);
    for (const [caminho, salvo] of Object.entries(anterior?.buckets?.[bucket] || {})) {
      const blob = indice.get(salvo?.sha256);
      if (blob && blob.sha === salvo.git && blob.size === salvo.bytes && !/^\|[^|]*\|$/.test(salvo.marca)) {
        vistos[caminho] = salvo;
      }
    }
  }
  const guardar = async (_bucket, sha256, bytes) => {
    const sha = await idBlob(bytes);
    let blob = indice.get(sha256);
    if (!blob) {
      const enviado = await pedir('contents/arquivos/painel/' + sha256, {
        method:'PUT', body:JSON.stringify({message:'backup de arquivo do Painel', content:base64(bytes)}),
      });
      if (!enviado.ok) {
        if (enviado.status === 429 || (enviado.status === 403 &&
          (enviado.headers.get('retry-after') || enviado.headers.get('x-ratelimit-remaining') === '0'))) {
          throw Object.assign(new Error('Pausa nas gravações.'), {pausa:true});
        }
        throw new Error('Falha ao guardar um arquivo do Painel.');
      }
      blob = (await enviado.json()).content;
    }
    if (blob?.sha !== sha || blob?.size !== bytes.length) throw new Error('O arquivo salvo não confere com o original.');
    indice.set(sha256, {sha, size:bytes.length});
  };
  const copia = await copiarArquivosIncremental({
    buckets:BUCKETS, estado, bucketDe, guardar, relogio, concorrencia:6,
    teto:{arquivos:25, bytes:8*1024*1024, ms:35_000},
  });
  for (const bucket of BUCKETS) {
    for (const item of Object.values(copia.estado.buckets[bucket])) item.git = indice.get(item.sha256).sha;
  }
  const arquivos = BUCKETS.flatMap(bucket => copia.manifesto[bucket].map(a => ({...a,bucket})));
  // Se a etapa dos anexos foi longa, deixe os registros para uma chamada
  // nova. Uma execução sem anexos novos nunca pausa só por causa do tempo.
  const continuar = !copia.completo || (copia.copiados > 0 && relogio() - inicio >= 35_000);
  return {estado:copia.estado, arquivos, continuar, falha:!!copia.falhas.length, total:copia.existem};
}
