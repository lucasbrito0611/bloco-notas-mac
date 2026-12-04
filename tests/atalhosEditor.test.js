// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
// O prosemirror-keymap lê navigator.platform quando é importado e, no Windows, desliga a reserva
// pelo keyCode quando Ctrl+Alt estão juntos (porque pode ser AltGr). Sem isto, o jsdom finge não
// ser Windows e o teste do ABNT2 passaria pelo motivo errado.
vi.hoisted(() => Object.defineProperty(window.navigator, 'platform', { value: 'Win32', configurable: true }))
import { Editor } from '@tiptap/core'
import { buildExtensions } from '../src/editor/extensions.js'
import { buildPlainTextExtensions, textToDoc, docToText } from '../src/editor/plainText.js'
import { multiCursorPluginKey } from '../src/editor/multiCursor.js'
import { ACTIONS, resolveBindings } from '../src/atalhos.js'

// ---------- eventos como o Chromium manda no Windows ----------

const US_SHIFTED = { 1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')', '=': '+', '-': '_', '[': '{', ']': '}', '\\': '|', ',': '<' }
const CODE_OF_SYMBOL = { '\\': 'Backslash', '=': 'Equal', '-': 'Minus', ',': 'Comma', '[': 'BracketLeft', ']': 'BracketRight' }
const KEYCODE_OF_SYMBOL = { '=': 187, ',': 188, '-': 189, '[': 219, '\\': 220, ']': 221 }
const NAMED_KEYCODE = { Enter: 13, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Escape: 27 }

/** Teclado americano: Ctrl+Alt é Ctrl+Alt de verdade (sem AltGr). */
function usInit(keyString) {
  const parts = keyString.split('+')
  const base = parts.pop()
  const mods = { ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'), shiftKey: parts.includes('Shift') }
  if (/^[A-Z]$/.test(base)) return { ...mods, key: mods.shiftKey ? base : base.toLowerCase(), code: `Key${base}`, keyCode: base.charCodeAt(0) }
  if (/^[0-9]$/.test(base)) return { ...mods, key: mods.shiftKey ? US_SHIFTED[base] : base, code: `Digit${base}`, keyCode: 48 + Number(base) }
  if (CODE_OF_SYMBOL[base]) return { ...mods, key: mods.shiftKey ? US_SHIFTED[base] : base, code: CODE_OF_SYMBOL[base], keyCode: KEYCODE_OF_SYMBOL[base] }
  return { ...mods, key: base, code: base, keyCode: NAMED_KEYCODE[base] }
}

// ABNT2 com AltGr: Ctrl+Alt+dígito chega com o caractere do AltGr no event.key.
const ABNT2_ALTGR = { 1: '¹', 2: '²', 3: '³', 4: '£', 5: '¢', 6: '¬' }
const abnt2CtrlAlt = (digit) => ({ key: ABNT2_ALTGR[digit], code: `Digit${digit}`, keyCode: 48 + digit, ctrlKey: true, altKey: true })

let editor
afterEach(() => {
  editor?.destroy()
  editor = null
})

const create = (content, opts = {}) => {
  editor = new Editor({ extensions: buildExtensions(opts), content })
  return editor
}

/** Manda a tecla pelo mesmo caminho do ProseMirror (handleKeyDown dos plugins, em ordem). */
const press = (init) => {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...(typeof init === 'string' ? usInit(init) : init) })
  return !!editor.view.someProp('handleKeyDown', (fn) => fn(editor.view, ev))
}

// HTML sem o parágrafo vazio que o TipTap (trailingNode) põe no fim depois de um título.
const html = () => editor.getHTML().replace(/<p><\/p>$/, '')

const snapshot = () => ({
  html: editor.getHTML(),
  sel: [editor.state.selection.from, editor.state.selection.to],
  marks: (editor.state.storedMarks || []).map((m) => m.type.name),
})

const BASE = '<p>Linha um</p><p>Linha dois</p><p>Linha três</p>'
// Conteúdo e cursor por ação, para que cada atalho tenha efeito visível.
const SETUP = {
  'fmt-p': { content: '<h2>Linha um</h2><p>Linha dois</p>', pos: 3 },
  outdent: { content: '<p data-indent="1" style="margin-left: 24px">Linha um</p><p>Linha dois</p>', pos: 3 },
  'move-up': { pos: 14 },
  'dup-up': { pos: 14 },
  'shrink-sel': { pos: 3, before: (ed) => ed.commands.expandSelection() },
}

