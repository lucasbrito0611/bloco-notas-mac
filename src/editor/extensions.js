import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import FileHandler from '@tiptap/extension-file-handler'
import { Attachment } from './attachment.js'
import { Indent } from './indent.js'
import { VSCodeBlocks } from './blocks.js'
import { MultiCursor, multiCursorPluginKey } from './multiCursor.js'
import { NoteSearch } from './search.js'
import { linkOptions, LinkOpenOnCtrlClick } from './link.js'
import { CustomShortcuts } from './shortcuts.js'

// Lista de extensões do editor, compartilhada entre o app e os testes.
// onFiles(editor, files, pos) é chamado quando o usuário cola ou arrasta arquivos.
// getBindings() devolve os atalhos em vigor (src/atalhos.js) e é lido a cada tecla. Sem ele, os
// atalhos são os de sempre, direto do TipTap e das extensões do projeto.
export function buildExtensions({ onFiles, onChordChange, onCopyLine, getBindings } = {}) {
  const extensions = [
    StarterKit.configure({ link: linkOptions }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: ({ pos }) => (pos === 0 ? 'Título' : '') }),
    Image.configure({ allowBase64: true }),
    TableKit.configure({ table: { resizable: false } }),
    Attachment,
    Indent,
    MultiCursor.configure({ onChordChange, onCopyMulti: onCopyLine }),
    VSCodeBlocks.configure({
      isMultiCursorActive: (state) => (multiCursorPluginKey.getState(state)?.ranges.length || 0) > 1,
      onCopyLine,
    }),
    NoteSearch,
    LinkOpenOnCtrlClick,
  ]
  if (getBindings) extensions.push(CustomShortcuts.configure({ getBindings }))
  if (onFiles) {
    extensions.push(
      FileHandler.configure({
        onPaste: (editor, files) => onFiles(editor, files),
        onDrop: (editor, files, pos) => onFiles(editor, files, pos),
      }),
    )
  }
  return extensions
}

// Transforma o anexo já salvo no conteúdo que vai para a nota: imagem aparece inline, o resto vira cartão.
export function nodeForAttachment(saved) {
  if (saved.mime?.startsWith('image/')) return { type: 'image', attrs: { src: saved.url, alt: saved.name } }
  return { type: 'attachment', attrs: { src: saved.url, name: saved.name, size: saved.size } }
}
