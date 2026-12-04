import { describe, it, expect } from 'vitest'
import { ACTIONS, FIXED_SHORTCUTS, SHORTCUT_GROUPS, resolveBindings } from '../src/atalhos.js'
import {
  globalActionFor,
  editorActionFromOutside,
  withShortcut,
  recordShortcut,
  restoreConflict,
  heldModifiers,
  shortcutSections,
  fixedSections,
  KEY_PROBLEMS,
} from '../src/atalhosApp.js'

// Eventos como o Chromium manda no Windows. altGr: Ctrl+Alt num teclado ABNT2, onde o event.key
// vira o caractere do AltGr e getModifierState('AltGraph') é true.
const ev = (o) => ({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, getModifierState: () => false, ...o })
const altGr = (key, code) => ev({ key, code, ctrlKey: true, altKey: true, getModifierState: (m) => m === 'AltGraph' })

const padrao = resolveBindings({})

describe('globalActionFor (atalhos do App)', () => {
  it('acha as ações do App pelas teclas padrão', () => {
    expect(globalActionFor(padrao, ev({ key: 'n', code: 'KeyN', ctrlKey: true }))).toBe('new-note')
    expect(globalActionFor(padrao, ev({ key: 'N', code: 'KeyN', ctrlKey: true, shiftKey: true }))).toBe('new-folder')
    expect(globalActionFor(padrao, ev({ key: ',', code: 'Comma', ctrlKey: true }))).toBe('open-settings')
    expect(globalActionFor(padrao, ev({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }))).toBe('hist-back')
    expect(globalActionFor(padrao, ev({ key: 'PageDown', code: 'PageDown', ctrlKey: true }))).toBe('next-note')
  })

  it('não pega teclas do editor nem teclas sem ação', () => {
    expect(globalActionFor(padrao, ev({ key: '2', code: 'Digit2', ctrlKey: true, altKey: true }))).toBe(null) // fmt-h2 é do editor
    expect(globalActionFor(padrao, ev({ key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true }))).toBe(null) // fmt-task é do editor
    expect(globalActionFor(padrao, ev({ key: 'q', code: 'KeyQ', ctrlKey: true }))).toBe(null)
    expect(globalActionFor(padrao, ev({ key: 'a', code: 'KeyA' }))).toBe(null)
  })

  it('AltGr (ABNT2): Ctrl+Alt+P ainda é Imprimir; tecla sem ação devolve null', () => {
    expect(globalActionFor(padrao, altGr('π', 'KeyP'))).toBe('print-note')
    expect(globalActionFor(padrao, altGr('²', 'Digit2'))).toBe(null)
    expect(globalActionFor(padrao, altGr('€', 'KeyE'))).toBe(null)
  })

  it('com uma janela aberta por cima, nada roda', () => {
    expect(globalActionFor(padrao, ev({ key: 'n', code: 'KeyN', ctrlKey: true }), { blocked: true })).toBe(null)
    expect(globalActionFor(padrao, ev({ key: 'p', code: 'KeyP', ctrlKey: true }), { blocked: true })).toBe(null)
  })

  it('com a paleta aberta, só Ctrl+P e Ctrl+Shift+P', () => {
    const paleta = { paletteOpen: true }
    expect(globalActionFor(padrao, ev({ key: 'n', code: 'KeyN', ctrlKey: true }), paleta)).toBe(null)
    expect(globalActionFor(padrao, altGr('π', 'KeyP'), paleta)).toBe(null)
    expect(globalActionFor(padrao, ev({ key: 'p', code: 'KeyP', ctrlKey: true }), paleta)).toBe('quick-open')
    expect(globalActionFor(padrao, ev({ key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true }), paleta)).toBe('command-palette')
  })

  it('zoom: Ctrl+=, Ctrl++ (Shift), o + do teclado numérico e o - do ABNT2', () => {
    expect(globalActionFor(padrao, ev({ key: '=', code: 'Equal', ctrlKey: true }))).toBe('zoom-in')
    expect(globalActionFor(padrao, ev({ key: '+', code: 'Equal', ctrlKey: true, shiftKey: true }))).toBe('zoom-in')
    expect(globalActionFor(padrao, ev({ key: '+', code: 'NumpadAdd', ctrlKey: true }))).toBe('zoom-in')
    expect(globalActionFor(padrao, ev({ key: '-', code: 'NumpadSubtract', ctrlKey: true }))).toBe('zoom-out')
    expect(globalActionFor(padrao, ev({ key: '-', code: 'Minus', ctrlKey: true }))).toBe('zoom-out')
    expect(globalActionFor(padrao, ev({ key: '0', code: 'Digit0', ctrlKey: true }))).toBe('zoom-reset')
  })

  it('atalho trocado: a tecla nova vale e a antiga deixa de valer, sem recriar nada', () => {
    const b = resolveBindings({ 'zoom-in': 'Ctrl+Alt+Z', 'new-note': null })
    expect(globalActionFor(b, ev({ key: 'z', code: 'KeyZ', ctrlKey: true, altKey: true }))).toBe('zoom-in')
    expect(globalActionFor(b, ev({ key: '=', code: 'Equal', ctrlKey: true }))).toBe(null)
    expect(globalActionFor(b, ev({ key: '+', code: 'Equal', ctrlKey: true, shiftKey: true }))).toBe(null) // o alias some junto
    expect(globalActionFor(b, ev({ key: 'n', code: 'KeyN', ctrlKey: true }))).toBe(null)
  })

  it('ABNT2: Ctrl+] é recuo (editor), não a barra de pastas; Ctrl+\\ continua sendo a barra', () => {
    // No ABNT2 a tecla "]" fica no code Backslash e a "\" no IntlBackslash.
    expect(globalActionFor(padrao, ev({ key: ']', code: 'Backslash', ctrlKey: true }))).toBe(null)
    expect(globalActionFor(padrao, ev({ key: '\\', code: 'IntlBackslash', ctrlKey: true }))).toBe('toggle-sidebar')
  })

  it('evento de composição (IME) não dispara nada', () => {
    expect(globalActionFor(padrao, ev({ key: 'n', code: 'KeyN', ctrlKey: true, isComposing: true }))).toBe(null)
  })
})

