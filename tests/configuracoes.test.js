// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACCENT_OPTIONS,
  DEFAULT_SETTINGS,
  FONT_OPTIONS,
  FONT_SIZE_RANGE,
  SETTINGS_STORAGE_KEY,
  accentVars,
  applyAppearance,
  loadSettings,
  normalizeAppearance,
  normalizeSettings,
  parseColor,
  saveSettings,
} from '../src/configuracoes.js'
import { useSettings } from '../src/useConfiguracoes.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const memoria = (inicial = {}) => {
  const dados = { ...inicial }
  return {
    getItem: (k) => (k in dados ? dados[k] : null),
    setItem: (k, v) => {
      dados[k] = String(v)
    },
    dados,
  }
}

describe('DEFAULT_SETTINGS (o visual de hoje)', () => {
  it('usa a chave, a versão e a faixa do contrato', () => {
    expect(SETTINGS_STORAGE_KEY).toBe('configuracoes')
    expect(DEFAULT_SETTINGS.version).toBe(1)
    expect(FONT_SIZE_RANGE).toEqual({ min: 12, max: 24 })
    expect(DEFAULT_SETTINGS.shortcuts).toEqual({})
  })

  it('tem a aparência de hoje', () => {
    expect(DEFAULT_SETTINGS.appearance).toEqual({
      theme: 'auto',
      accent: 'amarelo',
      accentColor: '#0a6cdc',
      fontFamily: 'inter',
      fontSize: 14,
      lineSpacing: 'normal',
      textWidth: 'total',
      firstLineAsTitle: true,
      showPreview: true,
      showNoteDate: true,
      fileFont: 'igual',
    })
  })

  it('produz exatamente os valores que o CSS tinha fixos antes', () => {
    const root = document.createElement('html')
    applyAppearance(DEFAULT_SETTINGS.appearance, root)
    // o mesmo font-family do body antes das Configurações
    expect(root.style.getPropertyValue('--editor-font')).toBe("'Inter Variable', 'Segoe UI', system-ui, sans-serif")
    expect(root.style.getPropertyValue('--editor-font-size')).toBe('14px')
    expect(root.style.getPropertyValue('--editor-line-height')).toBe('1.45')
    expect(root.style.getPropertyValue('--editor-max-width')).toBe('none')
    expect(root.dataset.accent).toBe('amarelo')
    expect(root.dataset.firstLine).toBe('title')
    expect(root.dataset.preview).toBe('on')
    expect(root.dataset.noteDate).toBe('on')
  })

  it('as variáveis de :root do CSS têm o mesmo padrão', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'styles.css'), 'utf8')
    const raiz = css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)'))
    expect(raiz).toContain(`--editor-font: ${FONT_OPTIONS[0].css};`)
    expect(raiz).toContain('--editor-font-size: 14px;')
    expect(raiz).toContain('--editor-line-height: 1.45;')
    expect(raiz).toContain('--editor-max-width: none;')
  })

  it('é imutável: ninguém altera o padrão sem querer', () => {
    expect(Object.isFrozen(DEFAULT_SETTINGS)).toBe(true)
    expect(Object.isFrozen(DEFAULT_SETTINGS.appearance)).toBe(true)
    expect(normalizeSettings(null).appearance).not.toBe(DEFAULT_SETTINGS.appearance)
  })
})

