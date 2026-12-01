// Arquivos .txt e .md abertos pelo Windows (duplo clique, "Abrir com"): estado e regras de gravação.
// Lógica pura, sem React nem Electron (testada em tests/arquivos.test.js).
// Esses arquivos NÃO são notas: não entram no notes.json, na busca, no .notas nem no mergeData.
// O contrato com o processo principal está em src/arquivoExterno.d.ts.
import { normalize, formatSize } from './notes.js'

/** Pasta virtual da barra lateral, no mesmo padrão da lixeira (TRASH). Só aparece com arquivos abertos. */
export const OPEN_FILES = '__arquivos__'

/** Espera depois da última tecla antes de gravar no disco (o mesmo ritmo das notas). */
export const SAVE_DELAY = 300

/** Limite de tamanho do processo principal, só para a mensagem de erro. Precisa bater com o da frente B1. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024

// Cada arquivo aberto:
// {
//   id, path, name, encoding, eol, mtimeMs   ← vêm do processo principal
//   text        texto atual no editor (com "\n")
//   savedText   o que está no disco: lido ao abrir ou gravado por último
//   revision    muda quando o conteúdo vem de fora (abrir de novo, recarregar): o editor é recriado
//   status      'ok' | 'conflito' (alterado por outro programa) | 'somente-leitura' | 'erro'
//   saving      gravação em andamento (só uma por vez, por arquivo)
//   overwrite   a próxima gravação ignora a alteração externa ("Manter o meu")
//   error       mensagem para o usuário quando status = 'erro'
// }

const fromResult = (r) => ({
  id: r.id,
  path: r.path,
  name: r.name,
  encoding: r.encoding,
  eol: r.eol,
  mtimeMs: r.mtimeMs,
  text: r.text,
  savedText: r.text,
  revision: 0,
  // readOnly não está no contrato ainda; se o principal mandar, o arquivo já abre só para leitura.
  status: r.readOnly ? 'somente-leitura' : 'ok',
  saving: false,
  overwrite: false,
  error: null,
})

/** O texto no editor é diferente do que está no disco. */
export const hasUnsaved = (file) => Boolean(file) && file.text !== file.savedText

/** Edição que ainda não foi para o disco, ou conflito esperando uma escolha. */
export const hasPendingEdit = (file) => hasUnsaved(file) || file?.status === 'conflito'

/**
 * Junta o que o principal mandou abrir com os arquivos já abertos.
 * O mesmo arquivo volta com o mesmo id: não duplica; o conteúdo só é trocado se não houver edição pendente.
 * Devolve { files, selectId (o último aberto com sucesso), failures }.
 */
export function addOpened(files, results) {
  let next = files
  let selectId = null
  const failures = []
  for (const r of results || []) {
    if (!r) continue
    if (!r.ok) {
      failures.push(r)
      continue
    }
    selectId = r.id
    const existing = next.find((f) => f.id === r.id)
    if (!existing) {
      next = [...next, fromResult(r)]
      continue
    }
    if (hasPendingEdit(existing) || existing.saving) continue
    const changed = existing.text !== r.text
    next = next.map((f) =>
      f.id === r.id
        ? {
            ...fromResult(r),
            revision: changed ? f.revision + 1 : f.revision,
            status: r.readOnly || f.status === 'somente-leitura' ? 'somente-leitura' : 'ok',
          }
        : f,
    )
  }
  return { files: next, selectId, failures }
}

const patch = (files, id, change) => files.map((f) => (f.id === id ? { ...f, ...change(f) } : f))

/** O usuário digitou. Depois de um erro, editar de novo tenta gravar outra vez. */
export const editFile = (files, id, text) =>
  patch(files, id, (f) => ({ text, ...(f.status === 'erro' ? { status: 'ok', error: null } : {}) }))

/**
 * Pode gravar agora? Só quando o texto mudou, nenhuma gravação está em andamento
 * e não há conflito nem bloqueio esperando o usuário. É isso que garante que abrir não grava.
 */
export const shouldSave = (file) => Boolean(file) && hasUnsaved(file) && !file.saving && file.status === 'ok'

/** Marca a gravação como iniciada e devolve o pedido para saveTextFile, ou null se não há o que gravar. */
export function beginSave(files, id) {
  const file = files.find((f) => f.id === id)
  if (!shouldSave(file)) return { files, request: null }
  return {
    files: patch(files, id, () => ({ saving: true })),
    request: { id, text: file.text, options: { overwrite: file.overwrite } },
  }
}

