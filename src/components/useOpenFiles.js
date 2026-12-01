import { useState } from 'react'
import {
  addOpened,
  editFile,
  shouldSave,
  beginSave,
  finishSave,
  keepMine,
  applyReload,
  removeFile,
  unsavedIds,
  SAVE_DELAY,
} from '../arquivos.js'

// Controla os arquivos abertos do disco: guarda o estado, espera 300 ms depois da última tecla,
// grava um arquivo por vez e avisa o React a cada mudança.
// O estado fica numa variável (e não só no React) para as funções sempre lerem a versão mais nova,
// inclusive as que o TipTap guardou ao criar o editor e a que roda ao fechar a janela.
export function createController(setFiles) {
  let files = []
  const timers = new Map()
  const inflight = new Map()
  const api = () => window.notesApi || {}

  const commit = (next) => {
    files = next
    setFiles(next)
  }
  const find = (id) => files.find((f) => f.id === id) || null
  const cancelTimer = (id) => {
    clearTimeout(timers.get(id))
    timers.delete(id)
  }

  const schedule = (id) => {
    cancelTimer(id)
    timers.set(id, setTimeout(() => save(id), SAVE_DELAY))
  }

  // Grava agora (se houver o que gravar). Devolve uma promessa que termina quando o disco respondeu.
  function save(id) {
    cancelTimer(id)
    const { files: started, request } = beginSave(files, id)
    if (!request) return inflight.get(id) || Promise.resolve()
    commit(started)
    const run = Promise.resolve()
      .then(() => api().saveTextFile(request.id, request.text, request.options))
      .catch((err) => {
        console.error('Falha ao gravar o arquivo:', err)
        return { ok: false, error: 'erro' }
      })
      .then((result) => {
        inflight.delete(id)
        if (!find(id)) return
        commit(finishSave(files, id, request.text, result))
        // Digitou enquanto gravava: grava o resto logo em seguida.
        if (shouldSave(find(id))) schedule(id)
      })
    inflight.set(id, run)
    return run
  }

  // Espera a gravação em andamento e grava o que ainda faltar, sem esperar os 300 ms.
  async function flush(id) {
    cancelTimer(id)
    await inflight.get(id)
    if (shouldSave(find(id))) await save(id)
  }

  return {
    files: () => files,
    get: find,
    /** Arquivos que o Windows mandou abrir. Devolve { selectId, failures }. */
    open(results) {
      const r = addOpened(files, results)
      commit(r.files)
      return r
    },
    edit(id, text) {
      if (find(id)?.text === text) return
      commit(editFile(files, id, text))
      if (shouldSave(find(id))) schedule(id)
    },
    /** Tentar de novo depois de um erro. */
    retry(id) {
      const f = find(id)
      if (!f) return
      commit(editFile(files, id, f.text))
      return save(id)
    },
    keepMine(id) {
      commit(keepMine(files, id))
      return save(id)
    },
    async reload(id) {
      cancelTimer(id)
      await inflight.get(id)
      let result
      try {
        result = await api().reloadTextFile(id)
      } catch (err) {
        console.error('Falha ao recarregar o arquivo:', err)
        result = { ok: false, error: 'erro' }
      }
      if (find(id)) commit(applyReload(files, id, result))
    },
    flush,
    /** Ao fechar a janela: grava tudo o que está pendente, em paralelo. */
    flushAll: () => Promise.all(unsavedIds(files).map((id) => flush(id).catch(() => {}))),
    remove(id) {
      cancelTimer(id)
      commit(removeFile(files, id))
      Promise.resolve(api().closeTextFile?.(id)).catch(() => {})
    },
  }
}

/** [arquivos para desenhar, controle estável (não muda entre renderizações)]. */
export function useOpenFiles() {
  const [files, setFiles] = useState([])
  const [controller] = useState(() => createController(setFiles))
  return [files, controller]
}
