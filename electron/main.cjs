const { app, BrowserWindow, ipcMain, nativeTheme, protocol, net, shell, dialog, Menu } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const attachments = require('./attachments.cjs')
const storage = require('./storage.cjs')
const openFile = require('./openFile.cjs')

// O que não é preciso para a janela aparecer só é carregado quando alguém usa (require dentro da função):
// backup.cjs (adm-zip), exportNote.cjs, printNote.cjs e electron-updater deixam a abertura mais lenta se entrarem logo de início.

const isDev = process.argv.includes('--dev')

// Permite rodar com outra pasta de dados (usado nos testes, para não mexer nas notas de verdade).
if (process.env.NOTAS_DATA_DIR) app.setPath('userData', process.env.NOTAS_DATA_DIR)

const attachmentsDir = () => path.join(app.getPath('userData'), 'anexos')

// Resultado da última leitura do notes.json (ver storage.cjs). Decide se podemos gravar e limpar anexos.
let leitura = null

function loadData() {
  leitura = storage.readNotes(app.getPath('userData'))
  avisarLeitura(leitura)
  return leitura.data
}

// Avisa o usuário, sem travar a abertura, quando o arquivo de notas estava danificado.
function avisarLeitura(r) {
  const pasta = app.getPath('userData')
  const aviso = {
    recuperado: {
      message: r.copia ? 'O arquivo de notas estava danificado.' : 'O arquivo de notas não estava lá.',
      detail:
        'Recuperei suas notas do salvamento que tinha sido interrompido.' +
        (r.copia ? ` O arquivo danificado foi guardado em:\n${r.copia}` : ''),
    },
    corrompido: {
      message: 'Não consegui ler o arquivo de notas.',
      detail:
        'O arquivo estava danificado, então o app abriu com um caderno novo. ' +
        `Uma cópia do arquivo danificado foi guardada em:\n${r.copia}` +
        (r.backupAntigo
          ? `\n\nA última cópia de segurança boa (de quando o app abriu pela última vez) está em:\n${r.backupAntigo}`
          : ''),
    },
    erro: {
      message: 'Não consegui ler o arquivo de notas.',
      detail:
        `O arquivo está em ${path.join(pasta, storage.FILE)} e não consegui guardar uma cópia dele. ` +
        'Para não piorar a situação, nada será salvo nesta sessão. Feche o app e guarde esse arquivo em outro lugar antes de abrir de novo.',
    },
  }[r.status]
  if (!aviso) return
  const opcoes = { type: 'warning', title: 'Notas', ...aviso }
  // Sem janela ainda, a caixa de mensagem fica sem dono (o Electron aceita os dois formatos).
  const mostrar = win ? dialog.showMessageBox(win, opcoes) : dialog.showMessageBox(opcoes)
  mostrar.catch(() => {})
}

function saveData(data) {
  if (leitura?.status === 'erro') {
    throw new Error('Não foi possível salvar: o arquivo de notas está danificado e nenhuma cópia pôde ser guardada.')
  }
  if (!storage.isValid(data)) throw new Error('Dados de notas inválidos: nada foi salvo.')
  storage.saveNotes(app.getPath('userData'), data)
}

function saveAttachment({ name, type, bytes }) {
  fs.mkdirSync(attachmentsDir(), { recursive: true })
  const fileName = attachments.storedName(name)
  const buffer = Buffer.from(bytes)
  fs.writeFileSync(path.join(attachmentsDir(), fileName), buffer)
  return {
    url: attachments.urlFor(fileName),
    name: attachments.safeFileName(name),
    size: buffer.length,
    mime: type || attachments.mimeFor(name),
  }
}

// Apaga do disco os anexos que nenhuma nota usa mais (ex.: a nota foi apagada de vez).
// Só apaga arquivos com mais de 1 hora: um anexo recém-colado pode ainda não ter sido salvo na nota.
function cleanupAttachments(referencedUrls) {
  // Com o arquivo de notas danificado, a lista de anexos em uso não é confiável: não apaga nada.
  if (leitura?.status === 'corrompido' || leitura?.status === 'erro') return 0
  if (!fs.existsSync(attachmentsDir())) return 0
  const oneHourAgo = Date.now() - 60 * 60 * 1000
  // Anexos que só as cópias de segurança (notes.corrompido-*, notes.backup*) ainda usam também ficam.
  const emUso = [...referencedUrls, ...storage.urlsDeCopias(app.getPath('userData'))]
  const orphans = attachments
    .orphanFiles(fs.readdirSync(attachmentsDir()), emUso)
    .filter((name) => fs.statSync(path.join(attachmentsDir(), name)).mtimeMs < oneHourAgo)
  for (const name of orphans) fs.rmSync(path.join(attachmentsDir(), name), { force: true })
  return orphans.length
}

