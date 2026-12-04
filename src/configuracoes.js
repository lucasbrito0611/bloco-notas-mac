// Configurações do app (v1.10.0): aparência + atalhos personalizados.
// JavaScript puro, sem React nem Electron: dá para testar com o Vitest. O contrato (tipos) está em configuracoes.d.ts.
//
// Quem desenha o que fica no CSS (styles.css). Aqui só se escolhe: applyAppearance() traduz a aparência em
// variáveis CSS e atributos data-* no <html>, como se fosse trocar uma "classe de tema" na web.

export const SETTINGS_STORAGE_KEY = 'configuracoes'

export const FONT_SIZE_RANGE = Object.freeze({ min: 12, max: 24 })

// Só fontes que já vêm no Windows ou que o app já embute (Inter). Cada uma com reservas, caso falte no computador.
export const FONT_OPTIONS = Object.freeze(
  [
    { id: 'inter', label: 'Inter', css: "'Inter Variable', 'Segoe UI', system-ui, sans-serif" }, // a de hoje
    { id: 'segoe', label: 'Segoe UI', css: "'Segoe UI', system-ui, sans-serif" },
    { id: 'calibri', label: 'Calibri', css: "Calibri, 'Segoe UI', sans-serif" },
    { id: 'arial', label: 'Arial', css: "Arial, Helvetica, sans-serif" },
    { id: 'verdana', label: 'Verdana', css: "Verdana, 'Segoe UI', sans-serif" },
    { id: 'georgia', label: 'Georgia', css: "Georgia, 'Times New Roman', serif" },
    { id: 'cambria', label: 'Cambria', css: "Cambria, Georgia, 'Times New Roman', serif" },
    { id: 'times', label: 'Times New Roman', css: "'Times New Roman', Times, serif" },
    { id: 'consolas', label: 'Consolas', css: "Consolas, 'Cascadia Mono', monospace" },
    { id: 'cascadia', label: 'Cascadia Mono', css: "'Cascadia Mono', Consolas, monospace" },
  ].map(Object.freeze),
)

// swatch = cor do círculo de escolha na interface (a do tema claro; os tons do tema escuro estão no CSS)
export const ACCENT_OPTIONS = Object.freeze(
  [
    { id: 'amarelo', label: 'Amarelo', swatch: '#e3a700' }, // a de hoje
    { id: 'azul', label: 'Azul', swatch: '#0a6cdc' },
    { id: 'verde', label: 'Verde', swatch: '#1b7f43' },
    { id: 'rosa', label: 'Rosa', swatch: '#d6336c' },
    { id: 'roxo', label: 'Roxo', swatch: '#7c4dcc' },
    { id: 'laranja', label: 'Laranja', swatch: '#e8710a' },
  ].map(Object.freeze),
)

// "personalizada" = a cor que a pessoa digitou (hexadecimal ou RGB), guardada em appearance.accentColor.
export const CUSTOM_ACCENT = 'personalizada'

const THEMES = ['auto', 'claro', 'escuro']
// line-height de cada espaçamento; "normal" é o de hoje
const LINE_HEIGHTS = { compacto: 1.3, normal: 1.45, amplo: 1.7 }
// largura máxima da coluna de texto; "total" = sem limite (o de hoje)
const TEXT_WIDTHS = { estreita: '560px', media: '720px', larga: '900px', total: 'none' }
const FILE_FONTS = ['igual', 'monoespacada']

const DEFAULT_APPEARANCE = Object.freeze({
  theme: 'auto',
  accent: 'amarelo',
  accentColor: '#0a6cdc', // só vale com accent === 'personalizada'; é o ponto de partida da cor própria
  fontFamily: 'inter',
  fontSize: 14,
  lineSpacing: 'normal',
  textWidth: 'total',
  firstLineAsTitle: true,
  showPreview: true,
  showNoteDate: true,
  fileFont: 'igual',
})

export const DEFAULT_SETTINGS = Object.freeze({
  version: 1,
  appearance: DEFAULT_APPEARANCE,
  shortcuts: Object.freeze({}),
})

// ---------- cor própria ----------

const hex2 = (n) => n.toString(16).padStart(2, '0')
const toHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`

/**
 * Lê uma cor digitada e devolve "#rrggbb" (minúsculas), ou null se não for uma cor válida.
 * Aceita hexadecimal ("#1e90ff", "1E90FF", "#19f") e RGB ("rgb(30, 144, 255)", "30, 144, 255", "30 144 255").
 * Cada canal do RGB vai de 0 a 255. Transparência (rgba, #rrggbbaa) não é aceita: o destaque é sempre opaco.
 */
export function parseColor(text) {
  if (typeof text !== 'string') return null
  const t = text.trim().toLowerCase()
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return `#${h}`
  }
  const rgb = /^(?:rgb\s*\(\s*([^)]*?)\s*\)|([\d\s,.]+))$/.exec(t)
  if (!rgb) return null
  const partes = (rgb[1] ?? rgb[2]).trim().split(/\s*,\s*|\s+/)
  if (partes.length !== 3 || !partes.every((p) => /^\d{1,3}$/.test(p))) return null
  const [r, g, b] = partes.map(Number)
  return r > 255 || g > 255 || b > 255 ? null : toHex(r, g, b)
}

const canal = (v) => {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Luminância relativa (WCAG) de "#rrggbb". */
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255)
}

/**
 * As três variáveis de destaque para uma cor própria ("#rrggbb"): --accent, --accent-soft (a cor com 25% de
 * opacidade, para fundos) e --accent-text (preto ou branco, o que contrastar mais com a cor).
 * A mesma cor vale nos temas claro e escuro: a pessoa escolheu aquela cor.
 */