describe('FONT_OPTIONS e ACCENT_OPTIONS', () => {
  it('não repetem id', () => {
    const ids = (lista) => lista.map((o) => o.id)
    expect(new Set(ids(FONT_OPTIONS)).size).toBe(FONT_OPTIONS.length)
    expect(new Set(ids(ACCENT_OPTIONS)).size).toBe(ACCENT_OPTIONS.length)
  })

  it('têm as opções pedidas, cada fonte com reserva', () => {
    expect(FONT_OPTIONS.map((f) => f.label)).toEqual([
      'Inter', 'Segoe UI', 'Calibri', 'Arial', 'Verdana', 'Georgia', 'Cambria', 'Times New Roman', 'Consolas', 'Cascadia Mono',
    ])
    for (const f of FONT_OPTIONS) expect(f.css.split(',').length).toBeGreaterThanOrEqual(2)
    expect(ACCENT_OPTIONS.map((a) => a.id)).toEqual(['amarelo', 'azul', 'verde', 'rosa', 'roxo', 'laranja'])
    for (const a of ACCENT_OPTIONS) expect(a.swatch).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('o padrão (Inter, amarelo) é o primeiro de cada lista', () => {
    expect(FONT_OPTIONS[0].id).toBe(DEFAULT_SETTINGS.appearance.fontFamily)
    expect(ACCENT_OPTIONS[0].id).toBe(DEFAULT_SETTINGS.appearance.accent)
  })
})

describe('cores de destaque no CSS', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'styles.css'), 'utf8')
  const luz = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contraste = (a, b) => {
    const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }
  const regras = (trecho) =>
    [...trecho.matchAll(/html\[data-accent='(\w+)'\]\s*\{([^}]*)\}/g)].map(([, id, corpo]) => ({
      id,
      accent: corpo.match(/--accent:\s*(#[0-9a-f]{6})/i)?.[1],
      soft: corpo.match(/--accent-soft:\s*([^;]+);/)?.[1],
      texto: corpo.match(/--accent-text:\s*(#[0-9a-f]{6})/i)?.[1],
    }))
  const iDark = css.indexOf('@media (prefers-color-scheme: dark)', css.indexOf("html[data-accent='azul']"))
  const claro = regras(css.slice(css.indexOf("html[data-accent='azul']"), iDark))
  const escuro = regras(css.slice(iDark))
  const outras = ACCENT_OPTIONS.filter((a) => a.id !== 'amarelo').map((a) => a.id)

  it('cada cor (menos o amarelo, que é o padrão) existe nos dois temas', () => {
    expect(claro.map((r) => r.id)).toEqual(outras)
    expect(escuro.map((r) => r.id)).toEqual(outras)
    for (const r of [...claro, ...escuro]) {
      expect(r.accent, r.id).toBeTruthy()
      expect(r.soft, r.id).toMatch(/^rgba\(/)
      expect(r.texto, r.id).toBeTruthy()
    }
  })

  it('o texto sobre o destaque tem contraste de pelo menos 4,5:1', () => {
    for (const r of [...claro, ...escuro]) expect(contraste(r.accent, r.texto), r.id).toBeGreaterThanOrEqual(4.5)
  })

  it('o círculo de escolha é a cor do tema claro', () => {
    for (const r of claro) expect(ACCENT_OPTIONS.find((a) => a.id === r.id).swatch.toLowerCase(), r.id).toBe(r.accent.toLowerCase())
  })
})

describe('normalizeSettings', () => {
  it('lixo e nulo viram o padrão', () => {
    for (const lixo of [null, undefined, 42, 'texto', true, [], [1, 2], () => {}, NaN]) {
      expect(normalizeSettings(lixo)).toEqual(DEFAULT_SETTINGS)
    }
  })

  it('completa o que falta e mantém o que é válido', () => {
    const s = normalizeSettings({ appearance: { accent: 'azul', fontSize: 18 } })
    expect(s.appearance).toEqual({ ...DEFAULT_SETTINGS.appearance, accent: 'azul', fontSize: 18 })
    expect(s.shortcuts).toEqual({})
    expect(s.version).toBe(1)
  })

  it('aparência com tipo errado ou fora do formato volta ao padrão', () => {
    for (const a of ['x', 7, [], null, { theme: 5 }]) {
      expect(normalizeSettings({ appearance: a }).appearance).toEqual(DEFAULT_SETTINGS.appearance)
    }
    const s = normalizeSettings({
      appearance: { firstLineAsTitle: 'sim', showPreview: 0, showNoteDate: null, fontSize: '20', theme: 3, accent: {} },
    })
    expect(s.appearance).toEqual(DEFAULT_SETTINGS.appearance)
  })

  it('limita o tamanho a 12–24, inteiro', () => {
    const tamanho = (fontSize) => normalizeSettings({ appearance: { fontSize } }).appearance.fontSize
    expect(tamanho(12)).toBe(12)
    expect(tamanho(24)).toBe(24)
    expect(tamanho(11)).toBe(12)
    expect(tamanho(-50)).toBe(12)
    expect(tamanho(25)).toBe(24)
    expect(tamanho(9999)).toBe(24)
    expect(tamanho(16.4)).toBe(16)
    expect(tamanho(16.6)).toBe(17)
    expect(tamanho(NaN)).toBe(14)
    expect(tamanho(Infinity)).toBe(14)
    expect(tamanho(-Infinity)).toBe(14)
    expect(tamanho(undefined)).toBe(14)
  })

  it('id desconhecido volta ao padrão, id conhecido fica', () => {
    const a = normalizeSettings({
      appearance: { theme: 'roxo', accent: 'cinza', fontFamily: 'comic', lineSpacing: 'enorme', textWidth: 'gigante', fileFont: 'serifa' },
    }).appearance
    expect(a).toEqual(DEFAULT_SETTINGS.appearance)
    const b = normalizeSettings({
      appearance: { theme: 'escuro', accent: 'roxo', fontFamily: 'georgia', lineSpacing: 'amplo', textWidth: 'estreita', fileFont: 'monoespacada' },
    }).appearance
    expect(b).toMatchObject({ theme: 'escuro', accent: 'roxo', fontFamily: 'georgia', lineSpacing: 'amplo', textWidth: 'estreita', fileFont: 'monoespacada' })
  })

  it('ids herdados do Object (toString, __proto__) não passam por id válido', () => {
    const a = normalizeSettings({ appearance: { theme: 'toString', accent: '__proto__', fontFamily: 'constructor' } }).appearance
    expect(a).toEqual(DEFAULT_SETTINGS.appearance)
  })

  it('atalhos: só mantém string | null, sem validar a tecla (isso é da frente A)', () => {
    const s = normalizeSettings({
      shortcuts: { a: 'Ctrl+Alt+1', b: null, c: 5, d: undefined, e: {}, f: ['x'], g: true, h: 'tecla-inventada', i: '' },
    })
    expect(s.shortcuts).toEqual({ a: 'Ctrl+Alt+1', b: null, h: 'tecla-inventada', i: '' })
    for (const lixo of ['x', 3, [], ['a'], null]) expect(normalizeSettings({ shortcuts: lixo }).shortcuts).toEqual({})
  })

  it('atalho __proto__ vindo do JSON não contamina nada', () => {
    const s = normalizeSettings(JSON.parse('{"shortcuts":{"__proto__":"Ctrl+X","ok":"Ctrl+Y"}}'))
    expect(s.shortcuts).toEqual({ ok: 'Ctrl+Y' })
    expect(Object.getPrototypeOf(s.shortcuts)).toBe(Object.prototype)
    expect({}.x).toBeUndefined()
  })

  it('não altera o que recebeu e devolve cópias novas', () => {
    const entrada = { appearance: { fontSize: 99 }, shortcuts: { a: 'F2' } }
    const copia = JSON.parse(JSON.stringify(entrada))
    const s = normalizeSettings(entrada)
    expect(entrada).toEqual(copia)
    expect(s.shortcuts).not.toBe(entrada.shortcuts)
  })

  it('é idempotente', () => {
    const uma = normalizeSettings({ appearance: { fontSize: 99, accent: 'verde' }, shortcuts: { a: null } })
    expect(normalizeSettings(uma)).toEqual(uma)
  })

  it('normalizeAppearance usa o fallback para o que é inválido', () => {
    const atual = { ...DEFAULT_SETTINGS.appearance, accent: 'azul', fontSize: 20 }
    expect(normalizeAppearance({ accent: 'cinza', fontSize: 'x', theme: 'escuro' }, atual)).toEqual({ ...atual, theme: 'escuro' })
  })
})

describe('saveSettings e loadSettings', () => {
  it('ida e volta', () => {
    const storage = memoria()
    const s = normalizeSettings({
      appearance: { theme: 'escuro', accent: 'rosa', fontFamily: 'cambria', fontSize: 19, lineSpacing: 'amplo', textWidth: 'media', firstLineAsTitle: false, showPreview: false, showNoteDate: false, fileFont: 'monoespacada' },
      shortcuts: { 'formatar-titulo': 'Ctrl+Alt+1', 'apagar-linha': null },
    })
    saveSettings(storage, s)
    expect(Object.keys(storage.dados)).toEqual(['configuracoes'])
    expect(loadSettings(storage)).toEqual(s)
  })

  it('sem nada guardado, devolve o padrão', () => {
    expect(loadSettings(memoria())).toEqual(DEFAULT_SETTINGS)
  })

  it('JSON quebrado, vazio ou de outra forma devolve o padrão', () => {
    for (const bruto of ['{quebrado', '', 'null', '123', '"texto"', '[]', '{"appearance":"x"}']) {
      expect(loadSettings(memoria({ configuracoes: bruto }))).toEqual(DEFAULT_SETTINGS)
    }
  })

  it('JSON válido com campos ruins é corrigido ao ler', () => {
    const s = loadSettings(memoria({ configuracoes: JSON.stringify({ appearance: { fontSize: 100, accent: 'azul' } }) }))
    expect(s.appearance.fontSize).toBe(24)
    expect(s.appearance.accent).toBe('azul')
  })

  it('storage que lança ao ler ou ao gravar não derruba o app', () => {
    const quebrado = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('cheio')
      },
    }
    expect(loadSettings(quebrado)).toEqual(DEFAULT_SETTINGS)
    expect(() => saveSettings(quebrado, DEFAULT_SETTINGS)).not.toThrow()
  })

  it('não grava lixo mesmo se receber configurações ruins', () => {
    const storage = memoria()
    saveSettings(storage, { appearance: { fontSize: 500 }, shortcuts: { a: 3 } })
    expect(JSON.parse(storage.dados.configuracoes).appearance.fontSize).toBe(24)
    expect(JSON.parse(storage.dados.configuracoes).shortcuts).toEqual({})
  })
})

describe('applyAppearance', () => {
  let root
  beforeEach(() => {
    root = document.createElement('html')
    delete window.notesApi
  })
  afterEach(() => {
    delete window.notesApi
  })
  const com = (patch) => ({ ...DEFAULT_SETTINGS.appearance, ...patch })

  it('aplica variáveis e atributos de cada opção', () => {
    applyAppearance(
      com({ fontFamily: 'georgia', fontSize: 18, lineSpacing: 'amplo', textWidth: 'estreita', accent: 'azul', theme: 'escuro', firstLineAsTitle: false, showPreview: false, showNoteDate: false, fileFont: 'monoespacada' }),
      root,
    )
    expect(root.style.getPropertyValue('--editor-font')).toBe("Georgia, 'Times New Roman', serif")
    expect(root.style.getPropertyValue('--editor-font-size')).toBe('18px')
    expect(root.style.getPropertyValue('--editor-line-height')).toBe('1.7')
    expect(root.style.getPropertyValue('--editor-max-width')).toBe('560px')
    expect(root.getAttribute('data-theme')).toBe('escuro')
    expect(root.getAttribute('data-accent')).toBe('azul')
    expect(root.getAttribute('data-first-line')).toBe('plain')
    expect(root.getAttribute('data-preview')).toBe('off')
    expect(root.getAttribute('data-note-date')).toBe('off')
    expect(root.getAttribute('data-file-font')).toBe('monoespacada')
  })

  it('espaçamento e largura têm os valores combinados', () => {
    const linha = (lineSpacing) => (applyAppearance(com({ lineSpacing }), root), root.style.getPropertyValue('--editor-line-height'))
    expect([linha('compacto'), linha('normal'), linha('amplo')]).toEqual(['1.3', '1.45', '1.7'])
    const largura = (textWidth) => (applyAppearance(com({ textWidth }), root), root.style.getPropertyValue('--editor-max-width'))
    expect([largura('estreita'), largura('media'), largura('larga'), largura('total')]).toEqual(['560px', '720px', '900px', 'none'])
  })

  it('cada fonte aplica o seu css; o tamanho vai de 12 a 24', () => {
    for (const f of FONT_OPTIONS) {
      applyAppearance(com({ fontFamily: f.id }), root)
      expect(root.style.getPropertyValue('--editor-font')).toBe(f.css)
    }
    applyAppearance(com({ fontSize: 12 }), root)
    expect(root.style.getPropertyValue('--editor-font-size')).toBe('12px')
    applyAppearance(com({ fontSize: 24 }), root)
    expect(root.style.getPropertyValue('--editor-font-size')).toBe('24px')
  })

  it('valores inválidos viram o padrão em vez de quebrar a página', () => {
    applyAppearance({ fontSize: 'enorme', accent: 'x' }, root)
    expect(root.style.getPropertyValue('--editor-font-size')).toBe('14px')
    expect(root.dataset.accent).toBe('amarelo')
    expect(() => applyAppearance(null, root)).not.toThrow()
  })

  it('é idempotente: repetir não mexe no elemento', () => {
    applyAppearance(com({ accent: 'verde' }), root)
    const mudancas = []
    const obs = new MutationObserver((lista) => mudancas.push(...lista))
    obs.observe(root, { attributes: true })
    applyAppearance(com({ accent: 'verde' }), root)
    applyAppearance({ ...com({ accent: 'verde' }) }, root)
    expect(obs.takeRecords()).toEqual([])
    expect(mudancas).toEqual([])
    obs.disconnect()
  })

  it('chama setTheme só quando o tema muda', () => {
    const setTheme = vi.fn(async () => {})
    window.notesApi = { setTheme }
    applyAppearance(com({ theme: 'auto' }), root)
    expect(setTheme.mock.calls).toEqual([['auto']])
    applyAppearance(com({ theme: 'auto', accent: 'azul' }), root) // outra opção: o tema não mudou
    applyAppearance(com({ theme: 'auto', accent: 'azul' }), root)
    expect(setTheme).toHaveBeenCalledTimes(1)
    applyAppearance(com({ theme: 'escuro' }), root)
    expect(setTheme).toHaveBeenCalledTimes(2)
    expect(setTheme).toHaveBeenLastCalledWith('escuro')
    applyAppearance(com({ theme: 'escuro', fontSize: 20 }), root)
    expect(setTheme).toHaveBeenCalledTimes(2)
    applyAppearance(com({ theme: 'auto' }), root)
    expect(setTheme).toHaveBeenLastCalledWith('auto')
    expect(setTheme).toHaveBeenCalledTimes(3)
  })

  it('sem window.notesApi.setTheme (navegador) nada quebra e as variáveis valem', () => {
    expect(() => applyAppearance(com({ theme: 'escuro', accent: 'rosa' }), root)).not.toThrow()
    expect(root.dataset.accent).toBe('rosa')
    window.notesApi = {} // fallback antigo, sem setTheme
    expect(() => applyAppearance(com({ theme: 'claro' }), root)).not.toThrow()
  })

  it('setTheme que lança ou rejeita não quebra; se lançou, tenta de novo na próxima', () => {
    const lanca = vi.fn(() => {
      throw new Error('sem ponte')
    })
    window.notesApi = { setTheme: lanca }
    expect(() => applyAppearance(com({ theme: 'escuro' }), root)).not.toThrow()
    expect(root.dataset.theme).toBe('escuro')
    window.notesApi = { setTheme: vi.fn(() => Promise.reject(new Error('x'))) }
    expect(() => applyAppearance(com({ theme: 'escuro' }), root)).not.toThrow()
    expect(window.notesApi.setTheme).toHaveBeenCalledTimes(1) // o anterior lançou: não foi contado como enviado
  })
})

describe('useSettings', () => {
  let container
  let reactRoot

  function mountHook(options) {
    let api
    function Harness() {
      api = useSettings(options)
      return null
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    reactRoot = createRoot(container)
    act(() => {
      reactRoot.render(React.createElement(Harness))
    })
    return () => api
  }

  beforeEach(() => {
    localStorage.clear()
    delete window.notesApi
  })

  afterEach(() => {
    if (reactRoot) {
      act(() => reactRoot.unmount())
      reactRoot = null
    }
    container?.remove()
    container = null
    localStorage.clear()
    delete window.notesApi
  })

  it('carrega do localStorage sem regravar na abertura e aplica no <html>', () => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ appearance: { accent: 'azul', fontSize: 18 } }))
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')
    const getApi = mountHook()
    expect(getApi().settings.appearance.accent).toBe('azul')
    expect(getApi().settings.appearance.fontSize).toBe(18)
    expect(document.documentElement.dataset.accent).toBe('azul')
    expect(document.documentElement.style.getPropertyValue('--editor-font-size')).toBe('18px')
    expect(setItemSpy).not.toHaveBeenCalled()
    setItemSpy.mockRestore()
  })

  it('updateAppearance grava no localStorage, aplica na página e ignora campo inválido mantendo o anterior', () => {
    const getApi = mountHook()
    act(() => getApi().updateAppearance({ accent: 'verde', fontSize: 20, textWidth: 'estreita' }))
    expect(getApi().settings.appearance).toMatchObject({ accent: 'verde', fontSize: 20, textWidth: 'estreita' })
    expect(document.documentElement.dataset.accent).toBe('verde')
    expect(document.documentElement.style.getPropertyValue('--editor-max-width')).toBe('560px')
    expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY)).appearance.accent).toBe('verde')

    // Campo inválido não reseta para o padrão: mantém o valor atual
    act(() => getApi().updateAppearance({ accent: 'inexistente', fontSize: 'grande' }))
    expect(getApi().settings.appearance.accent).toBe('verde')
    expect(getApi().settings.appearance.fontSize).toBe(20)
  })

  it('setShortcut remove o override quando volta ao padrão informado por defaultKeyOf', () => {
    const padroes = { titulo: 'Ctrl+Alt+1', opcional: null }
    const getApi = mountHook({ defaultKeyOf: (id) => padroes[id] })

    act(() => getApi().setShortcut('titulo', 'Ctrl+Shift+1'))
    expect(getApi().settings.shortcuts).toEqual({ titulo: 'Ctrl+Shift+1' })

    // Voltar para o padrão faz o override sumir
    act(() => getApi().setShortcut('titulo', 'Ctrl+Alt+1'))
    expect(getApi().settings.shortcuts).toEqual({})

    // Desativar ação com padrão não nulo cria override null
    act(() => getApi().setShortcut('titulo', null))
    expect(getApi().settings.shortcuts).toEqual({ titulo: null })

    // Ação cujo padrão já é null: atribuir e depois voltar para null remove override
    act(() => getApi().setShortcut('opcional', 'F8'))
    expect(getApi().settings.shortcuts).toEqual({ titulo: null, opcional: 'F8' })
    act(() => getApi().setShortcut('opcional', null))
    expect(getApi().settings.shortcuts).toEqual({ titulo: null })

    // Entradas inválidas ou __proto__ são ignoradas
    act(() => {
      getApi().setShortcut('__proto__', 'Ctrl+X')
      getApi().setShortcut('', 'Ctrl+X')
      getApi().setShortcut('titulo', 123)
    })
    expect(getApi().settings.shortcuts).toEqual({ titulo: null })
  })

  it('sem defaultKeyOf (ou com options=null), nenhum override é descartado', () => {
    const getApi = mountHook(null)
    act(() => {
      getApi().setShortcut('titulo', 'Ctrl+Alt+1')
      getApi().setShortcut('outro', null)
    })
    expect(getApi().settings.shortcuts).toEqual({ titulo: 'Ctrl+Alt+1', outro: null })
  })

  it('resetShortcut, resetShortcuts e resetAppearance funcionam e preservam a outra seção', () => {
    const getApi = mountHook()
    act(() => {
      getApi().updateAppearance({ accent: 'roxo', fontFamily: 'georgia', showPreview: false })
      getApi().setShortcut('a', 'Ctrl+1')
      getApi().setShortcut('b', null)
    })

    act(() => getApi().resetShortcut('a'))
    expect(getApi().settings.shortcuts).toEqual({ b: null })
    expect(getApi().settings.appearance.accent).toBe('roxo')

    act(() => getApi().resetShortcuts())
    expect(getApi().settings.shortcuts).toEqual({})
    expect(getApi().settings.appearance.accent).toBe('roxo')

    act(() => getApi().setShortcut('a', 'Ctrl+1'))
    act(() => getApi().resetAppearance())
    expect(getApi().settings.appearance).toEqual(DEFAULT_SETTINGS.appearance)
    expect(getApi().settings.shortcuts).toEqual({ a: 'Ctrl+1' })
    expect(document.documentElement.dataset.accent).toBe('amarelo')
  })
})


