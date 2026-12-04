const { contextBridge, ipcRenderer } = require('electron')

// Arquivos .txt/.md que o Windows mandou abrir depois que a interface carregou. O ouvinte do Electron fica ligado desde o
// carregamento do preload; o que chegar enquanto a interface ainda não assinou (onOpenFiles) espera aqui e é entregue
// ao primeiro assinante. Assim não importa se a interface assina antes ou depois de chamar takeOpenFiles().
const assinantes = new Set()
let lotesEsperando = []
ipcRenderer.on('files:open', (_e, lote) => {
  if (!assinantes.size) return lotesEsperando.push(lote)
  for (const a of [...assinantes]) a.callback(lote)
})

contextBridge.exposeInMainWorld('notesApi', {
  takeOpenFiles: () => ipcRenderer.invoke('files:take'),
  onOpenFiles: (callback) => {
    const assinante = { callback }
    assinantes.add(assinante)
    if (lotesEsperando.length) {
      const lotes = lotesEsperando
      lotesEsperando = []
      // Em seguida (não dentro da própria chamada), para a interface já ter guardado a função de cancelar.
      queueMicrotask(() => {
        if (assinantes.has(assinante)) lotes.forEach((lote) => callback(lote))
        else lotesEsperando.unshift(...lotes) // cancelou antes de receber: o próximo assinante recebe
      })
    }
    return () => assinantes.delete(assinante)
  },
  saveTextFile: (id, text, options) => ipcRenderer.invoke('files:save', id, text, options),
  reloadTextFile: (id) => ipcRenderer.invoke('files:reload', id),
  closeTextFile: (id) => ipcRenderer.invoke('files:close', id),
  load: () => ipcRenderer.invoke('notes:load'),
  save: (data) => ipcRenderer.invoke('notes:save', data),
  exportNotes: (data, referencedUrls) => ipcRenderer.invoke('notes:export', data, referencedUrls),
  importNotes: () => ipcRenderer.invoke('notes:import'),
  // Uma nota só: format = 'pdf' | 'md' | 'txt'; note = { title, html, doc }.
  exportNote: (format, note) => ipcRenderer.invoke('note:export', format, note),
  printNote: (note) => ipcRenderer.invoke('note:print', note),
  saveAttachment:(file) => ipcRenderer.invoke('attachments:save', file),
  openAttachment: (url) => ipcRenderer.invoke('attachments:open', url),
  cleanupAttachments: (referencedUrls) => ipcRenderer.invoke('attachments:cleanup', referencedUrls),
  version: () => ipcRenderer.invoke('app:version'),
  // modo = 'auto' | 'claro' | 'escuro' (o processo principal ignora qualquer outro valor)
  setTheme: (modo) => ipcRenderer.invoke('app:set-theme', modo),
  getUpdate: () => ipcRenderer.invoke('update:get'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdate: (callback) => {
    const listener = (_e, status) => callback(status)
    ipcRenderer.on('update:status', listener)
    return () => ipcRenderer.removeListener('update:status', listener)
  },
  // Antes de fechar a janela, o processo principal pede para gravar; confirmClose() avisa que já gravou.
  onBeforeClose: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('app:before-close', listener)
    return () => ipcRenderer.removeListener('app:before-close', listener)
  },
  confirmClose: () => ipcRenderer.invoke('app:close-ready'),
})
