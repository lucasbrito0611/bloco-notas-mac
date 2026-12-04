// Atalhos do lado da interface: o que o App.jsx faz com cada tecla (fora do editor) e a lógica da aba
// Atalhos da janela de Configurações (gravar tecla, conflitos, busca).
// JavaScript puro, sem React: dá para testar com o Vitest (tests/atalhosApp.test.js).
// O registro das ações e das teclas fica em src/atalhos.js.
import { ACTIONS, FIXED_SHORTCUTS, SHORTCUT_GROUPS, actionById, actionForEvent, eventToKey, findConflict, formatKey, validateKey } from './atalhos.js'
import { normalize } from './notes.js'

// Com a paleta aberta, só estes atalhos valem (abrem a outra paleta ou fecham a mesma).
const WITH_PALETTE = new Set(['quick-open', 'command-palette'])

/**
 * Qual ação do App a tecla dispara, ou null.
 * - blocked: há uma janela aberta por cima (atualização, novidades, Configurações, menu de contexto,
 *   renomeando pasta): nenhum atalho do App roda.
 * - paletteOpen: com a paleta aberta, só "Ir para nota" e "Paleta de comandos".
 * O AltGr (ABNT2) não bloqueia: Ctrl+Alt+P chega com AltGraph ligado e ainda é "Imprimir". Quem chama
 * só descarta o evento por AltGr quando esta função devolve null.
 * defaultPrevented também não bloqueia: dentro do editor, o ProseMirror já chamou preventDefault
 * nas teclas das ações do App (src/editor/shortcuts.js) e o App ainda precisa tratá-las.
 */
export function globalActionFor(bindings, event, { blocked = false, paletteOpen = false } = {}) {
  if (blocked || !bindings || !event || event.isComposing) return null
  const id = actionForEvent(bindings, event, 'app')
  if (!id) return null
  if (paletteOpen && !WITH_PALETTE.has(id)) return null
  return id
}

// Ações do editor que também valem com o foco fora dele (na lista, nas pastas): o App foca o editor e
// roda a ação. Só a lista de verificação, como era antes da v1.10.0. As outras ficariam estranhas fora
// do editor (Alt+↑ na lista de notas também moveria uma linha da nota).
const FROM_OUTSIDE = new Set(['fmt-task'])

/**
 * Ação do editor para rodar com o foco fora dele, ou null.
 * focus: 'editor' (dentro do .ProseMirror), 'campo' (input, textarea, Configurações...) ou 'fora'.
 * canEdit: há uma nota aberta que pode ser editada (não está no lixo nem na pasta de arquivos).
 */
export function editorActionFromOutside(bindings, event, { focus = 'fora', canEdit = false, blocked = false } = {}) {
  if (blocked || !canEdit || focus !== 'fora' || !bindings || !event) return null
  const id = actionForEvent(bindings, event, 'editor')
  return id && FROM_OUTSIDE.has(id) ? id : null
}

/** Texto de dica de botão: 'Nova nota (Ctrl+N)'. Sem atalho, só o texto. */
export function withShortcut(label, key) {
  const k = formatKey(key)
  return k ? `${label} (${k})` : label
}

// ---------- janela de Configurações › Atalhos ----------

/** Por que a tecla foi recusada (validateKey), em português. */
export const KEY_PROBLEMS = {
  invalida: 'Essa tecla não pode ser usada em atalhos.',
  'so-modificador': 'Falta a tecla: segure Ctrl ou Alt e aperte uma letra, um número ou um símbolo.',
  'sem-modificador': 'Use Ctrl ou Alt junto com a tecla.',
  reservada: 'Essa combinação é do Windows ou do sistema e não pode ser usada.',
}

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'OS'])

/** Modificadores segurados agora, para mostrar enquanto grava: 'Ctrl+Alt+'. */
export function heldModifiers(e) {
  return `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}`
}

