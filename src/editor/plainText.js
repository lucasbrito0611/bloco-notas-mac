// Editor de texto simples para arquivos .txt e .md abertos do disco.
// Esquema mínimo: documento → parágrafos → texto, uma linha do arquivo = um parágrafo.
// Sem negrito, listas, imagens nem anexos. Assim, busca (Ctrl+F), atalhos de linha do VS Code
// e múltiplos cursores continuam funcionando, porque eles só dependem de parágrafos.
import { Extension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Fragment, Slice } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { VSCodeBlocks } from './blocks.js'
import { MultiCursor, multiCursorPluginKey } from './multiCursor.js'
import { NoteSearch } from './search.js'
import { CustomShortcuts } from './shortcuts.js'

// ---------- conversão texto ↔ documento (funções puras) ----------

/** Separa o texto em linhas. Aceita \r\n e \r por segurança, mas o principal já manda só \n. */
export const splitLines = (text) => String(text ?? '').split(/\r\n?|\n/)

/** Texto ("a\nb") → JSON do TipTap com um parágrafo por linha. Linha vazia vira parágrafo vazio. */
export function textToDoc(text) {
  return {
    type: 'doc',
    content: splitLines(text).map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
  }
}

/** JSON do TipTap (ou um nó do ProseMirror) → texto com "\n" entre as linhas. Inverso de textToDoc. */
export function docToText(doc) {
  if (typeof doc?.forEach === 'function' && doc.type?.name) {
    // Nó do ProseMirror: mais rápido do que passar por JSON em arquivos grandes.
    const lines = []
    doc.forEach((block) => lines.push(block.textContent))
    return lines.join('\n')
  }
  const blocks = doc?.content || []
  if (!blocks.length) return ''
  return blocks.map((block) => (block.content || []).map((child) => child.text || '').join('')).join('\n')
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Texto → HTML de nota, para "Salvar nas notas". O estilo white-space faz o editor das notas
 * manter tabs e espaços seguidos ao abrir a nota (sem ele, o HTML junta espaços em um só).
 */
export function textToHtml(text) {
  return splitLines(text)
    .map((line) => `<p style="white-space: pre-wrap">${escapeHtml(line)}</p>`)
    .join('')
}

/** Fatia do documento → texto, com uma quebra de linha entre parágrafos (o padrão seria duas). */
export const sliceToText = (slice) => slice.content.textBetween(0, slice.content.size, '\n')

// Monta a fatia que será colada: uma linha vira texto solto; várias viram parágrafos "abertos",
// para a primeira linha se juntar ao parágrafo do cursor e a última ao resto dele.
export function sliceFromText(schema, text) {
  const lines = splitLines(text)
  const paragraphs = lines.map((line) => schema.nodes.paragraph.create(null, line ? schema.text(line) : null))
  return new Slice(Fragment.from(paragraphs), 1, 1)
}

// ---------- extensões ----------

const plainTextKey = new PluginKey('plainTextClipboard')

// Colar e arrastar sempre como texto puro. Arquivos (imagens, PDFs...) não inserem nada.
// Fica depois do MultiCursor na lista: com vários cursores, a colagem dele vem antes.
export const PlainTextClipboard = Extension.create({
  name: 'plainTextClipboard',

  addKeyboardShortcuts() {
    const insertTab = () => {
      if (!this.editor.isEditable) return false
      // insertText (e não insertContent): a string seria lida como HTML e o tab sumiria.
      return this.editor.commands.command(({ tr }) => (tr.insertText('\t'), true))
    }
    return {
      Tab: insertTab,
      // Não há "quebra suave" em texto simples: Shift+Enter cria uma linha nova, como o Enter.
      'Shift-Enter': () => this.editor.commands.splitBlock(),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: plainTextKey,
        props: {
          clipboardTextSerializer: sliceToText,
          clipboardTextParser: (text, _$context, _plain, view) => sliceFromText(view.state.schema, text),
          handlePaste(view, event) {
            if (!view.editable) return false
            const text = event.clipboardData?.getData('text/plain') || ''
            event.preventDefault()
            // Só imagem, arquivo ou HTML sem texto: não insere nada.
            if (!text) return true
            view.dispatch(view.state.tr.replaceSelection(sliceFromText(view.state.schema, text)).scrollIntoView())
            return true
          },
          handleDrop(view, event, _slice, moved) {
            const dt = event.dataTransfer
            if (!dt) return false
            // Arquivos soltos no editor: ignora (sem isso, o Electron abriria o arquivo no lugar do app).
            if (dt.files?.length) return true
            if (moved || !view.editable) return false
            const text = dt.getData('text/plain')
            if (!text) return true
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })
            if (!pos) return true
            view.dispatch(view.state.tr.replaceRange(pos.pos, pos.pos, sliceFromText(view.state.schema, text)))
            return true
          },
        },
      }),
    ]
  },
})

// Tudo do StarterKit desligado, menos documento, parágrafo, texto e desfazer/refazer.
// Cada opção precisa estar aqui: a que ficar de fora continua ligada.
const STARTER_KIT_OFF = {
  blockquote: false,
  bold: false,
  bulletList: false,
  code: false,
  codeBlock: false,
  dropcursor: false,
  gapcursor: false,
  hardBreak: false,
  heading: false,
  horizontalRule: false,
  italic: false,
  listItem: false,
  listKeymap: false,
  link: false,
  orderedList: false,
  strike: false,
  underline: false,
  trailingNode: false,
}

/**
 * Extensões do editor de arquivo. Separadas de buildExtensions (notas) de propósito.
 * getBindings (opcional) é o mesmo das notas: as ações de linha valem aqui; as de formatação não
 * têm comando neste editor e a tecla segue o caminho normal.
 */
export function buildPlainTextExtensions({ onChordChange, getBindings } = {}) {
  const extensions = [
    StarterKit.configure(STARTER_KIT_OFF),
    MultiCursor.configure({ onChordChange }),
    VSCodeBlocks.configure({
      isMultiCursorActive: (state) => (multiCursorPluginKey.getState(state)?.ranges.length || 0) > 1,
    }),
    NoteSearch,
    PlainTextClipboard,
  ]
  if (getBindings) extensions.push(CustomShortcuts.configure({ getBindings }))
  return extensions
}