export function accentVars(hex) {
  const n = parseInt(hex.slice(1), 16)
  const l = luminance(hex)
  const comBranco = 1.05 / (l + 0.05)
  const comPreto = (l + 0.05) / 0.05
  return {
    '--accent': hex,
    '--accent-soft': `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 0.25)`,
    '--accent-text': comBranco > comPreto ? '#ffffff' : '#000000',
  }
}

// ---------- normalizar ----------

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Cada campo inválido (tipo errado, id desconhecido) volta ao valor de `fallback`; números ficam na faixa. */
export function normalizeAppearance(raw, fallback = DEFAULT_APPEARANCE) {
  const r = isObject(raw) ? raw : {}
  const oneOf = (key, valid) => (typeof r[key] === 'string' && valid.includes(r[key]) ? r[key] : fallback[key])
  const flag = (key) => (typeof r[key] === 'boolean' ? r[key] : fallback[key])
  const size = Number.isFinite(r.fontSize)
    ? Math.min(FONT_SIZE_RANGE.max, Math.max(FONT_SIZE_RANGE.min, Math.round(r.fontSize)))
    : fallback.fontSize
  return {
    theme: oneOf('theme', THEMES),
    accent: oneOf('accent', [...ACCENT_OPTIONS.map((a) => a.id), CUSTOM_ACCENT]),
    accentColor: parseColor(r.accentColor) ?? fallback.accentColor,
    fontFamily: oneOf('fontFamily', FONT_OPTIONS.map((f) => f.id)),
    fontSize: size,
    lineSpacing: oneOf('lineSpacing', Object.keys(LINE_HEIGHTS)),
    textWidth: oneOf('textWidth', Object.keys(TEXT_WIDTHS)),
    firstLineAsTitle: flag('firstLineAsTitle'),
    showPreview: flag('showPreview'),
    showNoteDate: flag('showNoteDate'),
    fileFont: oneOf('fileFont', FILE_FONTS),
  }
}

/** Só mantém entradas string | null. Se a tecla é válida ou não, quem decide é a frente A (src/atalhos.js). */
function normalizeShortcuts(raw) {
  const out = {}
  if (!isObject(raw)) return out
  for (const [id, key] of Object.entries(raw)) {
    if (id === '__proto__') continue // vindo de JSON.parse, viraria um campo "mágico" do objeto
    if (typeof key === 'string' || key === null) out[id] = key
  }
  return out
}

export function normalizeSettings(raw) {
  const r = isObject(raw) ? raw : {}
  return { version: 1, appearance: normalizeAppearance(r.appearance), shortcuts: normalizeShortcuts(r.shortcuts) }
}

// ---------- gravar e ler (localStorage) ----------

export function loadSettings(storage) {
  try {
    const bruto = storage.getItem(SETTINGS_STORAGE_KEY)
    return normalizeSettings(bruto ? JSON.parse(bruto) : null)
  } catch {
    return normalizeSettings(null) // storage indisponível ou JSON quebrado: abre com o padrão
  }
}

export function saveSettings(storage, settings) {
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalizeSettings(settings)))
  } catch {
    // sem espaço ou storage bloqueado: a aparência vale nesta sessão, só não fica guardada
  }
}

// ---------- aplicar na página ----------

// O que já foi aplicado em cada <html>: aplicar a mesma coisa de novo não mexe em nada.
const aplicado = new WeakMap() // root → { chave, tema }

/**
 * Traduz a aparência em variáveis CSS (--editor-font, --editor-font-size, --editor-line-height, --editor-max-width)
 * e atributos data-* no <html> (data-theme, data-accent, data-first-line, data-preview, data-note-date, data-file-font),
 * e avisa o Electron do tema (o CSS acompanha por prefers-color-scheme). Idempotente.
 */
export function applyAppearance(appearance, root = document.documentElement) {
  const a = normalizeAppearance(appearance)
  const chave = JSON.stringify(a)
  const antes = aplicado.get(root)
  if (antes?.chave !== chave) {
    const fonte = FONT_OPTIONS.find((f) => f.id === a.fontFamily) || FONT_OPTIONS[0]
    const s = root.style
    s.setProperty('--editor-font', fonte.css)
    s.setProperty('--editor-font-size', `${a.fontSize}px`)
    s.setProperty('--editor-line-height', String(LINE_HEIGHTS[a.lineSpacing]))
    s.setProperty('--editor-max-width', TEXT_WIDTHS[a.textWidth])
    const d = root.dataset
    d.theme = a.theme
    d.accent = a.accent
    // Cor própria: variáveis direto no <html> (valem mais que as do CSS, nos dois temas). Outra cor: volta ao CSS.
    for (const nome of ['--accent', '--accent-soft', '--accent-text']) s.removeProperty(nome)
    if (a.accent === CUSTOM_ACCENT) for (const [nome, valor] of Object.entries(accentVars(a.accentColor))) s.setProperty(nome, valor)
    d.firstLine = a.firstLineAsTitle ? 'title' : 'plain'
    d.preview = a.showPreview ? 'on' : 'off'
    d.noteDate = a.showNoteDate ? 'on' : 'off'
    d.fileFont = a.fileFont
  }
  // Fora do Electron (navegador) não existe setTheme: o tema segue o navegador e nada quebra.
  let tema = antes?.tema
  if (tema !== a.theme && typeof window !== 'undefined' && typeof window.notesApi?.setTheme === 'function') {
    try {
      Promise.resolve(window.notesApi.setTheme(a.theme)).catch(() => {})
      tema = a.theme
    } catch {
      // o tema do Windows continua valendo; tenta de novo na próxima chamada
    }
  }
  aplicado.set(root, { chave, tema })
}