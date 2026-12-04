// Contrato da janela de Configurações (v1.10.0): só tipos, sem lógica.
// Liga três frentes que andam em paralelo:
//   Frente A (src/atalhos.js, src/editor/shortcuts.js)       → atalhos personalizáveis
//   Frente B (src/configuracoes.js, src/useConfiguracoes.js) → aparência, armazenamento e tema
//   Integração (SettingsModal + App.jsx)                      → junta as duas e cria a interface
// Os nomes e as formas abaixo são o combinado. Se algo precisar mudar, avise no RELATORIO.md.

import type { Editor } from '@tiptap/core'

// ---------- Configurações (guardadas no localStorage, chave "configuracoes") ----------

export type ThemeMode = 'auto' | 'claro' | 'escuro' // auto = segue o Windows
export type LineSpacing = 'compacto' | 'normal' | 'amplo'
export type TextWidth = 'estreita' | 'media' | 'larga' | 'total' // largura da coluna de texto do editor
export type AccentId = 'amarelo' | 'azul' | 'verde' | 'rosa' | 'roxo' | 'laranja'
export type FileFont = 'igual' | 'monoespacada' // fonte do editor dos arquivos .txt/.md

export interface Appearance {
  theme: ThemeMode // padrão 'auto'
  accent: AccentId | 'personalizada' // padrão 'amarelo' (o visual de hoje); 'personalizada' usa accentColor
  accentColor: string // '#rrggbb' (minúsculas); só vale com accent === 'personalizada'; padrão '#0a6cdc'
  fontFamily: string // id de FONT_OPTIONS; padrão 'inter' (o visual de hoje)
  fontSize: number // px do texto do corpo, inteiro de 12 a 24; padrão 14 (o visual de hoje)
  lineSpacing: LineSpacing // padrão 'normal' (line-height 1.45, como hoje)
  textWidth: TextWidth // padrão 'total' (sem limite, como hoje)
  firstLineAsTitle: boolean // padrão true: a primeira linha da nota tem estilo de título
  showPreview: boolean // padrão true: prévia de duas linhas na lista de notas
  showNoteDate: boolean // padrão true: data no topo do editor
  fileFont: FileFont // padrão 'igual'
}

/** Atalhos que o usuário mudou. Ausente = padrão; string = tecla escolhida; null = sem atalho. */
export type ShortcutOverrides = Record<string, string | null>

export interface Settings {
  version: 1
  appearance: Appearance
  shortcuts: ShortcutOverrides
}

// ---------- Frente B: src/configuracoes.js ----------

export interface FontOption {
  id: string // 'inter', 'segoe', 'calibri', 'arial', 'georgia', 'cambria', 'consolas', 'cascadia'...
  label: string // nome mostrado
  css: string // valor de font-family (com reservas)
}
export interface AccentOption {
  id: AccentId
  label: string
  swatch: string // cor para o círculo de escolha na interface
}

export declare const SETTINGS_STORAGE_KEY: 'configuracoes'
export declare const DEFAULT_SETTINGS: Settings
export declare const FONT_OPTIONS: FontOption[]
export declare const ACCENT_OPTIONS: AccentOption[]
export declare const CUSTOM_ACCENT: 'personalizada'
export declare const FONT_SIZE_RANGE: { min: 12; max: 24 }

/** Lê uma cor digitada (hexadecimal '#1e90ff'/'19f' ou RGB 'rgb(30, 144, 255)'/'30 144 255') e devolve '#rrggbb', ou null se inválida. */
export declare function parseColor(text: unknown): string | null
/** Variáveis CSS de uma cor própria: --accent, --accent-soft (25% de opacidade) e --accent-text (preto ou branco, o de maior contraste). */
export declare function accentVars(hex: string): { '--accent': string; '--accent-soft': string; '--accent-text': string }

/** Aceita qualquer coisa (JSON velho, danificado, campo faltando) e devolve Settings válidas: completa com o padrão e limita faixas. Nunca lança. */
export declare function normalizeSettings(raw: unknown): Settings
/** Só a parte de aparência (usada pelo useSettings): campo inválido volta ao valor de `fallback`. */
export declare function normalizeAppearance(raw: unknown, fallback?: Appearance): Appearance
export declare function loadSettings(storage: Pick<Storage, 'getItem'>): Settings
export declare function saveSettings(storage: Pick<Storage, 'setItem'>, settings: Settings): void
/** Aplica a aparência na página (variáveis CSS e atributos data-* no <html>) e avisa o Electron do tema. Idempotente. */
export declare function applyAppearance(appearance: Appearance, root?: HTMLElement): void

// src/useConfiguracoes.js
export interface SettingsApi {
  settings: Settings
  updateAppearance(patch: Partial<Appearance>): void
  /** key: string = atalho novo; null = sem atalho. Se for igual ao padrão, o override some. */
  setShortcut(actionId: string, key: string | null): void
  resetShortcut(actionId: string): void
  resetShortcuts(): void
  resetAppearance(): void
}
/**
 * Carrega, grava no localStorage e chama applyAppearance a cada mudança.
 * defaultKeyOf(id) devolve o atalho padrão da ação (vem da frente A: o App passa `(id) => ACTIONS.find(...)?.defaultKey`).
 * Serve para o override sumir quando o usuário volta ao padrão. Sem ele, nenhum override é descartado.
 */
