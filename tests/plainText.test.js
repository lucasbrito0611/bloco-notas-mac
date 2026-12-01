// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { Editor } from '@tiptap/core'
import { buildPlainTextExtensions, textToDoc, docToText, textToHtml, splitLines } from '../src/editor/plainText.js'
import { buildExtensions } from '../src/editor/extensions.js'

let editor
const create = (text = '') => (editor = new Editor({ extensions: buildPlainTextExtensions(), content: textToDoc(text) }))
const current = () => docToText(editor.state.doc)

// Evento de colar com o que estaria na área de transferência.
const paste = (data) => {
  const ev = new Event('paste', { bubbles: true, cancelable: true })
  ev.clipboardData = { getData: (type) => data[type] || '', files: data.files || [] }
  return editor.view.someProp('handlePaste', (fn) => fn(editor.view, ev, null))
}
const pressKey = (key, mods = {}) => {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods })
  return editor.view.someProp('handleKeyDown', (fn) => fn(editor.view, ev))
}

afterEach(() => {
  editor?.destroy()
  editor = null
})

describe('textToDoc / docToText (ida e volta)', () => {
  const casos = {
    vazio: '',
    'uma linha': 'olá',
    'linhas vazias no meio': 'a\n\n\nb',
    'linha final vazia': 'a\nb\n',
    'só quebras': '\n\n',
    'espaços e tabs': '  recuo\n\tcom tab\nfim   \n \t ',
    'caracteres especiais': '<b>não é negrito</b> & "aspas" — çãé 😀',
  }
  for (const [nome, texto] of Object.entries(casos)) {
    it(`preserva: ${nome}`, () => {
      expect(docToText(textToDoc(texto))).toBe(texto)
      // E também passando pelo editor de verdade (o JSON vira documento do ProseMirror).
      create(texto)
      expect(current()).toBe(texto)
      expect(docToText(editor.getJSON())).toBe(texto)
    })
  }

  it('uma linha = um parágrafo', () => {
    expect(textToDoc('a\n\nb').content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
    ])
  })

  it('aceita \\r\\n por segurança, mas devolve \\n', () => {
    expect(splitLines('a\r\nb\rc')).toEqual(['a', 'b', 'c'])
    expect(docToText(textToDoc('a\r\nb'))).toBe('a\nb')
  })

  it('10 mil linhas', () => {
    const texto = Array.from({ length: 10000 }, (_, i) => (i % 7 === 0 ? '' : `linha ${i}\tvalor ${i * 3}`)).join('\n')
    create(texto)
    expect(editor.state.doc.childCount).toBe(10000)
    expect(current()).toBe(texto)
  })
})

describe('editor de texto simples', () => {
  it('só tem documento, parágrafo e texto, sem formatação', () => {
    create('x')
    expect(Object.keys(editor.schema.nodes).sort()).toEqual(['doc', 'paragraph', 'text'])
    expect(Object.keys(editor.schema.marks)).toEqual([])
  })

  it('criar o editor não dispara "update" (abrir o arquivo não pode gravar)', () => {
    let updates = 0
    editor = new Editor({ extensions: buildPlainTextExtensions(), content: textToDoc('a\nb'), onUpdate: () => updates++ })
    editor.setEditable(false, false)
    editor.setEditable(true, false)
    expect(updates).toBe(0)
  })

  it('copiar põe uma quebra de linha entre as linhas (e não duas)', () => {
    create('um\n\ntrês')
    const slice = editor.state.doc.slice(0, editor.state.doc.content.size)
    const text = editor.view.someProp('clipboardTextSerializer', (fn) => fn(slice, editor.view))
    expect(text).toBe('um\n\ntrês')
  })

  it('colar texto mantém as linhas vazias', () => {
    create('início fim')
    editor.commands.setTextSelection(8) // depois de "início "
    expect(paste({ 'text/plain': 'a\n\n\nb ' })).toBe(true)
    expect(current()).toBe('início a\n\n\nb fim')
  })

  it('colar conteúdo rico vira texto puro', () => {
    create('')
    paste({ 'text/html': '<h1>Título</h1><ul><li><b>item</b></li></ul>', 'text/plain': 'Título\nitem' })
    expect(current()).toBe('Título\nitem')
    expect(editor.getHTML()).toBe('<p>Título</p><p>item</p>')
  })

  it('colar só imagem, arquivo ou HTML sem texto não insere nada', () => {
    create('igual')
    expect(paste({ 'text/html': '<img src="data:image/png;base64,AAAA">' })).toBe(true)
    expect(paste({ files: [new File(['x'], 'foto.png', { type: 'image/png' })] })).toBe(true)
    expect(current()).toBe('igual')
  })

  it('o leitor de texto da área de transferência não junta linhas vazias', () => {
    create('')
    const slice = editor.view.someProp('clipboardTextParser', (fn) => fn('a\n\nb', editor.state.doc.resolve(1), true, editor.view))
    expect(slice.content.childCount).toBe(3)
  })

  it('Tab insere um tab de verdade', () => {
    create('x')
    editor.commands.setTextSelection(1)
    expect(pressKey('Tab')).toBe(true)
    expect(current()).toBe('\tx')
  })

  it('Enter e Shift+Enter criam uma linha nova', () => {
    create('ab')
    editor.commands.setTextSelection(2)
    pressKey('Enter')
    pressKey('Enter', { shiftKey: true })
    expect(current()).toBe('a\n\nb')
  })

  it('atalhos de linha do VS Code funcionam', () => {
    create('um\ndois\ntrês')
    editor.commands.setTextSelection(6) // em "dois"
    editor.commands.moveLinesDown()
    expect(current()).toBe('um\ntrês\ndois')
    editor.commands.deleteLines()
    expect(current()).toBe('um\ntrês')
  })

  it('localizar encontra o texto', () => {
    create('maçã\nbanana\nMAÇÃ')
    editor.commands.setNoteSearch('maçã', false)
    const state = editor.view.state.plugins.map((p) => p.getState?.(editor.state)).find((s) => s && 'matches' in s)
    expect(state.matches).toHaveLength(2)
  })

  it('desfazer volta o texto', () => {
    create('a')
    editor.commands.setTextSelection(2)
    editor.commands.insertContent('b')
    expect(current()).toBe('ab')
    editor.commands.undo()
    expect(current()).toBe('a')
  })
})

describe('textToHtml (Salvar nas notas)', () => {
  it('escapa HTML e mantém espaços e tabs ao abrir no editor das notas', () => {
    const texto = '<b>x</b> & y\n\n\tcom  dois espaços'
    const html = textToHtml(texto)
    expect(html).not.toContain('<b>')
    editor = new Editor({ extensions: buildExtensions({ onFiles: () => {} }), content: html })
    expect(editor.getText({ blockSeparator: '\n' })).toBe(texto)
  })
})