describe('editorActionFromOutside (lista de verificação com o foco na lista)', () => {
  const ctrlShiftL = ev({ key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true })

  it('Ctrl+Shift+L com o foco fora do editor e nota editável', () => {
    expect(editorActionFromOutside(padrao, ctrlShiftL, { focus: 'fora', canEdit: true })).toBe('fmt-task')
  })

  it('não age dentro do editor (o próprio editor trata), em campos, sem nota editável ou com janela aberta', () => {
    expect(editorActionFromOutside(padrao, ctrlShiftL, { focus: 'editor', canEdit: true })).toBe(null)
    expect(editorActionFromOutside(padrao, ctrlShiftL, { focus: 'campo', canEdit: true })).toBe(null)
    expect(editorActionFromOutside(padrao, ctrlShiftL, { focus: 'fora', canEdit: false })).toBe(null)
    expect(editorActionFromOutside(padrao, ctrlShiftL, { focus: 'fora', canEdit: true, blocked: true })).toBe(null)
  })

  it('outras ações do editor não valem fora dele (Ctrl+B na busca não pode pôr negrito na nota)', () => {
    expect(editorActionFromOutside(padrao, ev({ key: 'b', code: 'KeyB', ctrlKey: true }), { focus: 'fora', canEdit: true })).toBe(null)
    expect(editorActionFromOutside(padrao, ev({ key: 'ArrowUp', code: 'ArrowUp', altKey: true }), { focus: 'fora', canEdit: true })).toBe(null)
  })

  it('segue a tecla escolhida pelo usuário', () => {
    const b = resolveBindings({ 'fmt-task': 'Ctrl+Alt+T' })
    expect(editorActionFromOutside(b, ctrlShiftL, { focus: 'fora', canEdit: true })).toBe(null)
    expect(editorActionFromOutside(b, ev({ key: 't', code: 'KeyT', ctrlKey: true, altKey: true }), { focus: 'fora', canEdit: true })).toBe('fmt-task')
  })
})

describe('withShortcut (dicas dos botões)', () => {
  it('mostra a tecla em vigor e some quando não há atalho', () => {
    expect(withShortcut('Nova nota', 'Ctrl+N')).toBe('Nova nota (Ctrl+N)')
    expect(withShortcut('Mover', 'Alt+ArrowUp')).toBe('Mover (Alt+↑)')
    expect(withShortcut('Nova nota', null)).toBe('Nova nota')
  })
})

