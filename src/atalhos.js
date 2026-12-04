// Atalhos de teclado personalizáveis (v1.10.0). JavaScript puro: sem React e sem importar o TipTap.
// O contrato (tipos) está em src/configuracoes.d.ts, seção "Frente A".
//
// Uma tecla é guardada como texto no formato canônico: modificadores na ordem "Ctrl+Alt+Shift+"
// e depois a tecla ("Ctrl+Alt+1", "Alt+Shift+ArrowUp", "Ctrl+\\", "F2").
//
// Por que olhar event.code e não só event.key: no Windows, Ctrl+Alt é o mesmo que AltGr. Em
// teclados com AltGr (ABNT2, US-Internacional), Ctrl+Alt+2 chega com event.key === '²'. O código
// físico da tecla (event.code === 'Digit2') continua certo, então letras e dígitos são lidos dele.
// Símbolos são diferentes: no ABNT2 a tecla "]" fica onde o teclado americano tem "\" (code
// 'Backslash'). Para eles vale o event.key, quando ele é um dos símbolos aceitos, e o event.code
// só como reserva (Shift ou AltGr mudam o caractere: Ctrl+Shift+= chega como "+").

// ---------- teclas ----------

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'OS', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'Hyper', 'Super'])

/** Símbolos aceitos como tecla (o mesmo conjunto do contrato). */
const SYMBOLS = new Set(['\\', '=', '-', ',', '.', ';', '/', '[', ']', "'", '`'])

/** event.code → símbolo, pela posição no teclado americano. Reserva para quando o event.key não serve. */
const SYMBOL_BY_CODE = {
  Backslash: '\\',
  IntlBackslash: '\\', // tecla "\ |" do ABNT2, à esquerda do Z
  Equal: '=',
  Minus: '-',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Slash: '/',
  IntlRo: '/', // tecla "/ ?" do ABNT2, à direita do ";"
  BracketLeft: '[',
  BracketRight: ']',
  Quote: "'",
  Backquote: '`',
  // Teclado numérico: "+" do numpad vale como "=" (é a tecla do zoom, como Ctrl+= e Ctrl++).
  NumpadAdd: '=',
  NumpadSubtract: '-',
  NumpadDecimal: '.',
  NumpadComma: ',',
  NumpadDivide: '/',
}