/** Mensagem amigável quando a gravação falha (sem termos técnicos). */
export function saveErrorMessage(error) {
  switch (error) {
    case 'nao-encontrado':
      return 'O arquivo não foi encontrado. Ele pode ter sido movido, renomeado ou apagado. Use "Salvar nas notas" para não perder o texto.'
    case 'id-desconhecido':
      return 'O Notas perdeu o acesso a esse arquivo. Feche e abra o arquivo de novo.'
    default:
      return 'Não foi possível salvar o arquivo. Suas alterações continuam aqui; tente editar de novo ou use "Salvar nas notas".'
  }
}

/** Aplica a resposta de saveTextFile. sentText é o texto que foi enviado (o usuário pode ter digitado mais). */
export function finishSave(files, id, sentText, result) {
  const res = result || { ok: false, error: 'erro' }
  return patch(files, id, (f) => {
    if (res.ok) {
      return { saving: false, overwrite: false, savedText: sentText, mtimeMs: res.mtimeMs ?? f.mtimeMs, encoding: res.encoding ?? f.encoding, status: 'ok', error: null }
    }
    if (res.error === 'alterado-fora') return { saving: false, status: 'conflito', error: null }
    if (res.error === 'sem-permissao') return { saving: false, status: 'somente-leitura', error: null }
    return { saving: false, status: 'erro', error: saveErrorMessage(res.error) }
  })
}

/** "Manter o meu": a próxima gravação sobrescreve o arquivo mesmo que outro programa o tenha mudado. */
export const keepMine = (files, id) => patch(files, id, (f) => (f.status === 'conflito' ? { status: 'ok', overwrite: true } : {}))

/** Aplica a resposta de reloadTextFile ("Recarregar"): o texto do disco substitui o do editor. */
export function applyReload(files, id, result) {
  if (result?.ok) {
    return patch(files, id, (f) => ({
      ...fromResult(result),
      revision: f.revision + 1,
      status: result.readOnly ? 'somente-leitura' : 'ok',
    }))
  }
  return patch(files, id, () => ({ status: 'erro', error: openFailureMessage(result || { error: 'erro' }) }))
}

export const removeFile = (files, id) => files.filter((f) => f.id !== id)

/** Arquivos com texto ainda não gravado (para gravar antes de fechar a janela). */
export const unsavedIds = (files) => files.filter((f) => hasUnsaved(f) && (f.status === 'ok' || f.saving)).map((f) => f.id)

/** Busca da barra de cima dentro da pasta "Arquivos abertos": pelo nome e pelo caminho. */
export function filterFiles(files, query = '') {
  const q = normalize(query.trim())
  return q ? files.filter((f) => normalize(f.name).includes(q) || normalize(f.path || '').includes(q)) : files
}

/** Pasta onde o arquivo está, para mostrar como prévia na lista. */
export function folderOf(path = '') {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
  return i > 0 ? path.slice(0, i) : ''
}

/** Extensão em maiúsculas ("TXT", "MD"), ou "" sem extensão. */
export function extOf(name = '') {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toUpperCase() : ''
}

/** Texto do indicador de estado ao lado do nome do arquivo. */
export function statusLabel(file) {
  if (!file) return ''
  if (file.status === 'conflito') return 'Alterado fora do Notas'
  if (file.status === 'somente-leitura') return 'Somente leitura'
  if (file.status === 'erro') return 'Não salvo'
  if (file.saving || hasUnsaved(file)) return 'Salvando…'
  return 'Salvo'
}

// "12 MB" em vez de "12,0 MB".
const sizeLabel = (bytes) => formatSize(bytes).replace(/,0 /, ' ')

/** Mensagem amigável quando o Windows manda abrir um arquivo e não dá (FalhaAbrir). */
export function openFailureMessage(failure) {
  const name = failure.name ? `"${failure.name}"` : 'Esse arquivo'
  switch (failure.error) {
    case 'grande-demais':
      return `${name} é grande demais para o Notas${failure.size ? ` (${sizeLabel(failure.size)})` : ''}. O limite é ${sizeLabel(MAX_FILE_BYTES)}.`
    case 'binario':
      return `${name} não parece ser um arquivo de texto. O Notas só abre arquivos de texto, como .txt e .md.`
    case 'nao-encontrado':
      return `${name} não foi encontrado. Ele pode ter sido movido, renomeado ou apagado.`
    case 'sem-permissao':
      return `O Notas não tem permissão para abrir ${failure.name ? `"${failure.name}"` : 'esse arquivo'}.`
    default:
      return `Não foi possível abrir ${failure.name ? `"${failure.name}"` : 'esse arquivo'}.`
  }
}
