import { describe, it, expect } from 'vitest'
import {
  ACTIONS,
  FIXED_SHORTCUTS,
  SHORTCUT_GROUPS,
  resolveBindings,
  eventToKey,
  matchesKey,
  formatKey,
  validateKey,
  findConflict,
  actionForEvent,
  orphanEditorKeys,
  keyReadings,
} from '../src/atalhos.js'

// Evento como o Chromium manda no Windows com teclado americano (US).
const US_SHIFTED = { 1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')', '=': '+', '-': '_', '[': '{', ']': '}', '\\': '|', ',': '<', '.': '>', '/': '?', ';': ':', "'": '"', '`': '~' }
const CODE_OF_SYMBOL = { '\\': 'Backslash', '=': 'Equal', '-': 'Minus', ',': 'Comma', '.': 'Period', ';': 'Semicolon', '/': 'Slash', '[': 'BracketLeft', ']': 'BracketRight', "'": 'Quote', '`': 'Backquote' }
const KEYCODE_OF_SYMBOL = { ';': 186, '=': 187, ',': 188, '-': 189, '.': 190, '/': 191, '`': 192, '[': 219, '\\': 220, ']': 221, "'": 222 }
const NAMED_KEYCODE = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, Home: 36, End: 35, PageUp: 33, PageDown: 34, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32 }

function usEvent(keyString) {
  const parts = keyString.split('+')
  let base = parts.pop()
  if (base === '' && keyString.endsWith('+')) base = '+'
  const ctrlKey = parts.includes('Ctrl')
  const altKey = parts.includes('Alt')
  const shiftKey = parts.includes('Shift')
  const mods = { ctrlKey, altKey, shiftKey, metaKey: false }
  if (/^[A-Z]$/.test(base)) return { ...mods, key: shiftKey ? base : base.toLowerCase(), code: `Key${base}`, keyCode: base.charCodeAt(0) }
  if (/^[0-9]$/.test(base)) return { ...mods, key: shiftKey ? US_SHIFTED[base] : base, code: `Digit${base}`, keyCode: 48 + Number(base) }
  if (/^F\d+$/.test(base)) return { ...mods, key: base, code: base, keyCode: 111 + Number(base.slice(1)) }
  if (CODE_OF_SYMBOL[base]) return { ...mods, key: shiftKey ? US_SHIFTED[base] : base, code: CODE_OF_SYMBOL[base], keyCode: KEYCODE_OF_SYMBOL[base] }
  if (base === 'Space') return { ...mods, key: ' ', code: 'Space', keyCode: 32 }
  return { ...mods, key: base, code: base, keyCode: NAMED_KEYCODE[base] }
}

const ctrl = (o) => ({ ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, ...o })