/** keyCode antigo → tecla, como o prosemirror-keymap usa na reserva dele (só para engolir atalhos antigos). */
const KEY_BY_KEYCODE = { 186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'" }

const NAMED_KEYS = new Set([
  'Enter',
  'Tab',
  'Space',
  'Escape',
  'Backspace',
  'Delete',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
])

const isFunctionKey = (k) => /^F([1-9]|1[0-2])$/.test(k)
const isLetter = (k) => /^[A-Z]$/.test(k)
const isDigit = (k) => /^[0-9]$/.test(k)
const isBaseKey = (k) => isLetter(k) || isDigit(k) || isFunctionKey(k) || NAMED_KEYS.has(k) || SYMBOLS.has(k)

/** Junta modificadores e tecla no formato canônico. */
function compose({ ctrl, alt, shift }, base) {
  return `${ctrl ? 'Ctrl+' : ''}${alt ? 'Alt+' : ''}${shift ? 'Shift+' : ''}${base}`
}

/**
 * Lê uma KeyString. Aceita os modificadores em qualquer ordem; devolve null se algo não for reconhecido.
 * O "+" sozinho no fim nunca é tecla (não está em SYMBOLS), então dividir por "+" é seguro.
 */
function parseKey(key) {
  if (typeof key !== 'string' || !key) return null
  const parts = key.split('+')
  let base = parts.pop()
  // "Ctrl+Shift" (sem tecla no fim): o último também é modificador.
  if (base === 'Ctrl' || base === 'Alt' || base === 'Shift') {
    parts.push(base)
    base = ''
  }
  const mods = { ctrl: false, alt: false, shift: false }
  for (const p of parts) {
    const m = p === 'Ctrl' ? 'ctrl' : p === 'Alt' ? 'alt' : p === 'Shift' ? 'shift' : null
    if (!m || mods[m]) return null
    mods[m] = true
  }
  if (!base) return { ...mods, base: null } // "Ctrl+" ou "Ctrl+Shift+": só modificador
  if (!isBaseKey(base)) return null
  return { ...mods, base }
}

/** Tecla-base (sem modificadores) de um evento, ou null. */
function baseKeyOf(e) {
  const { key = '', code = '' } = e
  if (MODIFIER_KEYS.has(key) || /^(Control|Alt|Shift|Meta|OS)(Left|Right)$/.test(code)) return null

  // Letras e dígitos: sempre pela posição física (resolve o AltGr do ABNT2).
  let m = /^Key([A-Z])$/.exec(code)
  if (m) return m[1]
  m = /^Digit([0-9])$/.exec(code)
  if (m) return m[1]
  // Dígitos do teclado numérico valem como dígitos, mas só com o NumLock ligado
  // (desligado, o Numpad1 é "End", e cai nas teclas com nome logo abaixo).
  m = /^Numpad([0-9])$/.exec(code)
  if (m && isDigit(key)) return m[1]

  if (isFunctionKey(key)) return key
  if (/^F([1-9]|1[0-2])$/.test(code)) return code
  if (key === ' ' || code === 'Space') return 'Space'
  if (key === 'Esc') return 'Escape'
  if (NAMED_KEYS.has(key)) return key
  if (code === 'NumpadEnter') return 'Enter'

  // Tecla morta (acentos do ABNT2: ´ ` ~ ^): não serve de atalho.
  if (key === 'Dead') return null

  // Símbolos: o caractere digitado, se for um dos aceitos e não houver AltGr no meio; senão, a posição.
  const altGr = e.ctrlKey && e.altKey
  if (!altGr && SYMBOLS.has(key)) return key
  return SYMBOL_BY_CODE[code] || null
}

/** Tecla pressionada → KeyString canônica. null se só modificadores ou tecla não suportada. */
export function eventToKey(e) {
  if (!e) return null
  const base = baseKeyOf(e)
  if (!base) return null
  // A tecla Windows (metaKey) é ignorada.
  return compose({ ctrl: !!e.ctrlKey, alt: !!e.altKey, shift: !!e.shiftKey }, base)
}

export function matchesKey(e, key) {
  if (!key) return false
  return eventToKey(e) === key
}

const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }
const DISPLAY = { Escape: 'Esc', Space: 'Espaço', PageUp: 'Page Up', PageDown: 'Page Down' }

/** Para mostrar: 'Ctrl+Alt+ArrowUp' → 'Ctrl+Alt+↑'; null → ''. */
export function formatKey(key) {
  if (!key) return ''
  const parsed = parseKey(key)
  if (!parsed || !parsed.base) return String(key)
  const base = ARROWS[parsed.base] || DISPLAY[parsed.base] || parsed.base
  return compose(parsed, base)
}

// ---------- ações ----------

// Roda um comando do editor só se ele existir. O editor dos arquivos .txt/.md não tem listas,
// negrito, recuo...: lá o comando não existe e a tecla segue o caminho normal.
const cmd =
  (name, ...args) =>
  (editor) =>
    typeof editor?.commands?.[name] === 'function' ? editor.commands[name](...args) === true : false

// Os títulos dos grupos, na ordem em que a interface deve mostrar.
export const SHORTCUT_GROUPS = ['Formatação', 'Listas e blocos', 'Linhas', 'Notas', 'Navegação', 'Busca e zoom', 'Janela']

