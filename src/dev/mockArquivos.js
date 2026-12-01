// Mock mínimo dos métodos de arquivo (contrato em src/arquivoExterno.d.ts), só para testar no navegador.
// Ligado apenas em desenvolvimento, com ?mock-arquivos na URL (veja App.jsx). Sai na integração com a frente B1.
// No console: __mockArquivos.log (chamadas), .abrir(nome, texto, opções), .alterarFora(id, texto), .grande(linhas), .falha(...).

export function installMockArquivos(api, params = new URLSearchParams(location.search)) {
  const log = { saves: [], reloads: [], closes: [], takes: 0 }
  const disk = new Map() // id → { path, name, text, mtimeMs, readOnly, changedOutside }
  const listeners = new Set()
  const idOf = (path) => 'f' + Array.from(path).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)

  const result = (id) => {
    const f = disk.get(id)
    return { ok: true, id, path: f.path, name: f.name, text: f.text, encoding: 'utf8', eol: '\r\n', mtimeMs: f.mtimeMs }
  }
  const put = (name, text, { folder = 'C:\\Users\\Ana\\Documentos', readOnly = false } = {}) => {
    const path = `${folder}\\${name}`
    const id = idOf(path)
    disk.set(id, { path, name, text, mtimeMs: Date.now(), readOnly, changedOutside: false })
    return result(id)
  }
  const emit = (results) => listeners.forEach((cb) => cb(results))

  let queue = [
    put('lista de compras.txt', 'Lista de compras\n\n- arroz\n- feijão\n\tcom tab\n  com dois espaços\n\n\nfim\n'),
    put('LEIAME.md', '# Projeto\n\nTexto em **Markdown** fica como texto simples.\n\n## Seções\n\n- item 1\n- item 2\n', {
      folder: 'C:\\Users\\Ana\\Documentos\\Projetos\\um caminho bem comprido\\que precisa ser truncado na barra',
    }),
  ]
  if (params.get('mock-arquivos') === 'falha') queue.push({ ok: false, path: 'C:\\Downloads\\video.txt', name: 'video.txt', error: 'grande-demais', size: 12 * 1024 * 1024 })

  Object.assign(api, {
    takeOpenFiles: async () => {
      log.takes++
      const q = queue
      queue = []
      return q
    },
    onOpenFiles: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    saveTextFile: async (id, text, options = {}) => {
      log.saves.push({ id, text, options, at: performance.now() })
      const f = disk.get(id)
      if (!f) return { ok: false, error: 'id-desconhecido' }
      if (f.readOnly) return { ok: false, error: 'sem-permissao' }
      if (f.changedOutside && !options.overwrite) return { ok: false, error: 'alterado-fora' }
      Object.assign(f, { text, changedOutside: false, mtimeMs: Date.now() })
      return { ok: true, mtimeMs: f.mtimeMs, encoding: 'utf8' }
    },
    reloadTextFile: async (id) => {
      log.reloads.push(id)
      const f = disk.get(id)
      if (!f) return { ok: false, path: '', name: '', error: 'nao-encontrado' }
      f.changedOutside = false
      return result(id)
    },
    closeTextFile: async (id) => {
      log.closes.push(id)
    },
  })

  window.__mockArquivos = {
    log,
    disk,
    abrir: (name, text, opts) => emit([put(name, text, opts)]),
    // Abrir de novo pelo Windows lê o arquivo outra vez (o principal atualiza a data de modificação).
    reabrir: (id) => ((disk.get(id).changedOutside = false), emit([result(id)])),
    alterarFora: (id, text) => Object.assign(disk.get(id), { text, changedOutside: true, mtimeMs: Date.now() }),
    grande: (linhas = 20000) => {
      const text = Array.from({ length: linhas }, (_, i) => `Linha ${i + 1}: o rato roeu a roupa do rei de Roma ${'.'.repeat(i % 20)}`).join('\n')
      emit([put(`grande-${linhas}.txt`, text)])
      return text.length
    },
    falha: (error = 'binario', extra = {}) => emit([{ ok: false, path: 'C:\\x\\arquivo.txt', name: 'arquivo.txt', error, ...extra }]),
  }
}
