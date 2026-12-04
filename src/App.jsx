import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { buildExtensions, nodeForAttachment } from './editor/extensions.js'
import { initialUpdate, updateReducer, showUpdateModal, showUpdateButton } from './updates.js'
import { useListMotion, collapse } from './motion.js'
import { CHANGELOG, newsSince } from './changelog.js'
import { FindBar } from './components/FindBar.jsx'
import { PaletteModal } from './components/PaletteModal.jsx'
import { ContextMenu } from './components/ContextMenu.jsx'
import { FileEditor } from './components/FileEditor.jsx'
import { useOpenFiles } from './components/useOpenFiles.js'
import { SettingsModal } from './components/SettingsModal.jsx'
import { useSettings } from './useConfiguracoes.js'
import { ACTIONS, actionById, formatKey, resolveBindings } from './atalhos.js'
import { globalActionFor, editorActionFromOutside, withShortcut } from './atalhosApp.js'
import { OPEN_FILES, filterFiles, folderOf, extOf, hasPendingEdit, openFailureMessage } from './arquivos.js'
import { textToHtml } from './editor/plainText.js'
import appIcon from '../build/icon.png'
import {
  ALL,
  DEFAULT_FOLDER,
  DEFAULT_SORT,
  SORT_OPTIONS,
  isValidSort,
  uid,
  initialData,
  titleOf,
  previewOf,
  isBlank,
  normalize,
  shortDate,
  longDate,
  filterNotes,
  groupNotes,
  moveNote,
  duplicateNote,
  removeFolder,
  TRASH,
  TRASH_DAYS,
  countNotes,
  moveToTrash,
  restoreNote,
  deleteForever,
  emptyTrash,
  purgeTrash,
  daysLeft,
  attachmentUrls,
  mergeData,
  importMessage,
  quickOpenNotes,
  pushNavHistory,
  stepNavHistory,
} from './notes.js'

// ---------- ícones ----------

// Desenhos da Lucide (lucide.dev, licença ISC), de traço fino e arredondado como os ícones do Mac.
// Os da Apple (SF Symbols) não podem ser copiados. O "check" foi desenhado aqui, com bolinhas como no Notas.
const ICONS = {
  compose:
    'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.4 2.6a1 1 0 0 1 3 3l-9 9a2 2 0 0 1-.85.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.85z',
  trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6',
  pin: 'M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
  check: 'M2.5 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M4.2 7.1l1 1 1.9-2.1M2.5 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 7h9M12 17h9',
  table: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M3 15h18M9 3v18M15 3v18',
  clip: 'M13.23 20.25 21 12.3M16 6l-8.41 8.59a2 2 0 0 0 2.82 2.82l8.42-8.58a4 4 0 0 0-5.66-5.66l-8.42 8.58a6 6 0 1 0 8.49 8.49',
  folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
  newFolder:
    'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2zM12 10v6M9 13h6',
  search: 'M21 21l-4.34-4.34M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  sidebar: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 3v18',
  export: 'M12 3v12M17 8l-5-5-5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  import: 'M12 15V3M7 10l5 5 5-5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  close: 'M18 6 6 18M6 6l12 12',
  sort: 'M3 8l4-4 4 4M7 4v16M21 16l-4 4-4-4M17 20V4',
  fileText: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8',
  settings:
    'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
}

function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

// ---------- editor ----------

// Salva cada arquivo como anexo e insere na nota: imagens aparecem inline, o resto vira um cartão.
async function insertFiles(editor, files, pos) {
  const nodes = []
  for (const file of files) {
    const saved = await window.notesApi.saveAttachment({ name: file.name || 'imagem.png', type: file.type, bytes: await file.arrayBuffer() })
    nodes.push(nodeForAttachment(saved))
  }
  if (!nodes.length || editor.isDestroyed) return
  editor.chain().insertContentAt(pos ?? editor.state.selection.to, nodes).focus().run()
}

// Fecha um menu suspenso ao clicar fora dele.
function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  return { open, setOpen, ref }
}

// id = ação de src/atalhos.js: o atalho em vigor aparece à direita de cada item.
const FORMATS = [
  { id: 'fmt-h1', label: 'Título', cls: 'fmt-h1', run: (c) => c.setHeading({ level: 1 }), active: (e) => e.isActive('heading', { level: 1 }) },
  { id: 'fmt-h2', label: 'Cabeçalho', cls: 'fmt-h2', run: (c) => c.setHeading({ level: 2 }), active: (e) => e.isActive('heading', { level: 2 }) },
  { id: 'fmt-h3', label: 'Subcabeçalho', cls: 'fmt-h3', run: (c) => c.setHeading({ level: 3 }), active: (e) => e.isActive('heading', { level: 3 }) },
  { id: 'fmt-p', label: 'Corpo', cls: '', run: (c) => c.setParagraph(), active: (e) => e.isActive('paragraph') },
  { id: 'fmt-code', label: 'Monoespaçado', cls: 'fmt-mono', run: (c) => c.toggleCodeBlock(), active: (e) => e.isActive('codeBlock') },
  { id: 'fmt-bullet', label: '• Lista com marcadores', cls: '', run: (c) => c.toggleBulletList(), active: (e) => e.isActive('bulletList') },
  { id: 'fmt-ordered', label: '1. Lista numerada', cls: '', run: (c) => c.toggleOrderedList(), active: (e) => e.isActive('orderedList') },
]

const MARKS = [
  { name: 'bold', id: 'fmt-bold', label: 'N', title: 'Negrito', cls: 'b' },
  { name: 'italic', id: 'fmt-italic', label: 'I', title: 'Itálico', cls: 'i' },
  { name: 'underline', id: 'fmt-underline', label: 'S', title: 'Sublinhado', cls: 'u' },
  { name: 'strike', id: 'fmt-strike', label: 'S', title: 'Tachado', cls: 's' },
]

// Menu "Aa". Mostra o atalho de cada formato, para quem não conhece descobrir, e leva para as Configurações.
function FormatMenu({ editor, bindings, onCustomize }) {
  const { open, setOpen, ref } = usePopover()

  return (
    <div className="format-menu" ref={ref}>
      <button className={`tool ${open ? 'on' : ''}`} title="Formatar" onClick={() => setOpen(!open)}>
        <span className="aa">Aa</span>
      </button>
      {open && (
        <div className="popover format-popover">
          <div className="marks">
            {MARKS.map((m) => (
              <button
                key={m.name}
                className={`mark-btn ${m.cls} ${editor.isActive(m.name) ? 'on' : ''}`}
                title={withShortcut(m.title, bindings[m.id])}
                aria-label={m.title}
                onClick={() => editor.chain().focus().toggleMark(m.name).run()}
              >
                {m.label}
              </button>
            ))}
          </div>
          {FORMATS.map((f) => (
            <button
              key={f.label}
              className={`fmt ${f.cls} ${f.active(editor) ? 'on' : ''}`}
              onClick={() => {
                f.run(editor.chain().focus()).run()
                setOpen(false)
              }}
            >
              <span className="fmt-label">{f.label}</span>
              {bindings[f.id] && <kbd className="fmt-kbd">{formatKey(bindings[f.id])}</kbd>}
            </button>
          ))}
          <div className="popover-sep" />
          <button
            className="fmt fmt-link"
            onClick={() => {
              setOpen(false)
              onCustomize()
            }}
          >
            Personalizar atalhos…
          </button>
        </div>
      )}
    </div>
  )
}

const TABLE_ACTIONS = [
  { label: 'Adicionar linha acima', run: (c) => c.addRowBefore() },
  { label: 'Adicionar linha abaixo', run: (c) => c.addRowAfter() },
  { label: 'Adicionar coluna à esquerda', run: (c) => c.addColumnBefore() },
  { label: 'Adicionar coluna à direita', run: (c) => c.addColumnAfter() },
  { label: 'Apagar linha', run: (c) => c.deleteRow(), danger: true },
  { label: 'Apagar coluna', run: (c) => c.deleteColumn(), danger: true },
  { label: 'Apagar tabela', run: (c) => c.deleteTable(), danger: true },
]