/**
 * Ações personalizáveis. defaultKey = a tecla que já funcionava antes da v1.10.0 (o padrão não muda).
 * aliases (opcional, fora do contrato): teclas extras que valem enquanto a ação está no padrão.
 * Elas existem porque hoje algumas ações respondem a mais de uma tecla (o zoom aceita Ctrl+= e
 * Ctrl++; a lista de verificação, Ctrl+Shift+L e o Ctrl+Shift+9 do TipTap). Se o usuário mudar
 * a ação, os aliases param junto; se outra ação usar a tecla de um alias, a outra ação ganha.
 */
export const ACTIONS = [
  // Formatação (os atalhos nativos do TipTap usam toggleHeading: apertar de novo volta ao corpo)
  { id: 'fmt-h1', label: 'Formatar como Título', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+1', run: cmd('toggleHeading', { level: 1 }) },
  { id: 'fmt-h2', label: 'Formatar como Cabeçalho', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+2', run: cmd('toggleHeading', { level: 2 }) },
  { id: 'fmt-h3', label: 'Formatar como Subcabeçalho', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+3', run: cmd('toggleHeading', { level: 3 }) },
  { id: 'fmt-h4', label: 'Formatar como Cabeçalho nível 4', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+4', run: cmd('toggleHeading', { level: 4 }) },
  { id: 'fmt-h5', label: 'Formatar como Cabeçalho nível 5', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+5', run: cmd('toggleHeading', { level: 5 }) },
  { id: 'fmt-h6', label: 'Formatar como Cabeçalho nível 6', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+6', run: cmd('toggleHeading', { level: 6 }) },
  { id: 'fmt-p', label: 'Formatar como Corpo', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Alt+0', run: cmd('setParagraph') },
  { id: 'fmt-bold', label: 'Negrito', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+B', run: cmd('toggleBold') },
  { id: 'fmt-italic', label: 'Itálico', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+I', run: cmd('toggleItalic') },
  { id: 'fmt-underline', label: 'Sublinhado', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+U', run: cmd('toggleUnderline') },
  { id: 'fmt-strike', label: 'Tachado', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+Shift+S', run: cmd('toggleStrike') },
  { id: 'fmt-inline-code', label: 'Código em linha', group: 'Formatação', scope: 'editor', defaultKey: 'Ctrl+E', run: cmd('toggleCode') },

  // Listas e blocos
  { id: 'fmt-task', label: 'Alternar lista de verificação', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+Shift+L', aliases: ['Ctrl+Shift+9'], run: cmd('toggleTaskList') },
  { id: 'fmt-bullet', label: 'Alternar lista com marcadores', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+Shift+8', run: cmd('toggleBulletList') },
  { id: 'fmt-ordered', label: 'Alternar lista numerada', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+Shift+7', run: cmd('toggleOrderedList') },
  { id: 'fmt-quote', label: 'Alternar citação', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+Shift+B', run: cmd('toggleBlockquote') },
  { id: 'fmt-code', label: 'Alternar bloco monoespaçado', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+Alt+C', run: cmd('toggleCodeBlock') },
  { id: 'indent', label: 'Aumentar recuo', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+]', run: cmd('indent') },
  { id: 'outdent', label: 'Diminuir recuo', group: 'Listas e blocos', scope: 'editor', defaultKey: 'Ctrl+[', run: cmd('outdent') },

  // Linhas (estilo VS Code, src/editor/blocks.js)
  { id: 'move-up', label: 'Mover linha para cima', group: 'Linhas', scope: 'editor', defaultKey: 'Alt+ArrowUp', run: cmd('moveLinesUp') },
  { id: 'move-down', label: 'Mover linha para baixo', group: 'Linhas', scope: 'editor', defaultKey: 'Alt+ArrowDown', run: cmd('moveLinesDown') },
  { id: 'dup-up', label: 'Duplicar linha acima', group: 'Linhas', scope: 'editor', defaultKey: 'Alt+Shift+ArrowUp', run: cmd('duplicateLinesUp') },
  { id: 'dup-down', label: 'Duplicar linha abaixo', group: 'Linhas', scope: 'editor', defaultKey: 'Alt+Shift+ArrowDown', run: cmd('duplicateLinesDown') },
  { id: 'del-line', label: 'Apagar linha inteira', group: 'Linhas', scope: 'editor', defaultKey: 'Ctrl+Shift+K', run: cmd('deleteLines') },
  { id: 'sel-line', label: 'Selecionar linha', group: 'Linhas', scope: 'editor', defaultKey: 'Ctrl+L', run: cmd('selectLine') },
  { id: 'ins-below', label: 'Inserir linha abaixo', group: 'Linhas', scope: 'editor', defaultKey: 'Ctrl+Enter', run: cmd('insertLineBelow') },
  { id: 'ins-above', label: 'Inserir linha acima', group: 'Linhas', scope: 'editor', defaultKey: 'Ctrl+Shift+Enter', run: cmd('insertLineAbove') },
  { id: 'expand-sel', label: 'Expandir seleção', group: 'Linhas', scope: 'editor', defaultKey: 'Alt+Shift+ArrowRight', run: cmd('expandSelection') },
  { id: 'shrink-sel', label: 'Reduzir seleção', group: 'Linhas', scope: 'editor', defaultKey: 'Alt+Shift+ArrowLeft', run: cmd('shrinkSelection') },

  // Notas
  { id: 'new-note', label: 'Nova nota', group: 'Notas', scope: 'app', defaultKey: 'Ctrl+N' },
  { id: 'new-folder', label: 'Nova pasta', group: 'Notas', scope: 'app', defaultKey: 'Ctrl+Shift+N' },
  { id: 'print-note', label: 'Imprimir nota', group: 'Notas', scope: 'app', defaultKey: 'Ctrl+Alt+P' },

  // Navegação
  { id: 'quick-open', label: 'Ir para nota', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+P' },
  { id: 'command-palette', label: 'Paleta de comandos', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+Shift+P' },
  { id: 'focus-folders', label: 'Focar pastas', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+1' },
  { id: 'focus-list', label: 'Focar lista de notas', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+2' },
  { id: 'focus-editor', label: 'Focar editor', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+3' },
  { id: 'prev-note', label: 'Nota anterior da lista', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+PageUp' },
  { id: 'next-note', label: 'Próxima nota da lista', group: 'Navegação', scope: 'app', defaultKey: 'Ctrl+PageDown' },
  { id: 'hist-back', label: 'Nota anterior do histórico', group: 'Navegação', scope: 'app', defaultKey: 'Alt+ArrowLeft' },
  { id: 'hist-fwd', label: 'Próxima nota do histórico', group: 'Navegação', scope: 'app', defaultKey: 'Alt+ArrowRight' },

  // Busca e zoom
  { id: 'global-search', label: 'Buscar em todas as notas', group: 'Busca e zoom', scope: 'app', defaultKey: 'Ctrl+Shift+F' },
  { id: 'find-note', label: 'Localizar na nota', group: 'Busca e zoom', scope: 'app', defaultKey: 'Ctrl+F' },
  { id: 'replace-note', label: 'Localizar e substituir', group: 'Busca e zoom', scope: 'app', defaultKey: 'Ctrl+H' },
  { id: 'zoom-in', label: 'Aumentar zoom do editor', group: 'Busca e zoom', scope: 'app', defaultKey: 'Ctrl+=', aliases: ['Ctrl+Shift+='] },
  { id: 'zoom-out', label: 'Diminuir zoom do editor', group: 'Busca e zoom', scope: 'app', defaultKey: 'Ctrl+-', aliases: ['Ctrl+Shift+-'] },
  { id: 'zoom-reset', label: 'Resetar zoom do editor', group: 'Busca e zoom', scope: 'app', defaultKey: 'Ctrl+0' },

  // Janela
  { id: 'toggle-sidebar', label: 'Mostrar / ocultar barra de pastas', group: 'Janela', scope: 'app', defaultKey: 'Ctrl+\\' },
  { id: 'open-settings', label: 'Abrir Configurações', group: 'Janela', scope: 'app', defaultKey: 'Ctrl+,' },
]

const ACTION_BY_ID = new Map(ACTIONS.map((a) => [a.id, a]))

/**
 * Atalhos fixos: só para consulta e para acusar conflito. keys é o texto mostrado.
 * match (fora do contrato) traz as teclas canônicas que eles ocupam; acordes e cliques não têm.
 */
export const FIXED_SHORTCUTS = [
  // Múltiplos cursores (src/editor/multiCursor.js)
  { keys: 'Ctrl+D', label: 'Selecionar a próxima ocorrência', group: 'Múltiplos cursores', match: ['Ctrl+D'] },
  { keys: 'Ctrl+K Ctrl+D', label: 'Pular a ocorrência atual e ir para a próxima', group: 'Múltiplos cursores', match: ['Ctrl+K'] },
  { keys: 'Ctrl+Alt+L', label: 'Selecionar todas as ocorrências iguais', group: 'Múltiplos cursores', match: ['Ctrl+Alt+L'] },
  { keys: 'Ctrl+Alt+↑', label: 'Adicionar cursor na linha de cima', group: 'Múltiplos cursores', match: ['Ctrl+Alt+ArrowUp'] },
  { keys: 'Ctrl+Alt+↓', label: 'Adicionar cursor na linha de baixo', group: 'Múltiplos cursores', match: ['Ctrl+Alt+ArrowDown'] },
  { keys: 'Alt+Shift+I', label: 'Cursor no fim de cada linha selecionada', group: 'Múltiplos cursores', match: ['Alt+Shift+I'] },
  { keys: 'Ctrl+Alt+U', label: 'Desfazer o último cursor', group: 'Múltiplos cursores', match: ['Ctrl+Alt+U'] },
  { keys: 'Alt+Clique', label: 'Adicionar ou remover um cursor', group: 'Múltiplos cursores' },
  { keys: 'Esc', label: 'Voltar a um cursor só', group: 'Múltiplos cursores', match: ['Escape'] },

  // Editor
  { keys: 'Ctrl+Clique', label: 'Abrir link', group: 'Editor' },
  { keys: 'Tab', label: 'Recuar item de lista / próxima célula da tabela', group: 'Editor', match: ['Tab'] },
  { keys: 'Shift+Tab', label: 'Desrecuar item de lista / célula anterior', group: 'Editor', match: ['Shift+Tab'] },
  { keys: 'Enter', label: 'Nova linha', group: 'Editor', match: ['Enter'] },
  { keys: 'Shift+Enter', label: 'Quebra de linha dentro do parágrafo', group: 'Editor', match: ['Shift+Enter'] },
  { keys: 'Ctrl+Backspace', label: 'Apagar a palavra anterior', group: 'Editor', match: ['Ctrl+Backspace'] },
  { keys: 'Ctrl+Delete', label: 'Apagar a próxima palavra', group: 'Editor', match: ['Ctrl+Delete'] },
  { keys: 'F3', label: 'Próxima ocorrência da busca na nota', group: 'Editor', match: ['F3'] },
  { keys: 'Shift+F3', label: 'Ocorrência anterior da busca na nota', group: 'Editor', match: ['Shift+F3'] },

  // Campos de busca (só valem com o foco no campo; por isso sem match)
  { keys: 'Enter', label: 'Próxima ocorrência (na barra de localizar)', group: 'Busca' },
  { keys: 'Shift+Enter', label: 'Ocorrência anterior (na barra de localizar)', group: 'Busca' },
  { keys: 'Esc', label: 'Fechar a barra de localizar / limpar a busca', group: 'Busca' },

  // Pastas e lista
  { keys: 'F2', label: 'Renomear a pasta selecionada', group: 'Pastas e lista', match: ['F2'] },
  { keys: '↑ / ↓', label: 'Andar pelas pastas ou pela lista de notas', group: 'Pastas e lista' },
  { keys: 'Enter', label: 'Da pasta para a lista, da lista para o editor', group: 'Pastas e lista' },
  { keys: 'Delete', label: 'Apagar a nota selecionada na lista', group: 'Pastas e lista', match: ['Delete'] },

  // Janela (menu do Electron em electron/main.cjs: pega a tecla antes da página)
  { keys: 'F11', label: 'Tela cheia', group: 'Janela', match: ['F11'] },
  { keys: 'Ctrl+W', label: 'Fechar a janela', group: 'Janela', match: ['Ctrl+W'] },

  // Sistema (iguais em todo o Windows)
  { keys: 'Ctrl+C', label: 'Copiar (sem seleção, copia a linha)', group: 'Sistema', match: ['Ctrl+C'] },
  { keys: 'Ctrl+X', label: 'Recortar (sem seleção, recorta a linha)', group: 'Sistema', match: ['Ctrl+X'] },
  { keys: 'Ctrl+V', label: 'Colar', group: 'Sistema', match: ['Ctrl+V'] },
  { keys: 'Ctrl+Shift+V', label: 'Colar sem formatação', group: 'Sistema', match: ['Ctrl+Shift+V'] },
  { keys: 'Ctrl+Z', label: 'Desfazer', group: 'Sistema', match: ['Ctrl+Z'] },
  { keys: 'Ctrl+Y', label: 'Refazer', group: 'Sistema', match: ['Ctrl+Y'] },
  { keys: 'Ctrl+Shift+Z', label: 'Refazer', group: 'Sistema', match: ['Ctrl+Shift+Z'] },
  { keys: 'Ctrl+A', label: 'Selecionar tudo', group: 'Sistema', match: ['Ctrl+A'] },
]

/** Teclas que não podem virar atalho: são do sistema ou do Windows. */
const RESERVED = new Set([
  'Ctrl+C',
  'Ctrl+X',
  'Ctrl+V',
  'Ctrl+Shift+V',
  'Ctrl+Z',
  'Ctrl+Y',
  'Ctrl+Shift+Z',
  'Ctrl+A',
  'Ctrl+Backspace',
  'Ctrl+Delete',
  'Alt+F4', // fecha a janela
  'Alt+Space', // menu da janela do Windows
  'Ctrl+Escape', // menu Iniciar
  'Ctrl+Shift+Escape', // Gerenciador de Tarefas
  'Alt+Tab',
  'Ctrl+Alt+Delete',
  // Menu do Electron (electron/main.cjs): o acelerador roda antes da página ver a tecla.
  'Ctrl+Shift+I', // ferramentas do desenvolvedor
  'Ctrl+R', // recarregar (só em desenvolvimento)
  'Ctrl+Shift+R', // recarregar forçado (só em desenvolvimento)
])

// ---------- teclas em vigor ----------

/** Teclas em vigor: o padrão de cada ação, trocado pelo que o usuário escolheu. Override inválido ou desconhecido é ignorado. */
export function resolveBindings(overrides) {
  const bindings = {}
  const own = overrides && typeof overrides === 'object' ? overrides : {}
  for (const action of ACTIONS) {
    let key = action.defaultKey
    if (Object.prototype.hasOwnProperty.call(own, action.id)) {
      const value = own[action.id]
      if (value === null) key = null
      else if (typeof value === 'string' && validateKey(value).ok) key = value
    }
    bindings[action.id] = key
  }
  return bindings
}

/** As teclas de alias que estão valendo: a ação está no padrão e nenhuma ação usa a tecla do alias. */
function activeAliases(bindings, action) {
  if (!action.aliases || bindings[action.id] !== action.defaultKey) return []
  const used = new Set(Object.values(bindings))
  return action.aliases.filter((k) => !used.has(k))
}

function actionForKey(bindings, key, scope) {
  if (!key) return null
  for (const action of ACTIONS) {
    if (action.scope === scope && bindings[action.id] === key) return action.id
  }
  for (const action of ACTIONS) {
    if (action.scope === scope && activeAliases(bindings, action).includes(key)) return action.id
  }
  return null
}

/** Qual ação do escopo tem essa tecla? null se nenhuma. */
export function actionForEvent(bindings, e, scope) {
  return actionForKey(bindings, eventToKey(e), scope)
}

// ---------- validação e conflitos ----------

export function validateKey(key) {
  const parsed = parseKey(key)
  if (!parsed) return { ok: false, reason: 'invalida' }
  if (!parsed.base) return { ok: false, reason: 'so-modificador' }
  // Só o formato canônico é aceito, para que a comparação entre teclas seja de texto.
  if (compose(parsed, parsed.base) !== key) return { ok: false, reason: 'invalida' }
  if (!parsed.ctrl && !parsed.alt && !isFunctionKey(parsed.base)) return { ok: false, reason: 'sem-modificador' }
  if (RESERVED.has(key)) return { ok: false, reason: 'reservada' }
  return { ok: true }
}

/**
 * Quem já usa a tecla: outra ação (de qualquer escopo: a tecla é única na janela) ou um atalho fixo.
 * A própria ação não conta. Alias não conta: se o usuário pegar Ctrl+Shift+= para outra ação,
 * o zoom continua com Ctrl+= e o numpad, e Ctrl+Shift+= passa a ser da ação nova.
 */
export function findConflict(bindings, actionId, key) {
  if (!key) return null
  for (const action of ACTIONS) {
    if (action.id !== actionId && bindings[action.id] === key) return { type: 'action', id: action.id, label: action.label }
  }
  const fixed = FIXED_SHORTCUTS.find((f) => f.match?.includes(key))
  if (fixed) return { type: 'fixed', label: fixed.label }
  return null
}

// ---------- uso interno do editor (src/editor/shortcuts.js) ----------

/** A ação (objeto) pelo id. */
export const actionById = (id) => ACTION_BY_ID.get(id) || null

/**
 * Teclas "órfãs": as que o editor (TipTap e extensões do projeto) trata sozinho por padrão, mas
 * cuja ação foi trocada de tecla ou removida pelo usuário. O editor deve engoli-las para que o
 * atalho antigo pare de funcionar. Uma tecla em uso por alguma ação do editor não é órfã.
 */
export function orphanEditorKeys(bindings) {
  const editorKeys = new Set(ACTIONS.filter((a) => a.scope === 'editor').map((a) => bindings[a.id]))
  const orphans = new Set()
  for (const action of ACTIONS) {
    if (action.scope !== 'editor' || bindings[action.id] === action.defaultKey) continue
    for (const key of [action.defaultKey, ...(action.aliases || [])]) {
      if (key && !editorKeys.has(key)) orphans.add(key)
    }
  }
  return orphans
}

/**
 * Todas as leituras que o prosemirror-keymap pode fazer do evento (ele tenta o event.key, o mesmo
 * sem Shift e, fora do Ctrl+Alt, o keyCode antigo). Serve para engolir a tecla antiga mesmo quando
 * ela chega por outro caminho (ex.: Ctrl+Shift+I cai no "Mod-I" do itálico).
 */
export function keyReadings(e) {
  const primary = eventToKey(e)
  if (!primary) return []
  const mods = { ctrl: !!e.ctrlKey, alt: !!e.altKey, shift: !!e.shiftKey }
  const readings = new Set([primary])
  const parsed = parseKey(primary)
  if (parsed.shift && isLetter(parsed.base)) readings.add(compose({ ...mods, shift: false }, parsed.base))
  const fromCode = SYMBOL_BY_CODE[e.code]
  if (fromCode && !/^Numpad/.test(e.code)) readings.add(compose(mods, fromCode))
  const fromKeyCode = KEY_BY_KEYCODE[e.keyCode]
  if (fromKeyCode && !(mods.ctrl && mods.alt)) readings.add(compose(mods, fromKeyCode))
  return [...readings]
}