describe('registro de ações', () => {
  it('ids únicos, grupos conhecidos e escopo coerente (run só no editor)', () => {
    const ids = ACTIONS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const a of ACTIONS) {
      expect(SHORTCUT_GROUPS).toContain(a.group)
      expect(['editor', 'app']).toContain(a.scope)
      expect(typeof a.label).toBe('string')
      if (a.scope === 'editor') expect(typeof a.run).toBe('function')
      else expect(a.run).toBeUndefined()
    }
  })

  // Tabela "ação → tecla padrão": a tecla que cada ação já usava antes das Configurações.
  // Se este teste quebrar, o comportamento padrão do app mudou.
  it('teclas padrão iguais às de hoje (golden)', () => {
    const table = Object.fromEntries(ACTIONS.map((a) => [a.id, `${a.scope} ${a.defaultKey}`]))
    expect(table).toEqual({
      'fmt-h1': 'editor Ctrl+Alt+1',
      'fmt-h2': 'editor Ctrl+Alt+2',
      'fmt-h3': 'editor Ctrl+Alt+3',
      'fmt-h4': 'editor Ctrl+Alt+4',
      'fmt-h5': 'editor Ctrl+Alt+5',
      'fmt-h6': 'editor Ctrl+Alt+6',
      'fmt-p': 'editor Ctrl+Alt+0',
      'fmt-bold': 'editor Ctrl+B',
      'fmt-italic': 'editor Ctrl+I',
      'fmt-underline': 'editor Ctrl+U',
      'fmt-strike': 'editor Ctrl+Shift+S',
      'fmt-inline-code': 'editor Ctrl+E',
      'fmt-task': 'editor Ctrl+Shift+L',
      'fmt-bullet': 'editor Ctrl+Shift+8',
      'fmt-ordered': 'editor Ctrl+Shift+7',
      'fmt-quote': 'editor Ctrl+Shift+B',
      'fmt-code': 'editor Ctrl+Alt+C',
      indent: 'editor Ctrl+]',
      outdent: 'editor Ctrl+[',
      'move-up': 'editor Alt+ArrowUp',
      'move-down': 'editor Alt+ArrowDown',
      'dup-up': 'editor Alt+Shift+ArrowUp',
      'dup-down': 'editor Alt+Shift+ArrowDown',
      'del-line': 'editor Ctrl+Shift+K',
      'sel-line': 'editor Ctrl+L',
      'ins-below': 'editor Ctrl+Enter',
      'ins-above': 'editor Ctrl+Shift+Enter',
      'expand-sel': 'editor Alt+Shift+ArrowRight',
      'shrink-sel': 'editor Alt+Shift+ArrowLeft',
      'new-note': 'app Ctrl+N',
      'new-folder': 'app Ctrl+Shift+N',
      'print-note': 'app Ctrl+Alt+P',
      'quick-open': 'app Ctrl+P',
      'command-palette': 'app Ctrl+Shift+P',
      'focus-folders': 'app Ctrl+1',
      'focus-list': 'app Ctrl+2',
      'focus-editor': 'app Ctrl+3',
      'prev-note': 'app Ctrl+PageUp',
      'next-note': 'app Ctrl+PageDown',
      'hist-back': 'app Alt+ArrowLeft',
      'hist-fwd': 'app Alt+ArrowRight',
      'global-search': 'app Ctrl+Shift+F',
      'find-note': 'app Ctrl+F',
      'replace-note': 'app Ctrl+H',
      'zoom-in': 'app Ctrl+=',
      'zoom-out': 'app Ctrl+-',
      'zoom-reset': 'app Ctrl+0',
      'toggle-sidebar': 'app Ctrl+\\',
      'open-settings': 'app Ctrl+,',
    })
    const aliases = Object.fromEntries(ACTIONS.filter((a) => a.aliases).map((a) => [a.id, a.aliases]))
    expect(aliases).toEqual({ 'fmt-task': ['Ctrl+Shift+9'], 'zoom-in': ['Ctrl+Shift+='], 'zoom-out': ['Ctrl+Shift+-'] })
  })

  it('reaproveita os ids da paleta de comandos', () => {
    const ids = new Set(ACTIONS.map((a) => a.id))
    for (const id of ['new-note', 'new-folder', 'quick-open', 'toggle-sidebar', 'global-search', 'focus-folders', 'focus-list', 'focus-editor', 'hist-back', 'hist-fwd', 'zoom-in', 'zoom-out', 'zoom-reset', 'find-note', 'replace-note', 'fmt-h1', 'fmt-h2', 'fmt-h3', 'fmt-p', 'fmt-task', 'fmt-bullet', 'fmt-ordered', 'fmt-quote', 'fmt-code', 'move-up', 'move-down', 'dup-up', 'dup-down', 'del-line', 'print-note']) {
      expect(ids.has(id), id).toBe(true)
    }
  })

  it('toda tecla padrão é válida, e nenhuma se repete entre ações, aliases e atalhos fixos', () => {
    const all = []
    for (const a of ACTIONS) {
      expect(validateKey(a.defaultKey), a.id).toEqual({ ok: true })
      all.push(a.defaultKey, ...(a.aliases || []))
    }
    for (const f of FIXED_SHORTCUTS) all.push(...(f.match || []))
    const repeated = all.filter((k, i) => all.indexOf(k) !== i)
    expect(repeated).toEqual([])
  })

  it('atalhos fixos: múltiplos cursores, sistema e os demais que não mudam', () => {
    const keys = FIXED_SHORTCUTS.map((f) => f.keys)
    for (const k of ['Ctrl+D', 'Ctrl+K Ctrl+D', 'Ctrl+Alt+L', 'Ctrl+Alt+↑', 'Ctrl+Alt+↓', 'Alt+Shift+I', 'Ctrl+Alt+U', 'Alt+Clique', 'Esc', 'Ctrl+Clique', 'F2', 'F3', 'Shift+F3', 'Delete', 'Tab', 'Enter', 'Ctrl+C', 'Ctrl+X', 'Ctrl+V', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+Shift+Z']) {
      expect(keys).toContain(k)
    }
    for (const f of FIXED_SHORTCUTS) {
      expect(typeof f.label).toBe('string')
      expect(typeof f.group).toBe('string')
      // As teclas canônicas de match são KeyStrings bem formadas.
      for (const m of f.match || []) expect(eventToKey(usEvent(m)), m).toBe(m)
    }
  })
})