// Fora de uma tabela, o botão insere uma tabela 3×3. Dentro dela, abre as opções de linhas e colunas.
function TableMenu({ editor }) {
  const { open, setOpen, ref } = usePopover()
  const inTable = editor.isActive('table')

  return (
    <div className="format-menu" ref={ref}>
      <button
        className={`tool ${inTable ? 'on' : ''}`}
        title={inTable ? 'Opções da tabela' : 'Inserir tabela'}
        onClick={() => (inTable ? setOpen(!open) : editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: false }).run())}
      >
        <Icon name="table" />
      </button>
      {open && inTable && (
        <div className="popover">
          {TABLE_ACTIONS.map((a) => (
            <button
              key={a.label}
              className={`fmt ${a.danger ? 'danger' : ''}`}
              onClick={() => {
                a.run(editor.chain().focus()).run()
                setOpen(false)
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Exportar a nota aberta (PDF, Markdown, texto) ou imprimir. Os mesmos comandos estão na paleta (Ctrl+Shift+P).
const SHARE_ACTIONS = [
  { label: 'Exportar como PDF…', format: 'pdf' },
  { label: 'Exportar como Markdown…', format: 'md' },
  { label: 'Exportar como texto…', format: 'txt' },
  { label: 'Imprimir…', format: 'print', id: 'print-note' },
]

function ShareMenu({ onExport, onPrint, bindings }) {
  const { open, setOpen, ref } = usePopover()
  return (
    <div className="format-menu" ref={ref}>
      <button className={`tool ${open ? 'on' : ''}`} title="Exportar ou imprimir nota" onClick={() => setOpen(!open)}>
        <Icon name="export" />
      </button>
      {open && (
        <div className="popover">
          {SHARE_ACTIONS.map((a) => (
            <button
              key={a.format}
              className="fmt"
              onClick={() => {
                setOpen(false)
                if (a.format === 'print') onPrint()
                else onExport(a.format)
              }}
            >
              <span className="fmt-label">{a.label}</span>
              {a.id && bindings[a.id] && <kbd className="fmt-kbd">{formatKey(bindings[a.id])}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// end (a busca) fica na mesma barra da formatação.
// getBindings: função estável que lê os atalhos em vigor a cada tecla (mudar um atalho não recria o editor).
// bindings: os mesmos atalhos, para mostrar nas dicas e no menu "Aa".
function NoteEditor({ note, onChange, onTogglePin, onRestore, onChordChange, onExport, onPrint, findBar, editorRef, end, getBindings, bindings, onCustomizeShortcuts }) {
  const fileInput = useRef(null)
  const inTrash = Boolean(note.deletedAt)
  const editor = useEditor({
    extensions: buildExtensions({ onFiles: insertFiles, onChordChange, getBindings }),
    content: note.html,
    // Nota no lixo é só para leitura: para editar, primeiro recupere.
    editable: !inTrash,
    autofocus: !inTrash && isBlank(note) ? 'start' : false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      // Duplo clique num anexo abre o arquivo no programa padrão do Windows.
      handleDoubleClickOn: (_view, _pos, node) => {
        if (node.type.name !== 'attachment') return false
        window.notesApi.openAttachment(node.attrs.src)
        return true
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getHTML(), editor.getText({ blockSeparator: '\n' })),
  })

  useEffect(() => {
    editorRef.current = editor
    return () => (editorRef.current = null)
  }, [editor, editorRef])

  // O false evita o evento "update": sem ele, só abrir a nota mudaria a data de edição dela.
  useEffect(() => {
    editor?.setEditable(!inTrash, false)
  }, [editor, inTrash])

  if (!editor) return null
  if (inTrash) {
    return (
      <>
        <header className="editor-bar drag">{end}</header>
        <FindBar editor={editor} readOnly {...findBar} />
        <div className="trash-banner">
          <span>
            Esta nota está em Apagadas Recentemente e será apagada de vez em {daysLeft(note)} {daysLeft(note) === 1 ? 'dia' : 'dias'}.
          </span>
          <button className="btn primary" onClick={onRestore}>
            Recuperar
          </button>
        </div>
        <div className="editor-scroll">
          <div className="note-date">{longDate(note.updatedAt)}</div>
          <EditorContent editor={editor} className="editor" />
        </div>
      </>
    )
  }
  return (
    <>
      <header className="editor-bar drag">
        <div className="tools no-drag">
          <FormatMenu editor={editor} bindings={bindings} onCustomize={onCustomizeShortcuts} />
          <button
            className={`tool ${editor.isActive('taskList') ? 'on' : ''}`}
            title={withShortcut('Lista de verificação', bindings['fmt-task'])}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
          >
            <Icon name="check" />
          </button>
          <TableMenu editor={editor} />
          <button className="tool" title="Anexar imagem ou arquivo" onClick={() => fileInput.current.click()}>
            <Icon name="clip" />
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              insertFiles(editor, [...e.target.files])
              e.target.value = ''
            }}
          />
          <button className={`tool ${note.pinned ? 'on' : ''}`} title={note.pinned ? 'Desafixar nota' : 'Fixar nota'} onClick={onTogglePin}>
            <Icon name="pin" />
          </button>
          <ShareMenu onExport={onExport} onPrint={onPrint} bindings={bindings} />
        </div>
        {end}
      </header>
      <FindBar editor={editor} readOnly={false} {...findBar} />
      <div className="editor-scroll" onMouseDown={(e) => e.target === e.currentTarget && editor.commands.focus('end')}>
        <div className="note-date">{longDate(note.updatedAt)}</div>
        <EditorContent editor={editor} className="editor" />
      </div>
    </>
  )
}

// ---------- atualização ----------

function UpdateModal({ update, currentVersion, onAccept, onDismiss, onClose }) {
  const { phase, version, percent, error } = update
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-labelledby="update-title">
        <img className="modal-icon" src={appIcon} alt="" />
        {phase === 'available' && (
          <>
            <h2 id="update-title">Nova versão disponível</h2>
            <p>
              O Notas {version} está disponível. Você está usando a versão {currentVersion}.
              <br />
              Ao atualizar, o app fecha e abre de novo sozinho.
            </p>
            <div className="modal-actions">
              <button className="btn" onClick={onDismiss}>
                Agora não
              </button>
              <button className="btn primary" autoFocus onClick={onAccept}>
                Atualizar
              </button>
            </div>
          </>
        )}
        {phase === 'downloading' && (
          <>
            <h2 id="update-title">Baixando o Notas {version}…</h2>
            <div className="progress">
              <div style={{ width: `${percent}%` }} />
            </div>
            <p className="muted">{percent}%</p>
          </>
        )}
        {phase === 'installing' && (
          <>
            <h2 id="update-title">Instalando…</h2>
            <p className="muted">O Notas vai fechar e abrir de novo em alguns segundos.</p>
          </>
        )}
        {phase === 'error' && (
          <>
            <h2 id="update-title">Não foi possível atualizar</h2>
            <p className="muted">{error}</p>
            <div className="modal-actions">
              <button className="btn" onClick={onClose}>
                Fechar
              </button>
              <button className="btn primary" onClick={onAccept}>
                Tentar de novo
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ---------- novidades ----------

// Histórico até a versão instalada (a entrada da próxima versão pode já estar escrita no código).
// Fora do app, sem número de versão, mostra tudo.
const allNews = (version) => {
  const entries = newsSince(CHANGELOG, '0.0.0', version)
  return entries.length ? entries : CHANGELOG
}

// Aparece sozinha depois de uma atualização, com o que mudou desde a última versão aberta.
// O link "Novidades" na barra lateral abre a mesma janela com o histórico inteiro.
function NewsModal({ entries, title, onClose }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal news" role="dialog" aria-labelledby="news-title" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <img className="modal-icon" src={appIcon} alt="" />
        <h2 id="news-title">{title}</h2>
        <div className="news-list">
          {entries.map((e) => (
            <section key={e.version}>
              {entries.length > 1 && <h3>Versão {e.version}</h3>}
              <ul>
                {e.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn primary" autoFocus onClick={onClose}>
            Continuar
          </button>
        </div>
      </div>
    </div>
  )
}

// Arquivos que o Windows mandou abrir, mas não deu (grande demais, não é texto, sumiu...).
function OpenFailuresModal({ failures, onClose }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="alertdialog" aria-labelledby="open-fail-title" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <img className="modal-icon" src={appIcon} alt="" />
        <h2 id="open-fail-title">{failures.length === 1 ? 'Não foi possível abrir o arquivo' : 'Não foi possível abrir alguns arquivos'}</h2>
        {failures.map((f, i) => (
          <p key={`${f.path}-${i}`} className="open-fail">
            {openFailureMessage(f)}
          </p>
        ))}
        <div className="modal-actions">
          <button className="btn primary" autoFocus onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------- app ----------

// O Electron embrulha os erros do processo principal ("Error invoking remote method..."); fica só a mensagem.
const ipcError = (err) => String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const clampZoom = (v) => Math.round(Math.min(1.8, Math.max(0.7, v)) * 10) / 10
// Pastas que não existem de verdade: não dá para renomear nem soltar notas nelas (a lixeira aceita soltar).
const isVirtualFolder = (id) => id === ALL || id === TRASH || id === OPEN_FILES
// Atalho padrão de cada ação: o useSettings usa para apagar o override quando o usuário volta ao padrão.
const defaultKeyOf = (id) => actionById(id)?.defaultKey
// Onde está o foco, para os atalhos do editor que também valem fora dele (src/atalhosApp.js).
const focusZone = () => {
  const el = document.activeElement
  if (el?.closest?.('.ProseMirror')) return 'editor'
  if (el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return 'campo'
  return 'fora'
}

export default function App() {
  const [data, setData] = useState(null)
  const [folderId, setFolderId] = useState(ALL)
  const [noteId, setNoteId] = useState(null)
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState(null)
  // Como no Mac, as pastas começam escondidas e o app lembra se você deixou a barra aberta.
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem('barraLateralAberta') === 'sim')
  const [sortBy, setSortBy] = useState(() => {
    const saved = localStorage.getItem('ordenacaoNotas')
    return isValidSort(saved) ? saved : DEFAULT_SORT
  })
  const [contextMenu, setContextMenu] = useState(null)
  const [dragNoteId, setDragNoteId] = useState(null)
  const [dropFolderId, setDropFolderId] = useState(null)
  const [editorScale, setEditorScale] = useState(() => clampZoom(parseFloat(localStorage.getItem('zoomEditor')) || 1))
  const [zoomNotice, setZoomNotice] = useState(null)
  const [chord, setChord] = useState(null)
  const [findOpen, setFindOpen] = useState(false)
  const [findShowReplace, setFindShowReplace] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCaseSensitive, setFindCaseSensitive] = useState(false)
  const [replaceText, setReplaceText] = useState('')
  const [palette, setPalette] = useState(null)
  const [update, dispatchUpdate] = useReducer(updateReducer, initialUpdate)
  const [currentVersion, setCurrentVersion] = useState('')
  // Janela de novidades: { title, entries } quando aberta.
  const [news, setNews] = useState(null)
  // Muda a cada importação, para o editor recarregar a nota aberta se ela veio atualizada no arquivo.
  const [imports, setImports] = useState(0)
  // Arquivos .txt/.md abertos pelo Windows (pasta virtual "Arquivos abertos"). Não são notas.
  const [openFiles, filesCtl] = useOpenFiles()
  const [fileId, setFileId] = useState(null)
  const [openFailures, setOpenFailures] = useState([])
  // Configurações (aparência + atalhos), gravadas no localStorage. settingsTab: aba aberta, ou null (fechada).
  const settingsApi = useSettings({ defaultKeyOf })
  const [settingsTab, setSettingsTab] = useState(null)
  // Teclas em vigor. O editor lê pelo ref a cada tecla, então trocar um atalho não recria o editor.
  const bindings = useMemo(() => resolveBindings(settingsApi.settings.shortcuts), [settingsApi.settings.shortcuts])
  const bindingsRef = useRef(bindings)
  bindingsRef.current = bindings
  const getBindings = useCallback(() => bindingsRef.current, [])
  const searchRef = useRef(null)
  const sidebarRef = useRef(null)
  const editorRef = useRef(null)
  const listRef = useRef(null)
  const findInputRef = useRef(null)
  const replaceInputRef = useRef(null)
  const navHistoryRef = useRef({ stack: [], index: -1 })
  const navSteppingRef = useRef(false)
  const zoomTimerRef = useRef(null)
  // Enquanto a nota apagada está recolhendo, ignora novos cliques na lixeira.
  const deletingRef = useRef(false)
  const dataRef = useRef(null)
  dataRef.current = data

  // carregar e salvar
  useEffect(() => {
    window.notesApi.load().then((d) => {
      // Ao abrir: some com o que está no lixo há mais de 30 dias e com os anexos que ninguém usa mais.
      const loaded = purgeTrash(d || initialData())
      setData(loaded)
      setNoteId(filterNotes(loaded.notes)[0]?.id ?? null)
      window.notesApi.cleanupAttachments(attachmentUrls(loaded.notes))
    })
    window.notesApi.version().then((version) => {
      setCurrentVersion(version)
      // Compara com a última versão aberta (guardada no localStorage, que o Electron salva na pasta do app
      // em %APPDATA%) para mostrar as novidades só uma vez, logo depois de atualizar.
      const entries = newsSince(CHANGELOG, localStorage.getItem('ultimaVersaoAberta'), version)
      localStorage.setItem('ultimaVersaoAberta', version)
      if (entries.length) setNews({ title: `Novidades do Notas ${version}`, entries })
    })
    const unsubscribe = window.notesApi.onUpdate(dispatchUpdate)
    // A verificação pode ter terminado antes da interface abrir.
    window.notesApi.getUpdate().then((event) => event && dispatchUpdate(event))
    return unsubscribe
  }, [])

  // Ao fechar a janela, grava na hora o que foi digitado nos últimos 300 ms e só então confirma.
  useEffect(
    () =>
      window.notesApi.onBeforeClose(() => {
        const current = dataRef.current
        const saved = current ? window.notesApi.save(current) : Promise.resolve()
        // Notas e arquivos abertos gravam em paralelo; o principal fecha de qualquer jeito depois de 2 s.
        Promise.all([saved.catch((err) => console.error('Falha ao gravar antes de fechar:', err)), filesCtl.flushAll()]).finally(() =>
          window.notesApi.confirmClose(),
        )
      }),
    [],
  )

  // Arquivos que o Windows mandou abrir: a fila guardada antes da interface carregar e os que chegarem depois.
  // O app vai direto para o último arquivo, sem abrir a barra lateral à força.
  const receiveFiles = useCallback(
    (results) => {
      const { selectId, failures } = filesCtl.open(results)
      if (selectId) {
        setFolderId(OPEN_FILES)
        setFileId(selectId)
        setQuery('')
      }
      if (failures.length) setOpenFailures((prev) => [...prev, ...failures])
    },
    [filesCtl],
  )

  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}
    ;(async () => {
      // Primeiro escuta, depois pega a fila: assim nenhum arquivo se perde entre as duas chamadas.
      unsubscribe = window.notesApi.onOpenFiles?.(receiveFiles) || (() => {})
      const queued = await window.notesApi.takeOpenFiles?.()
      if (!cancelled && queued?.length) receiveFiles(queued)
    })()
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [receiveFiles])

  useEffect(() => {
    localStorage.setItem('barraLateralAberta', sidebarOpen ? 'sim' : 'nao')
  }, [sidebarOpen])

  useEffect(() => {
    localStorage.setItem('ordenacaoNotas', sortBy)
  }, [sortBy])

  useEffect(() => {
    localStorage.setItem('zoomEditor', String(editorScale))
  }, [editorScale])

  useEffect(() => () => clearTimeout(zoomTimerRef.current), [])

  useEffect(() => {
    if (!noteId) return
    if (navSteppingRef.current) {
      navSteppingRef.current = false
      return
    }
    navHistoryRef.current = pushNavHistory(navHistoryRef.current, noteId)
  }, [noteId])

  useEffect(() => {
    if (!data) return
    const t = setTimeout(() => window.notesApi.save(data), 300)
    return () => clearTimeout(t)
  }, [data])

  const startUpdate = () => {
    dispatchUpdate({ type: 'start' })
    window.notesApi.downloadUpdate().catch((err) => dispatchUpdate({ type: 'error', message: err.message }))
  }

  // Assim que o download termina: salva na hora (para não perder o que foi digitado nos últimos 300 ms),
  // e o app fecha, instala e abre de novo sozinho.
  useEffect(() => {
    if (update.phase !== 'installing') return
    Promise.all([window.notesApi.save(dataRef.current), filesCtl.flushAll()])
      .then(() => window.notesApi.installUpdate())
      .catch((err) => dispatchUpdate({ type: 'error', message: err.message }))
  }, [update.phase, filesCtl])

  // Na pasta "Arquivos abertos", o editor mostra o arquivo e não há nota aberta.
  const inFiles = folderId === OPEN_FILES
  const visibleFiles = useMemo(() => (inFiles ? filterFiles(openFiles, query) : []), [inFiles, openFiles, query])
  const openFile = inFiles ? (openFiles.find((f) => f.id === fileId) ?? visibleFiles[0] ?? null) : null
  const note = inFiles ? null : data?.notes.find((n) => n.id === noteId)
  const visibleNotes = useMemo(
    () => (data && !inFiles ? filterNotes(data.notes, { folderId, query, sortBy }) : []),
    [data, inFiles, folderId, query, sortBy],
  )
  const grouped = useMemo(() => groupNotes(visibleNotes, Date.now(), sortBy), [visibleNotes, sortBy])

  // Como no Mac: uma nota vazia some quando você sai dela.
  const selectNote = useCallback(
    (id) => {
      setData((d) => {
        const cur = d.notes.find((n) => n.id === noteId)
        if (cur && cur.id !== id && isBlank(cur)) return { ...d, notes: d.notes.filter((n) => n.id !== cur.id) }
        return d
      })
      setNoteId(id)
    },
    [noteId],
  )

  const navigateToNote = useCallback(
    (target) => {
      if (!target) return
      setData((d) => {
        const cur = d.notes.find((n) => n.id === noteId)
        if (cur && cur.id !== target.id && isBlank(cur)) return { ...d, notes: d.notes.filter((n) => n.id !== cur.id) }
        return d
      })
      if (target.deletedAt) setFolderId(TRASH)
      else if (folderId === TRASH || (folderId !== ALL && folderId !== target.folderId)) setFolderId(ALL)
      if (query && !filterNotes([target], { query }).length) setQuery('')
      setNoteId(target.id)
    },
    [noteId, folderId, query],
  )

  const stepHistory = useCallback(
    (delta) => {
      if (!data) return
      const valid = new Set(data.notes.filter((n) => !n.deletedAt).map((n) => n.id))
      const res = stepNavHistory(navHistoryRef.current, delta, valid)
      if (!res) return
      const target = data.notes.find((n) => n.id === res.noteId)
      if (!target) return
      navHistoryRef.current = res.history
      navSteppingRef.current = true
      navigateToNote(target)
    },
    [data, navigateToNote],
  )

  const stepNoteInList = useCallback(
    (delta) => {
      if (inFiles) {
        const idx = visibleFiles.findIndex((f) => f.id === openFile?.id)
        const target = visibleFiles[Math.max(0, Math.min(visibleFiles.length - 1, idx + delta))]
        if (target) setFileId(target.id)
        return
      }
      if (!visibleNotes.length) return
      const idx = visibleNotes.findIndex((n) => n.id === noteId)
      const nextIdx = idx === -1 ? (delta > 0 ? 0 : visibleNotes.length - 1) : Math.max(0, Math.min(visibleNotes.length - 1, idx + delta))
      const target = visibleNotes[nextIdx]
      if (target && target.id !== noteId) {
        selectNote(target.id)
        requestAnimationFrame(() => {
          listRef.current?.querySelector(`[data-flip="${CSS.escape(target.id)}"]`)?.scrollIntoView?.({ block: 'nearest' })
        })
      }
    },
    [inFiles, visibleFiles, openFile, visibleNotes, noteId, selectNote],
  )

  const applyZoom = useCallback((next) => {
    setEditorScale((prev) => {
      const clamped = clampZoom(typeof next === 'function' ? next(prev) : next)
      setZoomNotice(`Zoom ${Math.round(clamped * 100)}%`)
      clearTimeout(zoomTimerRef.current)
      zoomTimerRef.current = setTimeout(() => setZoomNotice(null), 1100)
      return clamped
    })
  }, [])

  const openFind = useCallback(
    (withReplace = false) => {
      if (!note && !openFile) return
      const ed = editorRef.current
      if (ed && !ed.state.selection.empty) {
        const selText = ed.state.doc.textBetween(ed.state.selection.from, ed.state.selection.to, '\n')
        if (selText && !selText.includes('\n') && selText.length <= 120) setFindQuery(selText)
      }
      const wantReplace = withReplace && (openFile ? openFile.status !== 'somente-leitura' : !note.deletedAt)
      setFindOpen(true)
      setFindShowReplace(wantReplace)
      requestAnimationFrame(() => {
        const input = wantReplace && findQuery ? replaceInputRef.current : findInputRef.current
        input?.focus()
        input?.select()
      })
    },
    [note, openFile, findQuery],
  )

  const closeFind = useCallback(() => {
    setFindOpen(false)
    editorRef.current?.commands.focusActiveNoteMatch()
    editorRef.current?.commands.clearNoteSearch()
    editorRef.current?.commands.focus()
  }, [])

  const newNote = useCallback(() => {
    const now = Date.now()
    const target = isVirtualFolder(folderId) ? DEFAULT_FOLDER : folderId
    const n = { id: uid(), folderId: target, pinned: false, createdAt: now, updatedAt: now, html: '', text: '' }
    if (folderId === TRASH || folderId === OPEN_FILES) setFolderId(ALL)
    setQuery('')
    setData((d) => ({ ...d, notes: [...d.notes.filter((x) => !isBlank(x) || x.id !== noteId), n] }))
    setNoteId(n.id)
  }, [folderId, noteId])

  // "Salvar nas notas": copia o texto do arquivo (como está no editor) para uma nota nova em "Notas" e a abre.
  // O arquivo continua aberto em "Arquivos abertos".
  const saveFileToNotes = useCallback(
    (id) => {
      const file = filesCtl.get(id)
      if (!file || !file.text.trim()) return
      const now = Date.now()
      const n = { id: uid(), folderId: DEFAULT_FOLDER, pinned: false, createdAt: now, updatedAt: now, html: textToHtml(file.text), text: file.text }
      setData((d) => ({ ...d, notes: [...d.notes.filter((x) => !isBlank(x) || x.id !== noteId), n] }))
      setQuery('')
      setFolderId(ALL)
      setNoteId(n.id)
    },
    [filesCtl, noteId],
  )

  // Fechar arquivo: grava o que falta e avisa o principal. Se não deu para gravar (conflito, erro,
  // somente leitura), pergunta antes. Sem arquivos, a pasta virtual some e volta para "Todas as Notas".
  const closeFile = useCallback(
    async (id) => {
      await filesCtl.flush(id)
      const file = filesCtl.get(id)
      if (!file) return
      if (
        hasPendingEdit(file) &&
        !confirm(`As alterações em "${file.name}" não foram gravadas no arquivo. Fechar mesmo assim?

Para não perder o texto, use "Salvar nas notas" antes.`)
      )
        return
      const list = filesCtl.files()
      const idx = list.findIndex((f) => f.id === id)
      const neighbor = list[idx + 1] || list[idx - 1] || null
      filesCtl.remove(id)
      setFileId((cur) => (cur === id || cur == null ? (neighbor?.id ?? null) : cur))
      if (!neighbor) setFolderId((cur) => (cur === OPEN_FILES ? ALL : cur))
    },
    [filesCtl],
  )

  const updateNote = useCallback((id, patch) => {
    setData((d) => ({ ...d, notes: d.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }))
  }, [])

  // Depois de apagar algo de vez, tira do disco os anexos que ficaram sem nota.
  const removeForever = useCallback((change) => {
    setData((d) => {
      const next = change(d)
      window.notesApi.cleanupAttachments(attachmentUrls(next.notes))
      return next
    })
  }, [])

  // Fora do lixo, apagar manda a nota para "Apagadas Recentemente". Dentro dele, apaga de vez.
  // Primeiro a nota recolhe na lista; só depois sai dos dados.
  const deleteNoteById = useCallback(
    (id) => {
      const target = dataRef.current?.notes.find((n) => n.id === id)
      if (!target || deletingRef.current) return
      if (target.deletedAt && !confirm(`Apagar "${titleOf(target)}" permanentemente? Essa ação não pode ser desfeita.`)) return
      const { deletedAt } = target
      const idx = visibleNotes.findIndex((n) => n.id === id)
      const nextId = (visibleNotes[idx + 1] || visibleNotes[idx - 1])?.id ?? null
      // Se for a única nota do grupo ("Hoje", "Ontem"...), recolhe o grupo inteiro, com o título junto.
      const row = listRef.current?.querySelector(`[data-flip="${CSS.escape(id)}"]`)
      const group = row?.parentElement
      deletingRef.current = true
      collapse(group?.querySelectorAll('.note-item').length === 1 ? group : row).then(() => {
        deletingRef.current = false
        if (deletedAt) removeForever((d) => deleteForever(d, id))
        else setData((d) => moveToTrash(d, id))
        // Se a pessoa clicou em outra nota durante a animação, fica nela.
        setNoteId((cur) => (cur === id ? nextId : cur))
      })
    },
    [visibleNotes, removeForever],
  )

  const deleteNote = useCallback(() => {
    if (note) deleteNoteById(note.id)
  }, [note, deleteNoteById])

  const restore = useCallback((id) => {
    setData((d) => restoreNote(d, id))
    setFolderId(ALL)
    setNoteId(id)
  }, [])

  // Move a nota para outra pasta. Se estivermos dentro de uma pasta específica,
  // a nota recolhe antes de sair da lista (igual ao apagar), mantendo a animação coerente.
  const moveNoteTo = useCallback(
    (id, targetFolderId) => {
      const current = dataRef.current
      if (!current) return
      const target = current.notes.find((n) => n.id === id)
      if (!target || target.deletedAt || target.folderId === targetFolderId) return
      if (!current.folders.some((f) => f.id === targetFolderId)) return

      const leavesList = folderId !== ALL && folderId !== targetFolderId
      if (!leavesList) {
        setData((d) => moveNote(d, id, targetFolderId))
        return
      }
      if (deletingRef.current) return
      const idx = visibleNotes.findIndex((n) => n.id === id)
      const nextId = (visibleNotes[idx + 1] || visibleNotes[idx - 1])?.id ?? null
      const row = listRef.current?.querySelector(`[data-flip="${CSS.escape(id)}"]`)
      const group = row?.parentElement
      deletingRef.current = true
      collapse(group?.querySelectorAll('.note-item').length === 1 ? group : row).then(() => {
        deletingRef.current = false
        setData((d) => moveNote(d, id, targetFolderId))
        setNoteId((cur) => (cur === id ? nextId : cur))
      })
    },
    [folderId, visibleNotes],
  )

  // Duplica a nota na mesma pasta e já abre a cópia; se outra nota vazia estava aberta, limpa (como no Mac).
  const duplicate = useCallback(
    (id) => {
      const source = dataRef.current?.notes.find((n) => n.id === id)
      if (!source || source.deletedAt) return
      const newId = uid()
      setData((d) => {
        const { data: next, note: copy } = duplicateNote(d, id, Date.now(), newId)
        if (!copy) return d
        const cur = next.notes.find((n) => n.id === noteId)
        if (cur && cur.id !== id && isBlank(cur)) {
          return { ...next, notes: next.notes.filter((n) => n.id !== cur.id) }
        }
        return next
      })
      setNoteId(newId)
    },
    [noteId],
  )

  const clearTrash = () => {
    const total = countNotes(data.notes, TRASH)
    if (!confirm(`Apagar ${total === 1 ? 'a nota' : `as ${total} notas`} de Apagadas Recentemente permanentemente? Essa ação não pode ser desfeita.`)) return
    removeForever(emptyTrash)
    setFolderId(ALL)
    setNoteId(filterNotes(data.notes)[0]?.id ?? null)
  }

  const exportAll = useCallback(async () => {
    try {
      await window.notesApi.exportNotes(dataRef.current, attachmentUrls(dataRef.current.notes))
    } catch (err) {
      alert(`Não foi possível exportar as notas.\n\n${ipcError(err)}`)
    }
  }, [])

  // Junta as notas do arquivo com as atuais (veja mergeData); o salvamento automático grava o resultado.
  const importAll = useCallback(async () => {
    let imported
    try {
      imported = await window.notesApi.importNotes()
    } catch (err) {
      alert(`Não foi possível importar as notas.\n\n${ipcError(err)}`)
      return
    }
    if (!imported) return
    const result = mergeData(dataRef.current, imported)
    const next = purgeTrash(result.data)
    setData(next)
    setImports((n) => n + 1)
    setNoteId((id) => id ?? filterNotes(next.notes)[0]?.id ?? null)
    alert(importMessage(result))
  }, [])

  // Exportar UMA nota (a aberta). O conteúdo vem do editor na hora: o HTML para o PDF e o JSON
  // (a árvore de blocos do TipTap) para o Markdown e o texto. O nome do arquivo sai do título.
  const noteForExport = useCallback(() => {
    const editor = editorRef.current
    if (!note || !editor) return null
    return { title: titleOf(note), html: editor.getHTML(), doc: editor.getJSON() }
  }, [note])

  const exportCurrentNote = useCallback(
    async (format) => {
      const payload = noteForExport()
      if (!payload) return
      try {
        await window.notesApi.exportNote(format, payload)
      } catch (err) {
        alert(`Não foi possível exportar a nota.

${ipcError(err)}`)
      }
    },
    [noteForExport],
  )

  const printCurrentNote = useCallback(async () => {
    const payload = noteForExport()
    if (!payload) return
    try {
      await window.notesApi.printNote(payload)
    } catch (err) {
      alert(`Não foi possível imprimir a nota.

${ipcError(err)}`)
    }
  }, [noteForExport])

  const newFolder = useCallback(() => {
    const f = { id: uid(), name: 'Nova Pasta' }
    setData((d) => ({ ...d, folders: [...d.folders, f] }))
    setFolderId(f.id)
    setRenaming(f.id)
    setSidebarOpen(true)
  }, [])

  const deleteFolder = (f) => {
    if (!confirm(`Apagar a pasta "${f.name}"? As notas dela vão para "Notas".`)) return
    setData((d) => removeFolder(d, f.id))
    if (folderId === f.id) setFolderId(ALL)
  }

  // Anima a lista quando notas mudam de lugar (fixar, editar, apagar). Trocar de pasta ou buscar não anima.
  useListMotion(listRef, `${folderId}|${query}`)

  const focusSidebar = useCallback(() => {
    setSidebarOpen(true)
    requestAnimationFrame(() => sidebarRef.current?.focus())
  }, [])

  const paletteItems = useMemo(() => {
    if (!palette || !data) return []
    if (palette.mode === 'quickOpen') {
      return quickOpenNotes(data.notes, data.folders, palette.query).map(({ note: n, folderName }) => ({
        id: n.id,
        label: titleOf(n),
        sub: folderName || previewOf(n),
        badge: shortDate(n.updatedAt),
        run: () => {
          navigateToNote(n)
          requestAnimationFrame(() => editorRef.current?.commands.focus())
        },
      }))
    }
    if (palette.mode === 'moveNote') {
      if (!note || note.deletedAt) return []
      const q = normalize(palette.query.trim())
      return data.folders
        .filter((f) => !q || normalize(f.name).includes(q))
        .map((f) => ({
          id: f.id,
          label: f.name,
          badge: f.id === note.folderId ? 'Atual' : String(countNotes(data.notes, f.id)),
          run: () => moveNoteTo(note.id, f.id),
        }))
    }

    const canEditNote = Boolean(note && !note.deletedAt)
    // Atalho em vigor de cada comando (o que o usuário escolheu nas Configurações; vazio se ele tirou).
    const sc = (id) => formatKey(bindings[id])
    const inEditor = (run) => () => {
      const ed = editorRef.current
      if (!ed) return
      ed.commands.focus()
      run(ed)
    }
    const commands = [
      { id: 'new-note', label: 'Nova nota', shortcut: sc('new-note'), run: newNote },
      { id: 'new-folder', label: 'Nova pasta', shortcut: sc('new-folder'), run: newFolder },
      { id: 'quick-open', label: 'Ir para nota', shortcut: sc('quick-open'), run: () => setPalette({ mode: 'quickOpen', query: '' }) },
      { id: 'toggle-sidebar', label: 'Mostrar / ocultar barra de pastas', shortcut: sc('toggle-sidebar'), run: () => setSidebarOpen((v) => !v) },
      { id: 'global-search', label: 'Buscar em todas as notas', shortcut: sc('global-search'), run: () => searchRef.current?.focus() },
      { id: 'focus-folders', label: 'Focar pastas', shortcut: sc('focus-folders'), run: focusSidebar },
      { id: 'focus-list', label: 'Focar lista de notas', shortcut: sc('focus-list'), run: () => listRef.current?.focus() },
      { id: 'focus-editor', label: 'Focar editor', shortcut: sc('focus-editor'), run: () => editorRef.current?.commands.focus() },
      { id: 'hist-back', label: 'Nota anterior do histórico', shortcut: sc('hist-back'), run: () => stepHistory(-1) },
      { id: 'hist-fwd', label: 'Próxima nota do histórico', shortcut: sc('hist-fwd'), run: () => stepHistory(1) },
      { id: 'zoom-in', label: 'Aumentar zoom do editor', shortcut: sc('zoom-in'), run: () => applyZoom((z) => z + 0.1) },
      { id: 'zoom-out', label: 'Diminuir zoom do editor', shortcut: sc('zoom-out'), run: () => applyZoom((z) => z - 0.1) },
      { id: 'zoom-reset', label: 'Resetar zoom do editor', shortcut: sc('zoom-reset'), run: () => applyZoom(1) },
      { id: 'open-settings', label: 'Abrir Configurações', shortcut: sc('open-settings'), run: () => setSettingsTab('atalhos') },
      { id: 'open-settings-shortcuts', label: 'Abrir Configurações › Atalhos', run: () => setSettingsTab('atalhos') },
      { id: 'open-settings-appearance', label: 'Abrir Configurações › Aparência', run: () => setSettingsTab('aparencia') },
      ...(note ? [{ id: 'find-note', label: 'Localizar na nota', shortcut: sc('find-note'), run: () => openFind(false) }] : []),
      ...(openFile
        ? [
            { id: 'find-file', label: 'Localizar no arquivo', shortcut: sc('find-note'), run: () => openFind(false) },
            ...(openFile.status !== 'somente-leitura'
              ? [{ id: 'replace-file', label: 'Localizar e substituir no arquivo', shortcut: sc('replace-note'), run: () => openFind(true) }]
              : []),
            { id: 'file-to-notes', label: 'Salvar arquivo nas notas', run: () => saveFileToNotes(openFile.id) },
            { id: 'close-file', label: 'Fechar arquivo', run: () => closeFile(openFile.id) },
          ]
        : []),
      ...(canEditNote
        ? [
            { id: 'replace-note', label: 'Localizar e substituir na nota', shortcut: sc('replace-note'), run: () => openFind(true) },
            {
              id: 'pin-note',
              label: note.pinned ? 'Desafixar nota' : 'Fixar nota',
              run: () => updateNote(note.id, { pinned: !note.pinned }),
            },
            { id: 'move-note', label: 'Mover nota para pasta…', run: () => setPalette({ mode: 'moveNote', query: '' }) },
            { id: 'duplicate-note', label: 'Duplicar nota', run: () => duplicate(note.id) },
            { id: 'del-note', label: 'Mover nota para lixeira', shortcut: 'Delete', run: deleteNote },
            { id: 'fmt-h1', label: 'Formatar como Título', shortcut: sc('fmt-h1'), run: () => editorRef.current?.chain().focus().setHeading({ level: 1 }).run() },
            { id: 'fmt-h2', label: 'Formatar como Cabeçalho', shortcut: sc('fmt-h2'), run: () => editorRef.current?.chain().focus().setHeading({ level: 2 }).run() },
            { id: 'fmt-h3', label: 'Formatar como Subcabeçalho', shortcut: sc('fmt-h3'), run: () => editorRef.current?.chain().focus().setHeading({ level: 3 }).run() },
            { id: 'fmt-p', label: 'Formatar como Corpo', shortcut: sc('fmt-p'), run: () => editorRef.current?.chain().focus().setParagraph().run() },
            { id: 'fmt-task', label: 'Alternar lista de verificação', shortcut: sc('fmt-task'), run: () => editorRef.current?.chain().focus().toggleTaskList().run() },
            { id: 'fmt-bullet', label: 'Alternar lista com marcadores', shortcut: sc('fmt-bullet'), run: () => editorRef.current?.chain().focus().toggleBulletList().run() },
            { id: 'fmt-ordered', label: 'Alternar lista numerada', shortcut: sc('fmt-ordered'), run: () => editorRef.current?.chain().focus().toggleOrderedList().run() },
            { id: 'fmt-quote', label: 'Alternar citação', shortcut: sc('fmt-quote'), run: () => editorRef.current?.chain().focus().toggleBlockquote().run() },
            { id: 'fmt-code', label: 'Alternar bloco monoespaçado', shortcut: sc('fmt-code'), run: () => editorRef.current?.chain().focus().toggleCodeBlock().run() },
            { id: 'ins-table', label: 'Inserir tabela 3×3', run: () => editorRef.current?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: false }).run() },
            { id: 'move-up', label: 'Mover linha para cima', shortcut: sc('move-up'), run: () => editorRef.current?.chain().focus().moveLinesUp().run() },
            { id: 'move-down', label: 'Mover linha para baixo', shortcut: sc('move-down'), run: () => editorRef.current?.chain().focus().moveLinesDown().run() },
            { id: 'dup-up', label: 'Duplicar linha acima', shortcut: sc('dup-up'), run: () => editorRef.current?.chain().focus().duplicateLinesUp().run() },
            { id: 'dup-down', label: 'Duplicar linha abaixo', shortcut: sc('dup-down'), run: () => editorRef.current?.chain().focus().duplicateLinesDown().run() },
            { id: 'del-line', label: 'Apagar linha inteira', shortcut: sc('del-line'), run: () => editorRef.current?.chain().focus().deleteLines().run() },
            { id: 'sel-all-occ', label: 'Selecionar todas as ocorrências iguais', shortcut: 'Ctrl+Alt+L', run: () => editorRef.current?.chain().focus().selectAllOccurrences().run() },
          ]
        : []),
      ...(note?.deletedAt ? [{ id: 'restore-note', label: 'Recuperar nota da lixeira', run: () => restore(note.id) }] : []),
      ...(!isVirtualFolder(folderId)
        ? [{ id: 'rename-folder', label: 'Renomear pasta atual', shortcut: 'F2', run: () => setRenaming(folderId) }]
        : []),
      ...(note
        ? [
            { id: 'export-pdf', label: 'Exportar nota como PDF', run: () => exportCurrentNote('pdf') },
            { id: 'export-md', label: 'Exportar nota como Markdown', run: () => exportCurrentNote('md') },
            { id: 'export-txt', label: 'Exportar nota como texto', run: () => exportCurrentNote('txt') },
            { id: 'print-note', label: 'Imprimir nota', shortcut: sc('print-note'), run: printCurrentNote },
          ]
        : []),
      { id: 'export', label: 'Exportar notas (.notas)', run: exportAll },
      { id: 'import', label: 'Importar notas (.notas)', run: importAll },
      { id: 'news', label: 'Ver novidades da versão', run: () => setNews({ title: 'Novidades', entries: allNews(currentVersion) }) },
    ]
    // As ações do editor que ainda não estão na lista (negrito, itálico, recuo, selecionar linha...) entram
    // também, com o nome e o atalho do registro (src/atalhos.js). Os títulos 4 a 6 ficam só nos atalhos.
    if (canEditNote) {
      const listed = new Set(commands.map((c) => c.id))
      for (const a of ACTIONS) {
        if (a.scope !== 'editor' || listed.has(a.id) || /^fmt-h[4-6]$/.test(a.id)) continue
        commands.push({ id: a.id, label: a.label, shortcut: sc(a.id), run: inEditor((ed) => a.run(ed)) })
      }
    }

    const q = normalize(palette.query.trim())
    return q ? commands.filter((c) => normalize(c.label).includes(q) || normalize(c.shortcut || '').includes(q)) : commands
  }, [palette, data, note, openFile, folderId, currentVersion, bindings, saveFileToNotes, closeFile, newNote, newFolder, focusSidebar, stepHistory, applyZoom, openFind, updateNote, moveNoteTo, duplicate, deleteNote, restore, exportAll, importAll, navigateToNote, exportCurrentNote, printCurrentNote])

  const contextMenuItems = useMemo(() => {
    if (!contextMenu || !data) return null
    if (contextMenu.type === 'sort') {
      return SORT_OPTIONS.map((o) => ({
        id: o.id,
        label: o.label,
        active: sortBy === o.id,
        onSelect: () => setSortBy(o.id),
      }))
    }
    if (contextMenu.type === 'file') {
      const file = openFiles.find((f) => f.id === contextMenu.fileId)
      if (!file) return null
      return [
        { id: 'to-notes', label: 'Salvar nas notas', disabled: !file.text.trim(), onSelect: () => saveFileToNotes(file.id) },
        { type: 'separator' },
        { id: 'close-file', label: 'Fechar arquivo', onSelect: () => closeFile(file.id) },
      ]
    }
    const target = data.notes.find((n) => n.id === contextMenu.noteId)
    if (!target) return null
    if (target.deletedAt) {
      return [
        { id: 'restore', label: 'Recuperar', onSelect: () => restore(target.id) },
        { type: 'separator' },
        { id: 'delete-forever', label: 'Apagar permanentemente', danger: true, onSelect: () => deleteNoteById(target.id) },
      ]
    }
    return [
      {
        id: 'pin',
        label: target.pinned ? 'Desafixar' : 'Fixar',
        onSelect: () => updateNote(target.id, { pinned: !target.pinned }),
      },
      {
        id: 'move',
        label: 'Mover para…',
        submenu: data.folders.map((f) => ({
          id: f.id,
          label: f.name,
          active: f.id === target.folderId,
          disabled: f.id === target.folderId,
          onSelect: () => moveNoteTo(target.id, f.id),
        })),
      },
      { id: 'duplicate', label: 'Duplicar', onSelect: () => duplicate(target.id) },
      { type: 'separator' },
      { id: 'delete', label: 'Apagar', danger: true, onSelect: () => deleteNoteById(target.id) },
    ]
  }, [contextMenu, data, openFiles, sortBy, restore, deleteNoteById, updateNote, moveNoteTo, duplicate, saveFileToNotes, closeFile])

  // Atalhos globais do App. As teclas vêm de src/atalhos.js (com o que o usuário mudou nas Configurações);
  // aqui só o que cada ação faz. As ações do editor (formatação, linhas) são tratadas dentro do editor.
  const runAppAction = useCallback(
    (id) => {
      switch (id) {
        case 'new-note':
          return newNote()
        case 'new-folder':
          return newFolder()
        case 'print-note':
          return printCurrentNote()
        case 'quick-open':
          return setPalette((p) => (p?.mode === 'quickOpen' ? null : { mode: 'quickOpen', query: '' }))
        case 'command-palette':
          return setPalette((p) => (p?.mode === 'commands' ? null : { mode: 'commands', query: '' }))
        case 'focus-folders':
          return focusSidebar()
        case 'focus-list':
          return listRef.current?.focus()
        case 'focus-editor':
          return editorRef.current?.commands.focus()
        case 'prev-note':
          return stepNoteInList(-1)
        case 'next-note':
          return stepNoteInList(1)
        case 'hist-back':
          return stepHistory(-1)
        case 'hist-fwd':
          return stepHistory(1)
        case 'global-search':
          searchRef.current?.focus()
          return searchRef.current?.select()
        case 'find-note':
          return openFind(false)
        case 'replace-note':
          return openFind(true)
        case 'zoom-in':
          return applyZoom((z) => z + 0.1)
        case 'zoom-out':
          return applyZoom((z) => z - 0.1)
        case 'zoom-reset':
          return applyZoom(1)
        case 'toggle-sidebar':
          return setSidebarOpen((v) => !v)
        case 'open-settings':
          return setSettingsTab('atalhos')
      }
    },
    [newNote, newFolder, printCurrentNote, focusSidebar, stepNoteInList, stepHistory, openFind, applyZoom],
  )

  useEffect(() => {
    const onKey = (e) => {
      // Uma janela por cima (atualização, novidades, Configurações...), renomeando pasta ou menu aberto: nada roda.
      const blocked = Boolean(showUpdateModal(update) || news || openFailures.length || renaming || contextMenu || settingsTab)
      // Primeiro o atalho registrado. Não descarta eventos com defaultPrevented: dentro do editor, o
      // ProseMirror já chamou preventDefault nas teclas das ações do App (src/editor/shortcuts.js).
      const id = globalActionFor(bindingsRef.current, e, { blocked, paletteOpen: Boolean(palette) })
      if (id) {
        e.preventDefault()
        runAppAction(id)
        return
      }
      if (blocked) return
      // AltGr (ABNT2): Ctrl+Alt chega com AltGraph. Se não era um atalho registrado, é alguém digitando.
      if (e.getModifierState?.('AltGraph')) return
      if (palette) return

      // Lista de verificação com o foco na lista ou nas pastas: foca o editor e alterna, como antes.
      const editorId = editorActionFromOutside(bindingsRef.current, e, { focus: focusZone(), canEdit: Boolean(note && !note.deletedAt) })
      if (editorId && editorRef.current) {
        e.preventDefault()
        editorRef.current.commands.focus()
        actionById(editorId)?.run(editorRef.current)
        return
      }

      // Teclas fixas (não aparecem nas Configurações para trocar).
      const mod = e.ctrlKey || e.metaKey
      if (!mod && !e.altKey && e.key === 'F3' && findOpen && editorRef.current) {
        e.preventDefault()
        if (e.shiftKey) editorRef.current.commands.prevNoteMatch()
        else editorRef.current.commands.nextNoteMatch()
        return
      }
      if (!mod && !e.altKey && !e.shiftKey && e.key === 'F2') {
        const active = document.activeElement
        if (sidebarOpen && !isVirtualFolder(folderId) && !active?.closest?.('.ProseMirror, input, textarea')) {
          e.preventDefault()
          setRenaming(folderId)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [update, news, openFailures, renaming, contextMenu, settingsTab, palette, findOpen, sidebarOpen, folderId, note, runAppAction])

  // Fechar as Configurações devolve o foco ao editor (ou à lista, sem nota aberta).
  const closeSettings = useCallback(() => {
    setSettingsTab(null)
    requestAnimationFrame(() => {
      if (editorRef.current && !editorRef.current.isDestroyed) editorRef.current.commands.focus()
      else listRef.current?.focus()
    })
  }, [])

  if (!data) return null

  const count = (id) => (id === OPEN_FILES ? openFiles.length : countNotes(data.notes, id))
  const trashCount = count(TRASH)
  const inTrashFolder = folderId === TRASH
  // Como a lixeira, "Arquivos abertos" só aparece quando tem algum arquivo.
  const showFilesFolder = openFiles.length > 0 || inFiles
  const visibleFolderIds = [
    ALL,
    ...data.folders.map((f) => f.id),
    ...(trashCount > 0 || inTrashFolder ? [TRASH] : []),
    ...(showFilesFolder ? [OPEN_FILES] : []),
  ]

  const onSidebarKeyDown = (e) => {
    if (renaming) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const idx = visibleFolderIds.indexOf(folderId)
      const nextIdx = Math.max(0, Math.min(visibleFolderIds.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)))
      setFolderId(visibleFolderIds[nextIdx])
    } else if (e.key === 'F2' && !isVirtualFolder(folderId)) {
      e.preventDefault()
      setRenaming(folderId)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      listRef.current?.focus()
    }
  }

  const onListKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      stepNoteInList(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      stepNoteInList(-1)
    } else if (e.key === 'Delete') {
      e.preventDefault()
      // Na pasta de arquivos não há o que apagar: arquivo do disco só se fecha.
      if (!inFiles) deleteNote()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      editorRef.current?.commands.focus()
    }
  }

  const findBar = {
    open: findOpen,
    showReplace: findShowReplace,
    onToggleReplace: setFindShowReplace,
    query: findQuery,
    onQueryChange: setFindQuery,
    caseSensitive: findCaseSensitive,
    onToggleCase: () => setFindCaseSensitive((v) => !v),
    replaceText,
    onReplaceTextChange: setReplaceText,
    findInputRef,
    replaceInputRef,
    onClose: closeFind,
    replaceHint: withShortcut('Mostrar substituição', bindings['replace-note']),
  }

  // Apagar e nova nota ficam em cima da lista; a busca fica no meio da barra do editor.
  const noteActions = (
    <div className="tools no-drag">
      <button className="tool" title={note?.deletedAt ? 'Apagar permanentemente' : 'Mover para Apagadas Recentemente'} onClick={deleteNote} disabled={!note}>
        <Icon name="trash" />
      </button>
      <button className="tool" title={withShortcut('Nova nota', bindings['new-note'])} onClick={newNote}>
        <Icon name="compose" />
      </button>
    </div>
  )
  const barEnd = (
    <div className="bar-end no-drag">
      {/* Fica ao lado da busca enquanto houver versão nova não instalada. */}
      {showUpdateButton(update) && (
        <button className="update-button" title={`Atualizar para a versão ${update.version}`} onClick={startUpdate}>
          Atualizar
        </button>
      )}
      <div className="search" title={withShortcut('Buscar em todas as notas', bindings['global-search'])}>
        <Icon name="search" size={15} />
        <input ref={searchRef} placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQuery('')} />
        {query && (
          <button className="search-clear" title="Limpar busca" onClick={() => setQuery('')}>
            <Icon name="close" size={13} />
          </button>
        )}
      </div>
    </div>
  )

  const draggingNote = dragNoteId ? data.notes.find((n) => n.id === dragNoteId) : null
  const canDropOnFolder = (id) => {
    if (!draggingNote || draggingNote.deletedAt || id === ALL || id === OPEN_FILES) return false
    if (id === TRASH) return true
    return draggingNote.folderId !== id
  }

  const folderRow = (f, removable, icon = 'folder') => {
    const canDrop = canDropOnFolder(f.id)
    return (
      <div
        key={f.id}
        className={`folder ${folderId === f.id ? 'sel' : ''} ${dropFolderId === f.id ? 'drop-target' : ''}`}
        onClick={() => setFolderId(f.id)}
        onDoubleClick={() => !isVirtualFolder(f.id) && setRenaming(f.id)}
        onDragOver={(e) => {
          if (!canDrop) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          if (dropFolderId !== f.id) setDropFolderId(f.id)
        }}
        onDragLeave={(e) => {
          // Só tira o destaque quando o cursor sai de verdade da pasta (e não ao passar sobre ícone/texto interno).
          if (!e.currentTarget.contains(e.relatedTarget) && dropFolderId === f.id) setDropFolderId(null)
        }}
        onDrop={(e) => {
          if (!canDrop) return
          e.preventDefault()
          const id = e.dataTransfer.getData('application/x-notas-note-id') || dragNoteId
          setDropFolderId(null)
          setDragNoteId(null)
          if (!id) return
          if (f.id === TRASH) deleteNoteById(id)
          else moveNoteTo(id, f.id)
        }}
      >
        <Icon name={icon} size={17} />
        {renaming === f.id ? (
          <input
            autoFocus
            defaultValue={f.name}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              const name = e.target.value.trim() || f.name
              setData((d) => ({ ...d, folders: d.folders.map((x) => (x.id === f.id ? { ...x, name } : x)) }))
              setRenaming(null)
            }}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.target.blur()}
          />
        ) : (
          <span className="name">{f.name}</span>
        )}
        {removable && (
          <button className="folder-del" title="Apagar pasta" onClick={(e) => (e.stopPropagation(), deleteFolder(f))}>
            <Icon name="trash" size={14} />
          </button>
        )}
        <span className="count">{count(f.id)}</span>
      </div>
    )
  }

  return (
    <div className={`app ${sidebarOpen ? '' : 'no-sidebar'}`} style={{ '--editor-scale': editorScale }}>
      {/* Fica sempre montada para poder deslizar; fechada, o inert tira os botões do alcance do Tab. */}
      <aside className="sidebar" inert={sidebarOpen ? undefined : ''}>
        <div className="sidebar-inner" ref={sidebarRef} tabIndex={-1} onKeyDown={onSidebarKeyDown}>
          <div className="sidebar-top drag" />
          <div className="section-label">No Computador</div>
          {folderRow({ id: ALL, name: 'Todas as Notas' }, false)}
          {data.folders.map((f) => folderRow(f, f.id !== DEFAULT_FOLDER))}
          {/* Como no Mac, a pasta do lixo só aparece quando tem alguma nota dentro. */}
          {(trashCount > 0 || inTrashFolder) && folderRow({ id: TRASH, name: 'Apagadas Recentemente' }, false, 'trash')}
          {showFilesFolder && folderRow({ id: OPEN_FILES, name: 'Arquivos abertos' }, false, 'fileText')}
          <button className="new-folder" onClick={newFolder}>
            <Icon name="newFolder" size={17} /> Nova Pasta
          </button>
          {/* Para levar as notas para outro computador: exporta um arquivo .notas e importa do outro lado. */}
          <div className="backup-actions">
            <button title="Salvar todas as notas num arquivo .notas" onClick={exportAll}>
              <Icon name="export" size={16} /> Exportar
            </button>
            <button title="Trazer as notas de um arquivo .notas" onClick={importAll}>
              <Icon name="import" size={16} /> Importar
            </button>
            {/* Configurações: atalhos e aparência. Como a barra começa escondida, a dica lembra o Ctrl+,. */}
            <button className="settings-button" title={withShortcut('Atalhos e aparência', bindings['open-settings'])} onClick={() => setSettingsTab('atalhos')}>
              <Icon name="settings" size={16} /> Configurações
            </button>
          </div>
          <button className="about" title="O que mudou em cada versão" onClick={() => setNews({ title: 'Novidades', entries: allNews(currentVersion) })}>
            Notas {currentVersion} · Novidades
          </button>
        </div>
      </aside>

      <section className="list">
        <header className="list-bar drag">
          <div className="tools no-drag">
            <button className="tool" title={withShortcut('Mostrar/ocultar pastas', bindings['toggle-sidebar'])} onClick={() => setSidebarOpen(!sidebarOpen)}>
              <Icon name="sidebar" />
            </button>
            <button
              className={`tool ${contextMenu?.type === 'sort' ? 'on' : ''}`}
              title={`Ordenar por: ${SORT_OPTIONS.find((o) => o.id === sortBy)?.label}`}
              disabled={inTrashFolder || inFiles}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                if (contextMenu?.type === 'sort') return setContextMenu(null)
                const r = e.currentTarget.getBoundingClientRect()
                setContextMenu({ type: 'sort', x: r.left, y: r.bottom + 4 })
              }}
            >
              <Icon name="sort" size={16} />
            </button>
          </div>
          {noteActions}
        </header>
        {/* A key recria a lista ao trocar de pasta: ela entra com um fade e volta para o topo.
            O tabIndex deixa a lista receber o foco: com ele, a nota selecionada fica amarela; sem, cinza. */}
        <div className="notes" key={folderId} ref={listRef} tabIndex={-1} onKeyDown={onListKeyDown}>
          {inTrashFolder && trashCount > 0 && (
            <div className="trash-info">
              <span>As notas ficam aqui por {TRASH_DAYS} dias antes de serem apagadas de vez.</span>
              <button onClick={clearTrash}>Esvaziar</button>
            </div>
          )}
          {inFiles &&
            visibleFiles.map((f) => (
              <div
                key={f.id}
                data-flip={f.id}
                className={`note-item file-item ${f.id === openFile?.id ? 'sel' : ''} ${
                  contextMenu?.type === 'file' && contextMenu.fileId === f.id ? 'context-target' : ''
                }`}
                title={f.path}
                onClick={() => setFileId(f.id)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setContextMenu({ type: 'file', fileId: f.id, x: e.clientX, y: e.clientY })
                }}
              >
                <span className="file-item-icon">
                  <Icon name="fileText" size={15} />
                </span>
                <div className="note-title">{f.name}</div>
                <div className="note-sub">
                  {f.status === 'ok' ? (
                    <span className="note-time">{extOf(f.name) || 'Texto'}</span>
                  ) : (
                    <span className="note-time file-warn">
                      {f.status === 'conflito' ? 'Alterado fora' : f.status === 'somente-leitura' ? 'Somente leitura' : 'Não salvo'}
                    </span>
                  )}
                  <span className="note-preview">{folderOf(f.path)}</span>
                </div>
              </div>
            ))}
          {inFiles && !visibleFiles.length && <div className="empty">{query ? 'Nenhum resultado' : 'Nenhum arquivo aberto'}</div>}
          {grouped.map(([group, notes]) => (
            <div key={group || 'lixo'}>
              {group && (
                <div className="group-label" data-flip={`grupo:${group}`}>
                  {group}
                </div>
              )}
              {notes.map((n) => (
                <div
                  key={n.id}
                  data-flip={n.id}
                  draggable={!n.deletedAt}
                  className={`note-item ${n.id === noteId ? 'sel' : ''} ${dragNoteId === n.id ? 'dragging' : ''} ${
                    contextMenu?.type === 'note' && contextMenu.noteId === n.id ? 'context-target' : ''
                  }`}
                  onClick={() => selectNote(n.id)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setContextMenu({ type: 'note', noteId: n.id, x: e.clientX, y: e.clientY })
                  }}
                  onDragStart={(e) => {
                    if (n.deletedAt) return
                    setContextMenu(null)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('application/x-notas-note-id', n.id)
                    setDragNoteId(n.id)
                  }}
                  onDragEnd={() => {
                    setDragNoteId(null)
                    setDropFolderId(null)
                  }}
                >
                  <div className="note-title">{titleOf(n)}</div>
                  <div className="note-sub">
                    <span className="note-time">
                      {n.deletedAt ? `${daysLeft(n)} ${daysLeft(n) === 1 ? 'dia' : 'dias'}` : shortDate(sortBy === 'createdAt' ? n.createdAt : n.updatedAt)}
                    </span>
                    <span className="note-preview">{previewOf(n)}</span>
                  </div>
                  {folderId === ALL && data.folders.length > 1 && (
                    <div className="note-folder">
                      <Icon name="folder" size={12} /> {data.folders.find((f) => f.id === n.folderId)?.name}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
          {!inFiles && !visibleNotes.length && <div className="empty">{query ? 'Nenhum resultado' : 'Nenhuma nota'}</div>}
        </div>
      </section>

      <main className="editor-pane">
        {inFiles ? (
          openFile ? (
            <FileEditor
              key={`${openFile.id}-${openFile.revision}`}
              file={openFile}
              editorRef={editorRef}
              onChange={filesCtl.edit}
              onSaveToNotes={() => saveFileToNotes(openFile.id)}
              onClose={() => closeFile(openFile.id)}
              onReload={() => filesCtl.reload(openFile.id)}
              onKeepMine={() => filesCtl.keepMine(openFile.id)}
              onRetry={() => filesCtl.retry(openFile.id)}
              onChordChange={setChord}
              getBindings={getBindings}
              findBar={findBar}
              end={barEnd}
              closeIcon={<Icon name="close" />}
            />
          ) : (
            <>
              <header className="editor-bar drag">{barEnd}</header>
              <div className="no-note">Nenhum arquivo aberto</div>
            </>
          )
        ) : note ? (
          <NoteEditor
            key={`${note.id}-${imports}`}
            note={note}
            editorRef={editorRef}
            onChange={(html, text) => updateNote(note.id, { html, text, updatedAt: Date.now() })}
            onTogglePin={() => updateNote(note.id, { pinned: !note.pinned })}
            onRestore={() => restore(note.id)}
            onChordChange={setChord}
            onExport={exportCurrentNote}
            onPrint={printCurrentNote}
            findBar={findBar}
            end={barEnd}
            getBindings={getBindings}
            bindings={bindings}
            onCustomizeShortcuts={() => setSettingsTab('atalhos')}
          />
        ) : (
          <>
            <header className="editor-bar drag">{barEnd}</header>
            <div className="no-note">Nenhuma nota selecionada</div>
          </>
        )}
        {chord === 'ctrl-k' && <div className="editor-toast">Ctrl+K pressionado — aguarde Ctrl+D para pular ocorrência</div>}
        {zoomNotice && <div className="editor-toast">{zoomNotice}</div>}
      </main>

      {contextMenu && contextMenuItems && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenuItems}
          ariaLabel={contextMenu.type === 'sort' ? 'Ordenar notas' : contextMenu.type === 'file' ? 'Ações do arquivo' : 'Ações da nota'}
          onClose={() => setContextMenu(null)}
        />
      )}

      {palette && (
        <PaletteModal
          mode={palette.mode}
          query={palette.query}
          onQueryChange={(q) => setPalette((p) => (p ? { ...p, query: q } : null))}
          items={paletteItems}
          onClose={() => setPalette(null)}
        />
      )}

      {settingsTab && <SettingsModal api={settingsApi} initialTab={settingsTab} onClose={closeSettings} />}

      {showUpdateModal(update) && (
        <UpdateModal
          update={update}
          currentVersion={currentVersion}
          onAccept={startUpdate}
          onDismiss={() => dispatchUpdate({ type: 'dismiss' })}
          onClose={() => dispatchUpdate({ type: 'close' })}
        />
      )}
      {/* Se as duas janelas quiserem abrir juntas, a de atualização vem primeiro. */}
      {news && !showUpdateModal(update) && <NewsModal {...news} onClose={() => setNews(null)} />}
      {openFailures.length > 0 && !showUpdateModal(update) && !news && (
        <OpenFailuresModal failures={openFailures} onClose={() => setOpenFailures([])} />
      )}
    </div>
  )
}