describe('cor de destaque própria (hexadecimal ou RGB)', () => {
  it('lê hexadecimal com ou sem #, em 3 ou 6 dígitos, maiúsculo ou minúsculo', () => {
    expect(parseColor('#1E90FF')).toBe('#1e90ff')
    expect(parseColor('1e90ff')).toBe('#1e90ff')
    expect(parseColor('  #19F  ')).toBe('#1199ff')
    expect(parseColor('fff')).toBe('#ffffff')
  })

  it('lê RGB nos formatos comuns', () => {
    expect(parseColor('rgb(30, 144, 255)')).toBe('#1e90ff')
    expect(parseColor('RGB(30,144,255)')).toBe('#1e90ff')
    expect(parseColor('rgb( 30 144 255 )')).toBe('#1e90ff')
    expect(parseColor('30, 144, 255')).toBe('#1e90ff')
    expect(parseColor('30 144 255')).toBe('#1e90ff')
    expect(parseColor('0,0,0')).toBe('#000000')
    expect(parseColor('255, 255, 255')).toBe('#ffffff')
  })

  it('recusa o que não é uma cor', () => {
    for (const ruim of ['', '   ', '#12', '#12345', '#1234567', '#gggggg', 'azul', 'rgb(1,2)', 'rgb(1,2,3,4)', 'rgb(256,0,0)', '300, 0, 0', 'rgb(-1,0,0)', 'rgb(1.5,2,3)', 'rgba(1,2,3,0.5)', '#11223344', null, undefined, 12, {}]) {
      expect(parseColor(ruim), String(ruim)).toBeNull()
    }
  })

  it('accentVars: a cor, 25% de opacidade para fundos e texto preto ou branco pelo maior contraste', () => {
    expect(accentVars('#1e90ff')).toEqual({ '--accent': '#1e90ff', '--accent-soft': 'rgba(30, 144, 255, 0.25)', '--accent-text': '#000000' })
    expect(accentVars('#ffffff')['--accent-text']).toBe('#000000')
    expect(accentVars('#000000')['--accent-text']).toBe('#ffffff')
    expect(accentVars('#7c4dcc')['--accent-text']).toBe('#ffffff')
    expect(accentVars('#ffcc00')['--accent-text']).toBe('#000000')
  })

  it('accentVars: o texto escolhido sempre tem contraste de pelo menos 4,5:1 com a cor (cores de teste espalhadas)', () => {
    const lum = (hex) => {
      const n = parseInt(hex.slice(1), 16)
      const c = (v) => ((v / 255) <= 0.03928 ? v / 255 / 12.92 : (((v / 255) + 0.055) / 1.055) ** 2.4)
      return 0.2126 * c((n >> 16) & 255) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255)
    }
    const razao = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
      const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
      const v = accentVars(hex)
      expect(razao(hex, v['--accent-text']), hex).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('normalizeSettings aceita "personalizada" e guarda a cor em #rrggbb; cor ruim volta à anterior', () => {
    const a = normalizeSettings({ appearance: { accent: 'personalizada', accentColor: 'rgb(30, 144, 255)' } }).appearance
    expect(a).toMatchObject({ accent: 'personalizada', accentColor: '#1e90ff' })
    const b = normalizeAppearance({ accentColor: 'não é cor' }, { ...DEFAULT_SETTINGS.appearance, accentColor: '#112233' })
    expect(b.accentColor).toBe('#112233')
    // configurações antigas (sem accentColor) continuam abrindo
    expect(normalizeSettings({ appearance: { accent: 'verde' } }).appearance.accentColor).toBe(DEFAULT_SETTINGS.appearance.accentColor)
  })

  it('applyAppearance põe as variáveis direto no <html> e as tira ao voltar para uma cor da lista', () => {
    const root = document.createElement('html')
    applyAppearance({ ...DEFAULT_SETTINGS.appearance, accent: 'personalizada', accentColor: '#1e90ff' }, root)
    expect(root.dataset.accent).toBe('personalizada')
    expect(root.style.getPropertyValue('--accent')).toBe('#1e90ff')
    expect(root.style.getPropertyValue('--accent-soft')).toBe('rgba(30, 144, 255, 0.25)')
    expect(root.style.getPropertyValue('--accent-text')).toBe('#000000')
    applyAppearance({ ...DEFAULT_SETTINGS.appearance, accent: 'personalizada', accentColor: '#7c4dcc' }, root)
    expect(root.style.getPropertyValue('--accent')).toBe('#7c4dcc')
    applyAppearance({ ...DEFAULT_SETTINGS.appearance, accent: 'verde', accentColor: '#7c4dcc' }, root)
    expect(root.dataset.accent).toBe('verde')
    for (const nome of ['--accent', '--accent-soft', '--accent-text']) expect(root.style.getPropertyValue(nome), nome).toBe('')
  })

  it('com uma cor da lista, a cor própria guardada não aparece no <html>', () => {
    const root = document.createElement('html')
    applyAppearance({ ...DEFAULT_SETTINGS.appearance, accent: 'azul', accentColor: '#ff0000' }, root)
    expect(root.style.getPropertyValue('--accent')).toBe('')
  })
})
