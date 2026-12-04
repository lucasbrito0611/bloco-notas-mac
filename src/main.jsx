import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
// Inter: fonte livre parecida com a SF Pro do Mac. Vai junto no app, então funciona sem internet.
import '@fontsource-variable/inter/opsz.css'
import './styles.css'
import { applyAppearance, loadSettings } from './configuracoes.js'

// Fora do Electron (ex.: abrindo o Vite no navegador), salva no localStorage
// e guarda os anexos dentro da própria nota, como data URL.
if (!window.notesApi) {
  window.notesApi = {
    load: async () => JSON.parse(localStorage.getItem('notes') || 'null'),
    save: async (data) => localStorage.setItem('notes', JSON.stringify(data)),
    saveAttachment: async ({ name, type, bytes }) => {
      const url = await new Promise((ok) => {
        const reader = new FileReader()
        reader.onload = () => ok(reader.result)
        reader.readAsDataURL(new Blob([bytes], { type }))
      })
      return { url, name, size: bytes.byteLength, mime: type }
    },
    // Exportar e importar só existem no app de verdade (precisam das janelas de arquivo do Windows).
    exportNotes: async () => alert('Exportar só funciona no app instalado.'),
    importNotes: async () => (alert('Importar só funciona no app instalado.'), null),
    exportNote: async () => (alert('Exportar a nota só funciona no app instalado.'), false),
    printNote: async () => (alert('Imprimir só funciona no app instalado.'), false),
    openAttachment: async (url) => window.open(url),
    cleanupAttachments: async () => 0,
    version: async () => 'web',
    // O tema do navegador não é controlado por aqui: nada a fazer fora do Electron.
    setTheme: async () => {},
    getUpdate: async () => null,
    downloadUpdate: async () => {},
    installUpdate: async () => {},
    onUpdate: () => () => {},
    // Abrir .txt/.md do Windows só existe no app de verdade.
    takeOpenFiles: async () => [],
    onOpenFiles: () => () => {},
    saveTextFile: async () => ({ ok: false, error: 'erro', message: 'Só funciona no app instalado.' }),
    reloadTextFile: async () => ({ ok: false, path: '', name: '', error: 'erro', message: 'Só funciona no app instalado.' }),
    closeTextFile: async () => {},
    // No navegador, o localStorage já grava na hora: não há nada a fazer antes de fechar.
    onBeforeClose: () => () => {},
    confirmClose: async () => {},
  }
}

// Aplica a aparência escolhida antes do primeiro desenho, para a tela não piscar com a aparência padrão.
applyAppearance(loadSettings(localStorage).appearance)

createRoot(document.getElementById('root')).render(<App />)