describe('recordShortcut (gravar tecla nas Configurações)', () => {
  const rec = (o, b = padrao, id = 'fmt-h2') => recordShortcut(b, id, ev(o))

  it('Esc cancela, Tab sai do campo, Backspace/Delete deixam sem atalho', () => {
    expect(rec({ key: 'Escape', code: 'Escape' }).kind).toBe('cancel')
    expect(rec({ key: 'Tab', code: 'Tab' })).toEqual({ kind: 'cancel', letFocusMove: true })
    expect(rec({ key: 'Tab', code: 'Tab', shiftKey: true }).kind).toBe('cancel')
    expect(rec({ key: 'Backspace', code: 'Backspace' }).kind).toBe('remove')
    expect(rec({ key: 'Delete', code: 'Delete' }).kind).toBe('remove')
  })

  it('só modificador: continua esperando', () => {
    expect(rec({ key: 'Control', code: 'ControlLeft', ctrlKey: true }).kind).toBe('wait')
    expect(rec({ key: 'Shift', code: 'ShiftLeft', ctrlKey: true, shiftKey: true }).kind).toBe('wait')
    expect(rec({ key: 'AltGraph', code: 'AltRight', ctrlKey: true, altKey: true }).kind).toBe('wait')
    expect(heldModifiers(ev({ ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+')
  })

  it('teclas recusadas, com a mensagem em português', () => {
    expect(rec({ key: 'a', code: 'KeyA' })).toMatchObject({ kind: 'invalid', message: KEY_PROBLEMS['sem-modificador'] })
    expect(rec({ key: 'A', code: 'KeyA', shiftKey: true })).toMatchObject({ kind: 'invalid', message: KEY_PROBLEMS['sem-modificador'] })
    expect(rec({ key: 'c', code: 'KeyC', ctrlKey: true })).toMatchObject({ kind: 'invalid', message: KEY_PROBLEMS.reservada })
    expect(rec({ key: 'Dead', code: 'BracketLeft', ctrlKey: true })).toMatchObject({ kind: 'invalid', message: KEY_PROBLEMS.invalida })
    for (const m of Object.values(KEY_PROBLEMS)) expect(m).toMatch(/[a-zà-ú]/)
  })

  it('atalho fixo (múltiplos cursores) não pode ser usado', () => {
    const r = rec({ key: 'd', code: 'KeyD', ctrlKey: true })
    expect(r.kind).toBe('invalid')
    expect(r.message).toContain('Ctrl+D')
  })

  it('tecla livre grava; a mesma tecla não muda nada; tecla de outra ação é conflito', () => {
    expect(rec({ key: 'H', code: 'KeyH', ctrlKey: true, shiftKey: true })).toEqual({ kind: 'set', key: 'Ctrl+Shift+H' })
    expect(rec({ key: '²', code: 'Digit2', ctrlKey: true, altKey: true }).kind).toBe('same') // AltGr: lido pelo event.code
    expect(rec({ key: 'n', code: 'KeyN', ctrlKey: true })).toEqual({
      kind: 'conflict',
      key: 'Ctrl+N',
      conflict: { type: 'action', id: 'new-note', label: 'Nova nota' },
    })
  })
})

describe('restoreConflict (Restaurar uma ação)', () => {
  it('avisa quando outra ação ficou com a tecla padrão', () => {
    // fmt-h2 foi para Ctrl+N (e Nova nota ficou sem atalho); depois Nova nota é restaurada.
    const b = resolveBindings({ 'fmt-h2': 'Ctrl+N', 'new-note': null })
    expect(restoreConflict(b, 'new-note')).toEqual({ type: 'action', id: 'fmt-h2', label: 'Formatar como Cabeçalho' })
    expect(restoreConflict(b, 'fmt-h2')).toBe(null) // Ctrl+Alt+2 está livre
    expect(restoreConflict(padrao, 'fmt-h2')).toBe(null) // já está no padrão
  })
})

describe('shortcutSections e fixedSections (lista da aba Atalhos)', () => {
  it('todos os grupos, na ordem, com todas as ações', () => {
    const s = shortcutSections(padrao)
    expect(s.map((x) => x.group)).toEqual(SHORTCUT_GROUPS)
    expect(s.flatMap((x) => x.items).length).toBe(ACTIONS.length)
    expect(s.flatMap((x) => x.items).every((i) => !i.changed)).toBe(true)
  })

  it('busca sem acento nem maiúsculas, por nome, grupo ou tecla', () => {
    const ids = (q, b = padrao) => shortcutSections(b, q).flatMap((x) => x.items.map((i) => i.id))
    expect(ids('cabecalho')).toContain('fmt-h2')
    expect(ids('CABEÇALHO')).toContain('fmt-h2')
    expect(ids('ctrl+alt+2')).toEqual(['fmt-h2'])
    expect(ids('ctrl alt 2')).toEqual(['fmt-h2'])
    expect(ids('zoom do editor')).toEqual(['zoom-in', 'zoom-out', 'zoom-reset'])
    expect(ids('busca e zoom')).toHaveLength(6) // o nome do grupo traz o grupo inteiro
    expect(ids('ctrl+shift+=')).toEqual(['zoom-in']) // pelo alias
    expect(ids('nada disso')).toEqual([])
  })

  it('marca o que foi alterado; o alias some quando a ação muda', () => {
    const b = resolveBindings({ 'zoom-in': 'Ctrl+Alt+Z' })
    const zoom = shortcutSections(b).flatMap((x) => x.items).find((i) => i.id === 'zoom-in')
    expect(zoom).toMatchObject({ key: 'Ctrl+Alt+Z', changed: true, aliases: [] })
    const padraoZoom = shortcutSections(padrao).flatMap((x) => x.items).find((i) => i.id === 'zoom-in')
    expect(padraoZoom.aliases).toEqual(['Ctrl+Shift+='])
  })

  it('atalhos fixos agrupados e filtrados', () => {
    const f = fixedSections()
    expect(f.flatMap((g) => g.items).length).toBe(FIXED_SHORTCUTS.length)
    expect(f[0].group).toBe('Múltiplos cursores')
    expect(fixedSections('colar').flatMap((g) => g.items.map((i) => i.keys))).toEqual(['Ctrl+V', 'Ctrl+Shift+V'])
  })
})