describe('com os padrões, getBindings se comporta igual a hoje', () => {
  const bindings = resolveBindings({})
  const editorActions = ACTIONS.filter((a) => a.scope === 'editor')

  for (const action of editorActions) {
    for (const key of [action.defaultKey, ...(action.aliases || [])]) {
      it(`${action.id} (${key})`, () => {
        const setup = SETUP[action.id] || {}
        const run = (opts) => {
          create(setup.content || BASE, opts)
          editor.commands.setTextSelection(setup.pos ?? 3)
          setup.before?.(editor)
          const before = snapshot()
          const handled = press(key)
          const after = snapshot()
          editor.destroy()
          editor = null
          return { before, handled, after }
        }
        const hoje = run({})
        const novo = run({ getBindings: () => bindings })
        if (action.id === 'fmt-task' && key === 'Ctrl+Shift+L') {
          // Hoje, no editor, Ctrl+Shift+L cai no "Mod-L" de blocks.js (selecionar linha) e o
          // handler global do App é que alterna a lista. Agora a lista é ação do editor:
          // o documento fica igual ao que o App fazia, só sem a linha selecionada.
          create(setup.content || BASE)
          editor.commands.setTextSelection(setup.pos ?? 3)
          press(key)
          editor.chain().focus().toggleTaskList().run() // o que o App.jsx faz hoje
          expect(novo.after.html).toBe(editor.getHTML())
          expect(hoje.after.sel).toEqual([1, 9]) // hoje: linha selecionada pelo editor
          expect(novo.after.sel[0]).toBe(novo.after.sel[1]) // agora: só o cursor
          return
        }
        // O atalho faz alguma coisa hoje (senão o teste não provaria nada)...
        expect(hoje.handled).toBe(true)
        expect(hoje.after).not.toEqual(hoje.before)
        // ...e com getBindings o resultado é idêntico.
        expect(novo.handled).toBe(true)
        expect(novo.after).toEqual(hoje.after)
      })
    }
  }

  it('Ctrl+Enter que não se aplica continua caindo nos atalhos de baixo (como hoje)', () => {
    // Sem getBindings e com getBindings: mesmo resultado num bloco de código.
    const content = '<pre><code>abc</code></pre>'
    create(content)
    editor.commands.setTextSelection(2)
    press('Ctrl+Enter')
    const hoje = snapshot()
    editor.destroy()
    create(content, { getBindings: () => bindings })
    editor.commands.setTextSelection(2)
    press('Ctrl+Enter')
    expect(snapshot()).toEqual(hoje)
  })
})

describe('ABNT2 (Ctrl+Alt vira AltGr)', () => {
  it('antes: o Ctrl+Alt+1/2/3 nativo do TipTap NÃO funciona com o event.key do AltGr', () => {
    for (const digit of [1, 2, 3]) {
      create('<p>Linha um</p>')
      editor.commands.setTextSelection(3)
      expect(press(abnt2CtrlAlt(digit))).toBe(false)
      expect(html()).toBe('<p>Linha um</p>')
      editor.destroy()
      editor = null
    }
    // No teclado americano (sem AltGr) o mesmo atalho funciona.
    create('<p>Linha um</p>')
    editor.commands.setTextSelection(3)
    expect(press('Ctrl+Alt+2')).toBe(true)
    expect(html()).toBe('<h2>Linha um</h2>')
  })

  it('depois: com getBindings, Ctrl+Alt+1/2/3 funcionam no ABNT2', () => {
    const bindings = resolveBindings({})
    for (const [digit, tag] of [[1, 'h1'], [2, 'h2'], [3, 'h3']]) {
      create('<p>Linha um</p>', { getBindings: () => bindings })
      editor.commands.setTextSelection(3)
      expect(press(abnt2CtrlAlt(digit))).toBe(true)
      expect(html()).toBe(`<${tag}>Linha um</${tag}>`)
      editor.destroy()
      editor = null
    }
    create('<h2>Linha um</h2>', { getBindings: () => bindings })
    editor.commands.setTextSelection(3)
    expect(press({ key: '0', code: 'Digit0', keyCode: 48, ctrlKey: true, altKey: true })).toBe(true)
    expect(html()).toBe('<p>Linha um</p>')
  })

  it('Ctrl+] e Ctrl+[ do ABNT2 (outras posições) recuam e desrecuam', () => {
    const bindings = resolveBindings({})
    create('<p>Linha um</p>', { getBindings: () => bindings })
    editor.commands.setTextSelection(3)
    press({ key: ']', code: 'Backslash', keyCode: 221, ctrlKey: true })
    expect(html()).toContain('data-indent="1"')
    press({ key: '[', code: 'BracketRight', keyCode: 219, ctrlKey: true })
    expect(html()).not.toContain('data-indent')
  })
})