// ---------- exportar e importar (arquivo .notas) ----------

const backupFilter = (backup) => ({ name: 'Backup do Notas', extensions: [backup.EXTENSION] })

// Devolve false se o usuário cancelar a janela de salvar.
async function exportNotes(data, referencedUrls) {
  const backup = require('./backup.cjs')
  const today = new Date().toLocaleDateString('sv-SE') // 2026-10-30
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Exportar notas',
    defaultPath: path.join(app.getPath('documents'), `Notas ${today}.${backup.EXTENSION}`),
    filters: [backupFilter(backup)],
  })
  if (canceled || !filePath) return false
  backup.writeBackup(filePath, data, attachmentsDir(), referencedUrls)
  return true
}

// Devolve null se o usuário cancelar; senão, as notas do arquivo (a interface junta com as atuais).
async function importNotes() {
  const backup = require('./backup.cjs')
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Importar notas',
    filters: [backupFilter(backup)],
    properties: ['openFile'],
  })
  if (canceled || !filePaths[0]) return null
  return backup.readBackup(filePaths[0], attachmentsDir())
}

// ---------- exportar UMA nota (PDF, Markdown, texto) e imprimir ----------

const EXPORT_FORMATS = {
  pdf: { title: 'Exportar nota como PDF', filter: { name: 'PDF', extensions: ['pdf'] } },
  md: { title: 'Exportar nota como Markdown', filter: { name: 'Markdown', extensions: ['md'] } },
  txt: { title: 'Exportar nota como texto', filter: { name: 'Texto simples', extensions: ['txt'] } },
}

// Copia as imagens e anexos usados na nota para "<nome>.assets/", ao lado do .md,
// e devolve a função que diz o caminho relativo de cada um (para os links do Markdown).
// Só copia endereços notas://anexos/ que existem de verdade: nada de caminhos arbitrários.
function copyNoteAssets(doc, mdFile) {
  const exportNote = require('./exportNote.cjs')
  const folderName = `${path.basename(mdFile, path.extname(mdFile))}.assets`
  const found = exportNote
    .assetSources(doc)
    .map((src) => ({ src, file: attachments.resolveAttachment(attachmentsDir(), src) }))
    .filter(({ file }) => file && fs.existsSync(file))
  if (!found.length) return () => null
  const names = exportNote.assetFileNames(found.map(({ file }) => path.basename(file)))
  const folder = path.join(path.dirname(mdFile), folderName)
  fs.mkdirSync(folder, { recursive: true })
  const paths = new Map()
  found.forEach(({ src, file }, i) => {
    fs.copyFileSync(file, path.join(folder, names[i]))
    paths.set(src, `${folderName}/${names[i]}`)
  })
  return (src) => paths.get(src) || null
}

// note = { title, html, doc } (doc é o JSON do editor). Devolve false se o usuário cancelar.
async function exportOneNote(format, note) {
  const exportNote = require('./exportNote.cjs')
  const printNote = require('./printNote.cjs')
  const kind = EXPORT_FORMATS[format]
  if (!kind) throw new Error(`Formato desconhecido: ${format}`)
  // O nome é higienizado aqui também: o processo principal não confia no que vem da interface.
  const name = exportNote.safeExportName(note.title)
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: kind.title,
    defaultPath: path.join(app.getPath('documents'), `${name}.${kind.filter.extensions[0]}`),
    filters: [kind.filter],
  })
  if (canceled || !filePath) return false
  if (format === 'pdf') fs.writeFileSync(filePath, await printNote.renderPdf(win, note))
  else if (format === 'txt') fs.writeFileSync(filePath, exportNote.toPlainText(note.doc))
  else fs.writeFileSync(filePath, exportNote.toMarkdown(note.doc, { assetPath: copyNoteAssets(note.doc, filePath) }))
  return true
}

