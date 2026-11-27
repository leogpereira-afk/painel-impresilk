// Validação e recuperação da cópia do Compras. Os bytes são lidos um por vez.
const colecaoValida = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(s);
const shaValido = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const idValido = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(s);
export const resumoCompras = async bytes =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2,'0')).join('');

export function conferirBackupCompras(backup) {
  if (!backup || backup.sistema !== 'compras' || backup.formato !== 'compras-backup-1' ||
      !Array.isArray(backup.registros) || !Array.isArray(backup.arquivos) ||
      !backup.cfg || typeof backup.cfg !== 'object' || !backup.seq || typeof backup.seq !== 'object') {
    throw new Error('Formato de backup do Compras inválido.');
  }
  const registros = new Set(), metadados = new Map(), objetos = new Map(), referencias = new Set();
  for (const registro of backup.registros) {
    if (!colecaoValida(registro?._col) || !idValido(registro.id)) throw new Error('Registro inválido na cópia do Compras.');
    const chave = registro._col + '/' + registro.id;
    if (registros.has(chave)) throw new Error('Registro repetido na cópia do Compras.');
    registros.add(chave);
    if (registro._col === '_arqmeta') {
      if (!Number.isSafeInteger(registro.tamanho) || registro.tamanho < 0 ||
          !Number.isSafeInteger(registro.partes) || registro.partes < 1 || registro.partes > 500) {
        throw new Error('Dados do anexo inválidos na cópia.');
      }
      metadados.set(registro.id, registro);
      continue;
    }
    if (registro.arquivoId) referencias.add(registro.arquivoId);
    for (const versao of registro.versoes || []) if (versao?.arquivoId) referencias.add(versao.arquivoId);
    for (const documento of registro.documentos || []) if (documento?.arquivoId) referencias.add(documento.arquivoId);
    for (const evento of [...(registro.recebimentos || []), ...(registro.diario || [])])
      for (const foto of evento.fotos || []) if (foto) referencias.add(foto);
  }
  for (const arquivo of backup.arquivos) {
    if (!arquivo || typeof arquivo.caminho !== 'string' || !/^[A-Za-z0-9_-]+\/p\d+$/.test(arquivo.caminho) ||
        !shaValido(arquivo.sha256) || !Number.isSafeInteger(arquivo.bytes) || arquivo.bytes < 0 ||
        objetos.has(arquivo.caminho)) throw new Error('Manifesto de anexos inválido.');
    objetos.set(arquivo.caminho, arquivo);
  }
  for (const id of referencias) {
    if (!idValido(id) || !metadados.get(id)?.pronto) throw new Error('Há documento sem anexo concluído na cópia.');
  }
  for (const [id, meta] of metadados) {
    if (!meta.pronto) continue;
    let bytes = 0;
    for (let i=0; i<meta.partes; i++) {
      const parte = objetos.get(id + '/p' + i);
      if (!parte) throw new Error('Falta uma parte do anexo ' + id + '.');
      bytes += parte.bytes;
    }
    if (bytes !== meta.tamanho) throw new Error('O tamanho do anexo não confere: ' + id + '.');
  }
  for (const [col, n] of Object.entries(backup.seq)) {
    if (!['sc','cot','oc'].includes(col) || !Number.isSafeInteger(n) || n < 0) throw new Error('Numeração inválida na cópia.');
  }
  return { registros: registros.size, anexos: [...metadados.values()].filter(x=>x.pronto).length, partes: objetos.size };
}

export async function verificarPartesCompras(arquivos, lerCopia) {
  for (const arquivo of arquivos) {
    const bytes = await lerCopia(arquivo.sha256);
    if (!(bytes instanceof Uint8Array) || bytes.length !== arquivo.bytes || await resumoCompras(bytes) !== arquivo.sha256)
      throw new Error('A cópia de uma parte do anexo não passou na conferência.');
  }
  return arquivos.length;
}

export async function recuperarPartesCompras(arquivos, lerCopia, bucket) {
  // Conferir TODAS as cópias antes de escrever a primeira parte.
  await verificarPartesCompras(arquivos, lerCopia);
  let criadas = 0;
  for (const arquivo of arquivos) {
    const existente = await bucket.download(arquivo.caminho);
    if (existente.data) {
      const bytes = new Uint8Array(await existente.data.arrayBuffer());
      if (bytes.length !== arquivo.bytes || await resumoCompras(bytes) !== arquivo.sha256)
        throw new Error('Já existe uma parte diferente no destino: ' + arquivo.caminho);
      continue;
    }
    const erro = existente.error;
    if (erro && !['404','not_found'].includes(String(erro.statusCode || erro.code)) &&
        !/object not found/i.test(String(erro.message || ''))) throw new Error('Não foi possível verificar o destino do anexo.');
    const bytes = await lerCopia(arquivo.sha256);
    if (bytes.length !== arquivo.bytes || await resumoCompras(bytes) !== arquivo.sha256) throw new Error('Cópia alterada durante a recuperação.');
    const upload = await bucket.upload(arquivo.caminho, bytes, {contentType:arquivo.tipo || 'application/octet-stream',upsert:false});
    if (upload.error) throw new Error('Não foi possível recuperar a parte do anexo: ' + arquivo.caminho);
    const confirmado = await bucket.download(arquivo.caminho);
    if (confirmado.error || !confirmado.data) throw new Error('A parte recuperada não pôde ser lida.');
    const recebido = new Uint8Array(await confirmado.data.arrayBuffer());
    if (recebido.length !== arquivo.bytes || await resumoCompras(recebido) !== arquivo.sha256) throw new Error('A parte recuperada não confere.');
    criadas++;
  }
  return criadas;
}