describe('remapear um atalho', () => {
  it('fmt-h2 em Ctrl+Shift+H: a tecla nova aplica Cabeçalho e Ctrl+Alt+2 não faz mais nada', () => {
    let overrides = { 'fmt-h2': 'Ctrl+Shift+H' }
    create('<p>Linha um</p>', { getBindings: () => resolveBindings(overrides) })
    editor.commands.setTextSelection(3)

    expect(press('Ctrl+Alt+2')).toBe(true) // engolida
    expect(html()).toBe('<p>Linha um</p>')
    expect(press(abnt2CtrlAlt(2))).toBe(true)
    expect(html()).toBe('<p>Linha um</p>')

    expect(press('Ctrl+Shift+H')).toBe(true)
    expect(html()).toBe('<h2>Linha um</h2>')

    // Mudar de novo vale na hora, sem recriar o editor: volta ao padrão.
    overrides = {}
    press('Ctrl+Alt+2') // toggle: volta a corpo
    expect(html()).toBe('<p>Linha um</p>')
    expect(press('Ctrl+Shift+H')).toBe(false)
    expect(html()).toBe('<p>Linha um</p>')
  })

  it('null desliga a ação: nem a tecla padrão nem outra fazem nada', () => {
    create('<p>Linha um</p>', { getBindings: () => resolveBindings({ 'fmt-h2': null }) })
    editor.commands.setTextSelection(3)
    press('Ctrl+Alt+2')
    press(abnt2CtrlAlt(2))
    press('Ctrl+Shift+H')
    expect(html()).toBe('<p>Linha um</p>')
  })

  it('a tecla antiga não volta por outro caminho (Shift, keyCode, posição do ABNT2)', () => {
    // Sublinhado removido: Ctrl+U e Ctrl+Shift+U (que cai no "Mod-U" do TipTap) param.
    create('<p>Linha um</p>', { getBindings: () => resolveBindings({ 'fmt-underline': null }) })
    editor.commands.setTextSelection(1, 6)
    press('Ctrl+U')
    press('Ctrl+Shift+U')
    expect(html()).toBe('<p>Linha um</p>')
    editor.destroy()

    // Recuo em outra tecla: Ctrl+] (US e ABNT2) param, e o Ctrl+[ do ABNT2 (keyCode 221) não recua.
    create('<p>Linha um</p>', { getBindings: () => resolveBindings({ indent: 'Ctrl+Alt+I' }) })
    editor.commands.setTextSelection(3)
    press('Ctrl+]')
    press({ key: ']', code: 'Backslash', keyCode: 220, ctrlKey: true })
    press({ key: '[', code: 'BracketRight', keyCode: 221, ctrlKey: true })
    expect(html()).toBe('<p>Linha um</p>')
    press('Ctrl+Alt+I')
    expect(html()).toContain('data-indent="1"')
    editor.destroy()

    // Lista de verificação em outra tecla: Ctrl+Shift+L e o alias Ctrl+Shift+9 param.
    create('<p>Linha um</p>', { getBindings: () => resolveBindings({ 'fmt-task': 'Ctrl+Alt+T' }) })
    editor.commands.setTextSelection(3)
    press('Ctrl+Shift+L')
    press('Ctrl+Shift+9')
    expect(html()).toBe('<p>Linha um</p>')
    press('Ctrl+Alt+T')
    expect(html()).toContain('data-type="taskList"')
  })

  it('trocar duas ações de tecla entre si funciona nos dois sentidos', () => {
    create('<p>Linha um</p>', { getBindings: () => resolveBindings({ 'fmt-h1': 'Ctrl+Alt+2', 'fmt-h2': 'Ctrl+Alt+1' }) })
    editor.commands.setTextSelection(3)
    press('Ctrl+Alt+2')
    expect(html()).toBe('<h1>Linha um</h1>')
    press('Ctrl+Alt+1')
    expect(html()).toBe('<h2>Linha um</h2>')
  })

  it('tecla de uma ação do App não dispara nada dentro do editor (o App trata na janela)', () => {
    // Ctrl+Shift+U hoje cai no sublinhado do TipTap; se virar "Nova nota", o editor não pode formatar.
    create('<p>Linha um</p>', { getBindings: () => resolveBindings({ 'new-note': 'Ctrl+Shift+U' }) })
    editor.commands.setTextSelection(1, 6)
    expect(press('Ctrl+Shift+U')).toBe(true)
    expect(html()).toBe('<p>Linha um</p>')
  })
})