// notas://anexos/<arquivo> funciona como um "servidor de arquivos" local para as imagens e anexos das notas.
protocol.registerSchemesAsPrivileged([
  { scheme: attachments.SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

function serveAttachments() {
  protocol.handle(attachments.SCHEME, (request) => {
    const file = attachments.resolveAttachment(attachmentsDir(), request.url)
    if (!file || !fs.existsSync(file)) return new Response('Anexo não encontrado', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

let win

// ---------- arquivos .txt e .md abertos pelo Windows (duplo clique, "Abrir com") ----------

// Ficam fora do notes.json: a interface edita o texto e o principal grava de volta no próprio arquivo.
// A interface só fala por id; o caminho nunca vem dela (ver openFile.cjs e src/arquivoExterno.d.ts).
const arquivosAbertos = openFile.createRegistry()
const filaArquivos = openFile.createOpenQueue({
  open: (caminho) => arquivosAbertos.open(caminho),
  send: (lote) => {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('files:open', lote)
  },
})

// Argumentos de uma instância do app. A segunda instância manda os dela pelo lock (additionalData),
// porque o argv do evento 'second-instance' pode vir reordenado ou com extras do Chromium.
const argumentosDesta = { argv: process.argv, cwd: process.cwd(), defaultApp: !!process.defaultApp }
const arquivosDe = ({ argv, cwd, defaultApp }) => openFile.filesFromArgv(argv, { isDev: !!defaultApp, cwd })

// Só uma janela do Notas por vez: duas instâncias gravariam o mesmo notes.json uma por cima da outra.
// Como um "app já aberto" no navegador: a segunda vez só traz a primeira para frente (e repassa o arquivo, se tiver).
const primeiraInstancia = app.requestSingleInstanceLock(argumentosDesta)
if (!primeiraInstancia) app.quit()
else filaArquivos.receive(arquivosDe(argumentosDesta)) // ainda sem interface: espera na fila até o takeOpenFiles()
app.on('second-instance', (_event, commandLine, workingDirectory, additionalData) => {
  const dados = Array.isArray(additionalData?.argv)
    ? {
        argv: additionalData.argv,
        cwd: typeof additionalData.cwd === 'string' ? additionalData.cwd : workingDirectory,
        defaultApp: additionalData.defaultApp === true,
      }
    : { argv: commandLine, cwd: workingDirectory, defaultApp: !!process.defaultApp }
  filaArquivos.receive(arquivosDe(dados))
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
})

// Fechamento: antes de fechar, a interface grava o que foi digitado nos últimos 300 ms e confirma.
let fechamentoAprovado = false // true depois da gravação: o próximo "close" fecha de verdade
let confirmarGravacao = null // função que fecha a janela, guardada enquanto a interface não confirma
const TEMPO_LIMITE_GRAVACAO = 2000 // rede de segurança: se a interface travar, fecha mesmo assim

function createWindow() {
  const dark = nativeTheme.shouldUseDarkColors
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 760,
    minHeight: 480,
    title: 'Notas',
    show: false, // aparece só quando a primeira tela estiver pintada (ready-to-show), sem janela vazia piscando
    // Instalado, a janela usa o ícone do próprio Notas.exe; rodando pelo npm, aponta para o arquivo.
    icon: app.isPackaged ? undefined : path.join(__dirname, '..', 'build', 'icon.ico'),
    backgroundMaterial: 'mica',
    backgroundColor: '#00000000',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: dark ? '#e8e8e8' : '#1f1f1f',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
    },
  })

  nativeTheme.on('updated', () => {
    win.setTitleBarOverlay({
      symbolColor: nativeTheme.shouldUseDarkColors ? '#e8e8e8' : '#1f1f1f',
    })
  })

  // Primeiro "close" é cancelado para dar tempo de gravar; depois a janela fecha de verdade.
  win.on('close', (event) => {
    if (fechamentoAprovado) return
    event.preventDefault()
    if (confirmarGravacao) return // já está esperando a interface gravar
    const fechar = () => {
      clearTimeout(rede)
      confirmarGravacao = null
      fechamentoAprovado = true
      if (win && !win.isDestroyed()) win.close()
    }
    const rede = setTimeout(fechar, TEMPO_LIMITE_GRAVACAO)
    confirmarGravacao = fechar
    if (win.webContents.isDestroyed()) return fechar()
    win.webContents.send('app:before-close')
  })

  // Mostra a janela quando o conteúdo está pronto. Se algo impedir o ready-to-show (falha ao carregar a página),
  // a janela aparece mesmo assim: melhor uma janela com erro do que um app invisível.
  const mostrar = () => {
    if (win && !win.isDestroyed() && !win.isVisible()) win.show()
  }
  win.once('ready-to-show', mostrar)
  win.webContents.once('did-fail-load', mostrar)
  setTimeout(mostrar, 5000)

  // Página (re)carregando: o que chegar até o próximo takeOpenFiles() espera na fila, em vez de ir para uma página sem ouvinte.
  win.webContents.on('did-start-loading', () => filaArquivos.reset())

  // Links dentro das notas abrem no navegador, não dentro do app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev) win.loadURL('http://localhost:5173')
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

// ---------- atualização automática ----------

// A interface pode abrir depois que a verificação terminou, então guardamos o último aviso
// para ela pedir quando estiver pronta (update:get).
let lastUpdateEvent = null

function setupUpdates() {
  const { autoUpdater } = require('electron-updater')
  // Só verifica; o download começa quando o usuário aceitar no modal.
  autoUpdater.autoDownload = false
  // Se o usuário recusou, nada é instalado escondido ao fechar o app.
  autoUpdater.autoInstallOnAppQuit = false

  const send = (event) => {
    if (event.type === 'available') lastUpdateEvent = event
    win?.webContents.send('update:status', event)
  }
  autoUpdater.on('update-available', (info) => send({ type: 'available', version: info.version }))
  autoUpdater.on('download-progress', (p) => send({ type: 'progress', percent: p.percent }))
  autoUpdater.on('update-downloaded', (info) => send({ type: 'downloaded', version: info.version }))
  autoUpdater.on('error', (err) => send({ type: 'error', message: err?.message }))

  const check = () => autoUpdater.checkForUpdates().catch(() => {})
  check()
  // Quem deixa o app aberto o dia todo também fica sabendo das versões novas.
  setInterval(check, 4 * 60 * 60 * 1000)
}

ipcMain.handle('notes:load', () => loadData())
ipcMain.handle('notes:save', (_e, data) => saveData(data))
ipcMain.handle('notes:export', (_e, data, referencedUrls) => exportNotes(data, referencedUrls))
ipcMain.handle('notes:import', () => importNotes())
ipcMain.handle('note:export', (_e, format, note) => exportOneNote(format, note))
ipcMain.handle('note:print', (_e, note) => require('./printNote.cjs').printNote(win, note))
ipcMain.handle('attachments:save', (_e, file) => saveAttachment(file))
ipcMain.handle('attachments:cleanup', (_e, referencedUrls) => cleanupAttachments(referencedUrls))
ipcMain.handle('attachments:open', (_e, url) => {
  const file = attachments.resolveAttachment(attachmentsDir(), url)
  if (file) return shell.openPath(file)
})
ipcMain.handle('update:get', () => lastUpdateEvent)
ipcMain.handle('update:download', () => require('electron-updater').autoUpdater.downloadUpdate())
// quitAndInstall(isSilent, isForceRunAfter): instala sem mostrar a tela do instalador e reabre o app sozinho.
ipcMain.handle('update:install', () => require('electron-updater').autoUpdater.quitAndInstall(true, true))
ipcMain.handle('files:take', () => filaArquivos.take())
ipcMain.handle('files:save', (_e, id, text, options) => arquivosAbertos.save(id, text, { overwrite: options?.overwrite === true }))
ipcMain.handle('files:reload', (_e, id) => arquivosAbertos.reload(id))
ipcMain.handle('files:close', (_e, id) => arquivosAbertos.close(id))
ipcMain.handle('app:version', () => app.getVersion())
// Tema escolhido nas Configurações. O CSS acompanha por prefers-color-scheme, e o evento "updated" do nativeTheme
// (em createWindow) atualiza a cor dos botões da janela. A interface não é confiável: qualquer outro valor é ignorado.
const TEMAS = new Map([['claro', 'light'], ['escuro', 'dark'], ['auto', 'system']])
ipcMain.handle('app:set-theme', (_e, modo) => {
  if (typeof modo === 'string' && TEMAS.has(modo)) nativeTheme.themeSource = TEMAS.get(modo)
})
// A interface avisa que já gravou; aí a janela pode fechar.
ipcMain.handle('app:close-ready', () => confirmarGravacao?.())

// Faz o Windows tratar o app como "Notas" na barra de tarefas, e não como Electron.
app.setAppUserModelId('com.lucas.notas')
app.whenReady().then(() => {
  if (!primeiraInstancia) return
  // Menu enxuto: evita que o menu padrão do Electron roube Ctrl+=/-/0 (zoom) e Ctrl+C/X (copiar/recortar linha).
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Janela',
        submenu: [
          ...(isDev ? [{ role: 'reload' }, { role: 'forceReload' }] : []),
          { role: 'toggleDevTools' },
          { role: 'togglefullscreen' },
          { role: 'close' },
        ],
      },
    ]),
  )
  serveAttachments()
  createWindow()
  if (app.isPackaged) setupUpdates()
})
app.on('window-all-closed', () => app.quit())