describe('eventToKey e matchesKey', () => {
  it('round-trip: o evento de cada tecla padrão volta à mesma KeyString', () => {
    for (const a of ACTIONS) {
      for (const k of [a.defaultKey, ...(a.aliases || [])]) {
        expect(eventToKey(usEvent(k)), k).toBe(k)
        expect(matchesKey(usEvent(k), k), k).toBe(true)
      }
    }
  })

  it('letras e dígitos pelo event.code (Caps Lock e Shift não mudam a tecla)', () => {
    expect(eventToKey(ctrl({ key: 'B', code: 'KeyB' }))).toBe('Ctrl+B') // Caps Lock
    expect(eventToKey(ctrl({ key: 'B', code: 'KeyB', shiftKey: true }))).toBe('Ctrl+Shift+B')
    expect(eventToKey(ctrl({ key: '&', code: 'Digit7', shiftKey: true }))).toBe('Ctrl+Shift+7')
    expect(eventToKey({ key: 'F2', code: 'F2' })).toBe('F2')
    expect(eventToKey({ key: 'ArrowUp', code: 'ArrowUp', altKey: true, shiftKey: true })).toBe('Alt+Shift+ArrowUp')
    expect(eventToKey(ctrl({ key: ' ', code: 'Space' }))).toBe('Ctrl+Space')
  })

  it('AltGr / ABNT2: event.key estranho, event.code certo', () => {
    const abnt2 = (key, code) => ({ key, code, ctrlKey: true, altKey: true, shiftKey: false, metaKey: false })
    expect(eventToKey(abnt2('²', 'Digit2'))).toBe('Ctrl+Alt+2')
    expect(matchesKey(abnt2('²', 'Digit2'), 'Ctrl+Alt+2')).toBe(true)
    expect(matchesKey(abnt2('¹', 'Digit1'), 'Ctrl+Alt+1')).toBe(true)
    expect(matchesKey(abnt2('³', 'Digit3'), 'Ctrl+Alt+3')).toBe(true)
    expect(matchesKey(abnt2('₢', 'KeyC'), 'Ctrl+Alt+C')).toBe(true)
    // AltGr+Q digita "/" no ABNT2: continua sendo Ctrl+Alt+Q.
    expect(eventToKey(abnt2('/', 'KeyQ'))).toBe('Ctrl+Alt+Q')
    expect(actionForEvent(resolveBindings({}), abnt2('²', 'Digit2'), 'editor')).toBe('fmt-h2')
  })

  it('símbolos: vale o caractere da tecla (ABNT2 tem [ ] \\ em outras posições)', () => {
    // US
    expect(eventToKey(ctrl({ key: ']', code: 'BracketRight' }))).toBe('Ctrl+]')
    expect(eventToKey(ctrl({ key: '\\', code: 'Backslash' }))).toBe('Ctrl+\\')
    // ABNT2: "]" fica no code Backslash, "[" no BracketRight e "\" no IntlBackslash
    expect(eventToKey(ctrl({ key: ']', code: 'Backslash' }))).toBe('Ctrl+]')
    expect(eventToKey(ctrl({ key: '[', code: 'BracketRight' }))).toBe('Ctrl+[')
    expect(eventToKey(ctrl({ key: '\\', code: 'IntlBackslash' }))).toBe('Ctrl+\\')
    expect(eventToKey(ctrl({ key: '/', code: 'IntlRo' }))).toBe('Ctrl+/')
    expect(eventToKey(ctrl({ key: ';', code: 'Slash' }))).toBe('Ctrl+;')
    // Com Shift o caractere muda ("+", "{"): vale a posição
    expect(eventToKey(ctrl({ key: '+', code: 'Equal', shiftKey: true }))).toBe('Ctrl+Shift+=')
    expect(eventToKey(ctrl({ key: '_', code: 'Minus', shiftKey: true }))).toBe('Ctrl+Shift+-')
    // Com AltGr o caractere não é confiável: vale a posição
    expect(eventToKey({ key: 'º', code: 'BracketRight', ctrlKey: true, altKey: true })).toBe('Ctrl+Alt+]')
    // Tecla morta (acento) não vira atalho
    expect(eventToKey(ctrl({ key: 'Dead', code: 'BracketLeft' }))).toBe(null)
  })

  it('teclado numérico: dígitos com NumLock, + e − valem como = e -', () => {
    expect(eventToKey(ctrl({ key: '0', code: 'Numpad0' }))).toBe('Ctrl+0')
    expect(eventToKey(ctrl({ key: '+', code: 'NumpadAdd' }))).toBe('Ctrl+=')
    expect(eventToKey(ctrl({ key: '-', code: 'NumpadSubtract' }))).toBe('Ctrl+-')
    expect(eventToKey(ctrl({ key: 'Enter', code: 'NumpadEnter' }))).toBe('Ctrl+Enter')
    // NumLock desligado: Numpad1 é "End"
    expect(eventToKey(ctrl({ key: 'End', code: 'Numpad1' }))).toBe('Ctrl+End')
    expect(eventToKey(ctrl({ key: '*', code: 'NumpadMultiply' }))).toBe(null)
  })

  it('só modificadores → null; tecla Windows (meta) é ignorada', () => {
    expect(eventToKey({ key: 'Control', code: 'ControlLeft', ctrlKey: true })).toBe(null)
    expect(eventToKey({ key: 'AltGraph', code: 'AltRight', ctrlKey: true, altKey: true })).toBe(null)
    expect(eventToKey({ key: 'Shift', code: 'ShiftLeft', shiftKey: true })).toBe(null)
    expect(eventToKey({ key: 'Meta', code: 'MetaLeft', metaKey: true })).toBe(null)
    expect(eventToKey(ctrl({ key: 'n', code: 'KeyN', metaKey: true }))).toBe('Ctrl+N')
    expect(matchesKey(ctrl({ key: 'n', code: 'KeyN' }), null)).toBe(false)
    expect(matchesKey(ctrl({ key: 'n', code: 'KeyN', shiftKey: true }), 'Ctrl+N')).toBe(false)
  })
})