/**
 * O que fazer com uma tecla apertada enquanto a linha da ação está gravando.
 * - cancel: Esc (ou Tab, para quem usa só o teclado poder sair do campo);
 * - remove: Backspace ou Delete sozinhos deixam a ação sem atalho;
 * - wait: só um modificador por enquanto (Ctrl, Alt, Shift): continua esperando;
 * - invalid: tecla recusada, com a mensagem (continua gravando);
 * - same: é a tecla que a ação já tem;
 * - conflict: outra ação usa a tecla (a interface pergunta: Trocar ou Cancelar);
 * - set: pode gravar.
 * Atalho fixo (múltiplos cursores, sistema) não pode ser tirado de onde está: vira invalid.
 */
export function recordShortcut(bindings, actionId, e) {
  const semCtrlAlt = !e.ctrlKey && !e.altKey && !e.metaKey
  if (semCtrlAlt && !e.shiftKey && e.key === 'Escape') return { kind: 'cancel' }
  if (semCtrlAlt && e.key === 'Tab') return { kind: 'cancel', letFocusMove: true }
  if (semCtrlAlt && !e.shiftKey && (e.key === 'Backspace' || e.key === 'Delete')) return { kind: 'remove' }
  if (MODIFIER_KEYS.has(e.key)) return { kind: 'wait' }
  const key = eventToKey(e)
  if (!key) return { kind: 'invalid', message: KEY_PROBLEMS.invalida }
  const check = validateKey(key)
  if (!check.ok) return { kind: 'invalid', key, message: KEY_PROBLEMS[check.reason] || KEY_PROBLEMS.invalida }
  if (bindings[actionId] === key) return { kind: 'same', key }
  const conflict = findConflict(bindings, actionId, key)
  if (conflict?.type === 'fixed') {
    return { kind: 'invalid', key, message: `${formatKey(key)} já é um atalho fixo (${conflict.label}) e não pode ser usado.` }
  }
  if (conflict) return { kind: 'conflict', key, conflict }
  return { kind: 'set', key }
}

/**
 * Antes de "Restaurar" uma ação: outra ação ficou com a tecla padrão dela? Devolve o conflito ou null.
 * Sem essa conferência, as duas ficariam com a mesma tecla e, no editor, as duas rodariam juntas.
 */
export function restoreConflict(bindings, actionId) {
  const action = actionById(actionId)
  if (!action?.defaultKey || bindings[actionId] === action.defaultKey) return null
  const conflict = findConflict(bindings, actionId, action.defaultKey)
  return conflict?.type === 'action' ? conflict : null
}

// "ctrl alt 2", "Ctrl+Alt+2" e "ctrl+alt+2" acham a mesma coisa.
const compact = (s) => normalize(String(s || '')).replace(/[\s+]/g, '')

function matcher(query) {
  const q = normalize(query.trim())
  const qc = compact(query)
  if (!q) return () => true
  return (texts, keys) => texts.some((t) => normalize(t || '').includes(q)) || (qc && keys.some((k) => compact(k).includes(qc)))
}

/**
 * Ações agrupadas na ordem de SHORTCUT_GROUPS, filtradas pela busca (nome, grupo ou tecla).
 * changed: a tecla em vigor é diferente do padrão. aliases: teclas extras que valem agora (só no padrão).
 */
export function shortcutSections(bindings, query = '') {
  const match = matcher(query)
  const used = new Set(Object.values(bindings))
  return SHORTCUT_GROUPS.map((group) => ({
    group,
    items: ACTIONS.filter((a) => a.group === group)
      .map((a) => {
        const key = bindings[a.id] ?? null
        const atDefault = key === a.defaultKey
        const aliases = atDefault ? (a.aliases || []).filter((k) => !used.has(k)) : []
        return { id: a.id, label: a.label, key, defaultKey: a.defaultKey, changed: !atDefault, aliases }
      })
      .filter((i) => match([i.label, group], [formatKey(i.key), ...i.aliases.map(formatKey)])),
  })).filter((s) => s.items.length)
}

/** Atalhos fixos agrupados (só leitura), filtrados pela mesma busca. */
export function fixedSections(query = '') {
  const match = matcher(query)
  const groups = []
  for (const f of FIXED_SHORTCUTS) {
    let g = groups.find((x) => x.group === f.group)
    if (!g) groups.push((g = { group: f.group, items: [] }))
    if (match([f.label, f.group], [f.keys])) g.items.push(f)
  }
  return groups.filter((g) => g.items.length)
}