export declare function useSettings(options?: { defaultKeyOf?: (actionId: string) => string | null | undefined }): SettingsApi

// ---------- Frente A: src/atalhos.js ----------

/**
 * Formato canônico de uma tecla (string): modificadores na ordem "Ctrl+Alt+Shift+" e depois a tecla.
 * Tecla = letra maiúscula (A–Z), dígito (0–9), F1–F12, ou um destes nomes:
 * Enter, Tab, Space, Escape, Backspace, Delete, Home, End, PageUp, PageDown, ArrowUp, ArrowDown,
 * ArrowLeft, ArrowRight, ou um símbolo: \ = - , . ; / [ ] ' `
 * Exemplos: "Ctrl+Alt+1", "Ctrl+Shift+N", "Alt+ArrowUp", "Ctrl+\\", "F2".
 */
export type KeyString = string

export type ShortcutScope = 'editor' | 'app'

export interface ShortcutAction {
  id: string
  label: string // 'Formatar como Título'
  group: string // título do grupo na interface: 'Formatação', 'Linhas', 'Notas', 'Navegação', 'Busca e zoom'...
  scope: ShortcutScope // 'editor': roda dentro do editor TipTap (run). 'app': o App.jsx trata (switch no id).
  defaultKey: KeyString | null
  /** Teclas extras que valem enquanto a ação está no padrão (ex.: zoom-in aceita também Ctrl+Shift+=). Só informativo para a interface. */
  aliases?: KeyString[]
  /** Só scope 'editor': executa a ação no editor. Devolve true se tratou a tecla. */
  run?: (editor: Editor) => boolean
}

export interface FixedShortcut {
  keys: string // texto para mostrar: 'Ctrl+D', 'Alt+Clique'...
  label: string
  group: string
  /** Teclas canônicas que o atalho ocupa (usado por findConflict). Acordes e cliques não têm. */
  match?: KeyString[]
}

export type Bindings = Record<string, KeyString | null> // id da ação → tecla em vigor (padrão + overrides)

export type KeyCheck =
  | { ok: true }
  | { ok: false; reason: 'invalida' | 'so-modificador' | 'sem-modificador' | 'reservada' }

export type Conflict = { type: 'action'; id: string; label: string } | { type: 'fixed'; label: string }

export declare const ACTIONS: ShortcutAction[]
export declare const FIXED_SHORTCUTS: FixedShortcut[]
/** Ordem dos grupos de ACTIONS na interface. */
export declare const SHORTCUT_GROUPS: string[]
export declare function actionById(id: string): ShortcutAction | null

export declare function resolveBindings(overrides: ShortcutOverrides): Bindings
/** Tecla pressionada → KeyString. Letras e dígitos pelo event.code (funciona em ABNT2, onde Ctrl+Alt vira AltGr e event.key sai "²"); símbolos pelo event.key quando ele é confiável, com event.code de reserva (no ABNT2, "]" fica no code Backslash). null se só modificadores. */
export declare function eventToKey(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): KeyString | null
export declare function matchesKey(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>, key: KeyString | null): boolean
/** Para mostrar: 'Ctrl+Alt+ArrowUp' → 'Ctrl+Alt+↑'; null → ''. */
export declare function formatKey(key: KeyString | null): string
export declare function validateKey(key: KeyString): KeyCheck
export declare function findConflict(bindings: Bindings, actionId: string, key: KeyString): Conflict | null
/** Qual ação do escopo tem essa tecla? null se nenhuma. */
export declare function actionForEvent(bindings: Bindings, e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>, scope: ShortcutScope): string | null

// src/editor/shortcuts.js (extensão TipTap "CustomShortcuts")
// buildExtensions({ getBindings }) em src/editor/extensions.js (e buildPlainTextExtensions({ onChordChange, getBindings }) em src/editor/plainText.js, para os arquivos .txt/.md): getBindings() é chamado a cada tecla,
// então mudar um atalho vale na hora, sem recriar o editor.
export interface BuildExtensionsOptions {
  onFiles?: (editor: Editor, files: File[], pos?: number) => void
  onChordChange?: (chord: unknown) => void
  onCopyLine?: (text: string) => void
  getBindings?: () => Bindings
}

// ---------- Frente C (integração): src/components/SettingsModal.jsx ----------
export interface SettingsModalProps {
  api: SettingsApi
  initialTab?: 'atalhos' | 'aparencia'
  onClose(): void
}

// ---------- Electron (Frente B) ----------
// window.notesApi.setTheme(mode: ThemeMode): Promise<void>   (processo principal: nativeTheme.themeSource)
// O fallback em src/main.jsx devolve uma Promise vazia.