describe('formatKey', () => {
  it('setas viram símbolos, null vira texto vazio', () => {
    expect(formatKey('Ctrl+Alt+ArrowUp')).toBe('Ctrl+Alt+↑')
    expect(formatKey('Alt+ArrowLeft')).toBe('Alt+←')
    expect(formatKey('Alt+Shift+ArrowRight')).toBe('Alt+Shift+→')
    expect(formatKey('Ctrl+Alt+1')).toBe('Ctrl+Alt+1')
    expect(formatKey('Ctrl+\\')).toBe('Ctrl+\\')
    expect(formatKey('Ctrl+PageDown')).toBe('Ctrl+Page Down')
    expect(formatKey('Escape')).toBe('Esc')
    expect(formatKey(null)).toBe('')
  })
})

describe('validateKey', () => {
  it('aceita teclas com Ctrl ou Alt, e F1–F12 sozinhas', () => {
    expect(validateKey('Ctrl+Shift+H')).toEqual({ ok: true })
    expect(validateKey('Alt+Q')).toEqual({ ok: true })
    expect(validateKey('F7')).toEqual({ ok: true })
    expect(validateKey('Shift+F7')).toEqual({ ok: true })
    expect(validateKey('Ctrl+,')).toEqual({ ok: true })
  })
  it('recusa sem modificador, só modificador, reservadas e formato inválido', () => {
    expect(validateKey('A')).toEqual({ ok: false, reason: 'sem-modificador' })
    expect(validateKey('Shift+A')).toEqual({ ok: false, reason: 'sem-modificador' })
    expect(validateKey('Tab')).toEqual({ ok: false, reason: 'sem-modificador' })
    expect(validateKey('Enter')).toEqual({ ok: false, reason: 'sem-modificador' })
    expect(validateKey('Escape')).toEqual({ ok: false, reason: 'sem-modificador' })
    expect(validateKey('Ctrl+')).toEqual({ ok: false, reason: 'so-modificador' })
    expect(validateKey('Ctrl+Shift')).toEqual({ ok: false, reason: 'so-modificador' })
    expect(validateKey('Ctrl')).toEqual({ ok: false, reason: 'so-modificador' })
    for (const k of ['Ctrl+C', 'Ctrl+X', 'Ctrl+V', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+Shift+Z', 'Alt+F4', 'Ctrl+Shift+I', 'Ctrl+R', 'Ctrl+Shift+R']) {
      expect(validateKey(k), k).toEqual({ ok: false, reason: 'reservada' })
    }
    for (const k of ['Shift+Ctrl+A', 'Ctrl+a', 'Ctrl+Ctrl+A', 'Ctrl+Insert', 'Ctrl++', '', 'Super+A']) {
      expect(validateKey(k), k).toEqual({ ok: false, reason: 'invalida' })
    }
  })
})

describe('resolveBindings', () => {
  it('padrão, override, null e override desconhecido ou inválido ignorado', () => {
    const b = resolveBindings({ 'fmt-h2': 'Ctrl+Shift+H', 'fmt-bold': null, inexistente: 'Ctrl+J', 'fmt-h1': 'lixo', 'fmt-h3': 'Ctrl+C', 'fmt-p': 42 })
    expect(b['fmt-h2']).toBe('Ctrl+Shift+H')
    expect(b['fmt-bold']).toBe(null)
    expect(b['fmt-h1']).toBe('Ctrl+Alt+1')
    expect(b['fmt-h3']).toBe('Ctrl+Alt+3')
    expect(b['fmt-p']).toBe('Ctrl+Alt+0')
    expect(b).not.toHaveProperty('inexistente')
    expect(Object.keys(b)).toHaveLength(ACTIONS.length)
    expect(resolveBindings(undefined)).toEqual(resolveBindings({}))
    expect(resolveBindings(null)['new-note']).toBe('Ctrl+N')
  })
})

describe('findConflict', () => {
  const b = resolveBindings({})
  it('outra ação com a mesma tecla, inclusive de outro escopo', () => {
    expect(findConflict(b, 'fmt-h2', 'Ctrl+B')).toEqual({ type: 'action', id: 'fmt-bold', label: 'Negrito' })
    // editor × app: a tecla é única na janela
    expect(findConflict(b, 'fmt-h2', 'Ctrl+N')).toEqual({ type: 'action', id: 'new-note', label: 'Nova nota' })
    expect(findConflict(b, 'new-note', 'Ctrl+Alt+2')).toEqual({ type: 'action', id: 'fmt-h2', label: 'Formatar como Cabeçalho' })
  })
  it('atalho fixo', () => {
    expect(findConflict(b, 'fmt-h2', 'Ctrl+D')).toEqual({ type: 'fixed', label: 'Selecionar a próxima ocorrência' })
    expect(findConflict(b, 'fmt-h2', 'Ctrl+K')?.type).toBe('fixed')
    expect(findConflict(b, 'fmt-h2', 'Ctrl+Alt+ArrowUp')?.type).toBe('fixed')
    expect(findConflict(b, 'fmt-h2', 'F2')?.type).toBe('fixed')
    // Teclas do menu do Electron
    expect(findConflict(b, 'fmt-h2', 'Ctrl+W')).toEqual({ type: 'fixed', label: 'Fechar a janela' })
    expect(findConflict(b, 'fmt-h2', 'F11')?.type).toBe('fixed')
  })
  it('a própria ação não conflita; tecla livre não conflita; tecla liberada fica livre', () => {
    expect(findConflict(b, 'fmt-h2', 'Ctrl+Alt+2')).toBe(null)
    expect(findConflict(b, 'fmt-h2', 'Ctrl+Shift+H')).toBe(null)
    const semNegrito = resolveBindings({ 'fmt-bold': null })
    expect(findConflict(semNegrito, 'fmt-h2', 'Ctrl+B')).toBe(null)
  })
})

describe('actionForEvent', () => {
  const b = resolveBindings({})
  it('acha a ação do escopo pedido', () => {
    expect(actionForEvent(b, usEvent('Ctrl+N'), 'app')).toBe('new-note')
    expect(actionForEvent(b, usEvent('Ctrl+N'), 'editor')).toBe(null)
    expect(actionForEvent(b, usEvent('Ctrl+Alt+2'), 'editor')).toBe('fmt-h2')
    expect(actionForEvent(b, usEvent('Ctrl+Alt+2'), 'app')).toBe(null)
    expect(actionForEvent(b, usEvent('Ctrl+J'), 'app')).toBe(null)
    expect(actionForEvent(b, { key: 'Control', code: 'ControlLeft', ctrlKey: true }, 'app')).toBe(null)
  })

  it('zoom como hoje: Ctrl+=, Ctrl++ (Shift), numpad; Ctrl+-, Ctrl+_; Ctrl+0 e Ctrl+Numpad0', () => {
    expect(actionForEvent(b, ctrl({ key: '=', code: 'Equal' }), 'app')).toBe('zoom-in')
    expect(actionForEvent(b, ctrl({ key: '+', code: 'Equal', shiftKey: true }), 'app')).toBe('zoom-in')
    expect(actionForEvent(b, ctrl({ key: '+', code: 'NumpadAdd' }), 'app')).toBe('zoom-in')
    expect(actionForEvent(b, ctrl({ key: '+', code: 'NumpadAdd', shiftKey: true }), 'app')).toBe('zoom-in')
    expect(actionForEvent(b, ctrl({ key: '-', code: 'Minus' }), 'app')).toBe('zoom-out')
    expect(actionForEvent(b, ctrl({ key: '_', code: 'Minus', shiftKey: true }), 'app')).toBe('zoom-out')
    expect(actionForEvent(b, ctrl({ key: '-', code: 'NumpadSubtract' }), 'app')).toBe('zoom-out')
    expect(actionForEvent(b, ctrl({ key: '0', code: 'Digit0' }), 'app')).toBe('zoom-reset')
    expect(actionForEvent(b, ctrl({ key: '0', code: 'Numpad0' }), 'app')).toBe('zoom-reset')
    expect(actionForEvent(b, ctrl({ key: ')', code: 'Digit0', shiftKey: true }), 'app')).toBe(null)
  })

  it('aliases: valem só com a ação no padrão e cedem para outra ação que pegue a tecla', () => {
    expect(actionForEvent(b, usEvent('Ctrl+Shift+9'), 'editor')).toBe('fmt-task')
    const mudou = resolveBindings({ 'fmt-task': 'Ctrl+Alt+T' })
    expect(actionForEvent(mudou, usEvent('Ctrl+Shift+9'), 'editor')).toBe(null)
    expect(actionForEvent(mudou, usEvent('Ctrl+Alt+T'), 'editor')).toBe('fmt-task')
    const outra = resolveBindings({ 'fmt-h2': 'Ctrl+Shift+9' })
    expect(actionForEvent(outra, usEvent('Ctrl+Shift+9'), 'editor')).toBe('fmt-h2')
    const zoomOutra = resolveBindings({ 'new-folder': 'Ctrl+Shift+=' })
    expect(actionForEvent(zoomOutra, usEvent('Ctrl+Shift+='), 'app')).toBe('new-folder')
    expect(actionForEvent(zoomOutra, ctrl({ key: '=', code: 'Equal' }), 'app')).toBe('zoom-in')
  })
})

describe('apoio ao editor', () => {
  it('teclas órfãs: o padrão (e os aliases) de ações do editor que mudaram', () => {
    expect([...orphanEditorKeys(resolveBindings({}))]).toEqual([])
    expect([...orphanEditorKeys(resolveBindings({ 'fmt-h2': 'Ctrl+Shift+H' }))]).toEqual(['Ctrl+Alt+2'])
    expect([...orphanEditorKeys(resolveBindings({ 'fmt-task': null }))].sort()).toEqual(['Ctrl+Shift+9', 'Ctrl+Shift+L'])
    // Tecla órfã que outra ação do editor passou a usar não é órfã.
    expect([...orphanEditorKeys(resolveBindings({ 'fmt-h2': 'Ctrl+Shift+H', 'fmt-h3': 'Ctrl+Alt+2', 'fmt-h1': 'Ctrl+Alt+3' }))]).toEqual(['Ctrl+Alt+1'])
    // Ações do App não têm atalho nativo no editor: nunca deixam tecla órfã.
    expect([...orphanEditorKeys(resolveBindings({ 'new-note': null }))]).toEqual([])
  })

  it('leituras da tecla: a principal, sem Shift (letras) e pela posição/keyCode', () => {
    expect(keyReadings(usEvent('Ctrl+Shift+I'))).toEqual(['Ctrl+Shift+I', 'Ctrl+I'])
    expect(keyReadings({ key: '[', code: 'BracketRight', keyCode: 221, ctrlKey: true })).toEqual(['Ctrl+[', 'Ctrl+]'])
    // Com Ctrl+Alt o prosemirror-keymap não usa o keyCode
    expect(keyReadings({ key: '²', code: 'Digit2', keyCode: 50, ctrlKey: true, altKey: true })).toEqual(['Ctrl+Alt+2'])
    expect(keyReadings({ key: 'Shift', code: 'ShiftLeft', shiftKey: true })).toEqual([])
  })
})