describe('o que fica de fora do registro não muda', () => {
  const remapped = () => resolveBindings({ 'fmt-h2': 'Ctrl+Shift+H', 'fmt-bold': null, 'sel-line': 'Ctrl+Alt+S', indent: null, 'move-up': 'Ctrl+Alt+M' })

  it('múltiplos cursores: Ctrl+D e Ctrl+Alt+L', () => {
    create('<p>foo bar foo baz foo</p>', { getBindings: remapped })
    editor.commands.setTextSelection({ from: 1, to: 4 })
    expect(press('Ctrl+D')).toBe(true)
    expect(multiCursorPluginKey.getState(editor.state).ranges).toHaveLength(2)
    expect(press('Ctrl+Alt+L')).toBe(true)
    expect(multiCursorPluginKey.getState(editor.state).ranges).toHaveLength(3)
    expect(press('Escape')).toBe(true)
    expect(multiCursorPluginKey.getState(editor.state).ranges.length).toBeLessThanOrEqual(1)
  })

  it('Ctrl+Z desfaz e Ctrl+Y refaz', () => {
    create('<p>Linha um</p>', { getBindings: remapped })
    editor.commands.setTextSelection(3)
    press('Ctrl+Shift+H')
    expect(html()).toBe('<h2>Linha um</h2>')
    expect(press('Ctrl+Z')).toBe(true)
    expect(html()).toBe('<p>Linha um</p>')
    expect(press('Ctrl+Y')).toBe(true)
    expect(html()).toBe('<h2>Linha um</h2>')
  })

  it('o acorde Ctrl+K continua se desfazendo com a próxima tecla (plugin abaixo dos múltiplos cursores)', () => {
    create('<p>foo bar foo</p>', { getBindings: () => resolveBindings({}) })
    editor.commands.setTextSelection({ from: 1, to: 4 })
    press('Ctrl+K')
    expect(multiCursorPluginKey.getState(editor.state).chord).toBe('ctrl-k')
    press('Ctrl+B')
    expect(multiCursorPluginKey.getState(editor.state).chord).toBe(null)
    expect(html()).toContain('<strong>foo</strong>')
  })
})

describe('sem getBindings', () => {
  it('buildExtensions() não inclui a extensão nova; com getBindings, inclui', () => {
    expect(buildExtensions().some((e) => e.name === 'customShortcuts')).toBe(false)
    expect(buildExtensions({ getBindings: () => ({}) }).some((e) => e.name === 'customShortcuts')).toBe(true)
    expect(buildPlainTextExtensions().some((e) => e.name === 'customShortcuts')).toBe(false)
  })
})

describe('editor de arquivos .txt/.md', () => {
  const createFile = (text, opts) => {
    editor = new Editor({ extensions: buildPlainTextExtensions(opts), content: textToDoc(text) })
    return editor
  }

  it('com getBindings, as ações de linha valem e as de formatação não fazem nada (como hoje)', () => {
    for (const opts of [{}, { getBindings: () => resolveBindings({}) }]) {
      createFile('um\ndois\ntrês', opts)
      editor.commands.setTextSelection(2)
      press('Alt+ArrowDown')
      expect(docToText(editor.state.doc)).toBe('dois\num\ntrês')
      press('Ctrl+B')
      press('Ctrl+Alt+1')
      press('Ctrl+]')
      expect(docToText(editor.state.doc)).toBe('dois\num\ntrês')
      editor.destroy()
      editor = null
    }
  })

  it('Ctrl+Shift+L faz a mesma coisa com e sem getBindings (não há lista de verificação aqui)', () => {
    const results = []
    for (const opts of [{}, { getBindings: () => resolveBindings({}) }]) {
      createFile('um\ndois', opts)
      editor.commands.setTextSelection(2)
      press('Ctrl+Shift+L')
      results.push(snapshot())
      editor.destroy()
      editor = null
    }
    expect(results[1]).toEqual(results[0])
  })

  it('remapear mover linha também vale no editor de arquivos', () => {
    createFile('um\ndois', { getBindings: () => resolveBindings({ 'move-down': 'Ctrl+Alt+J' }) })
    editor.commands.setTextSelection(2)
    press('Alt+ArrowDown')
    expect(docToText(editor.state.doc)).toBe('um\ndois')
    press('Ctrl+Alt+J')
    expect(docToText(editor.state.doc)).toBe('dois\num')
  })
})
