// Atalhos personalizáveis dentro do editor (v1.10.0).
// O registro das ações e das teclas fica em src/atalhos.js; aqui só a parte que roda no TipTap.
//
// Como funciona, a cada tecla dentro do editor:
// 1. getBindings() é lido de novo (mudar um atalho vale na hora, sem recriar o editor).
// 2. Se a tecla é de uma ação do editor, roda a ação. Se ela tratou, acabou.
// 3. Se a tecla é de uma ação do App (nova nota, buscar...), o editor não faz nada com ela: devolve
//    true para que nenhum atalho nativo do TipTap rode junto. O evento continua subindo até a
//    janela, onde o App trata (o App não pode ignorar eventos com defaultPrevented para essas teclas).
// 4. Se a tecla é "órfã" (o padrão de uma ação do editor que o usuário trocou ou removeu), engole:
//    é isso que faz o Ctrl+Alt+2 parar de formatar como Cabeçalho depois de mudar o atalho, mesmo
//    que o TipTap continue com o atalho dele registrado por baixo.
// 5. Qualquer outra tecla (Ctrl+Z, múltiplos cursores, digitação) segue o caminho normal.
//
// Só entra na lista de extensões quando buildExtensions recebe getBindings. Sem ele (testes, editor
// de arquivos), o editor fica exatamente como antes.
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { actionById, actionForEvent, keyReadings, orphanEditorKeys } from '../atalhos.js'

export const customShortcutsPluginKey = new PluginKey('customShortcuts')

/** Decide o que fazer com a tecla. Separado do plugin para dar para testar sem montar evento de verdade. */
export function handleShortcutKey(editor, bindings, event) {
  if (!bindings || event.isComposing) return false
  const readings = keyReadings(event)
  if (!readings.length) return false

  const id = actionForEvent(bindings, event, 'editor')
  if (id) {
    const action = actionById(id)
    if (action?.run?.(editor)) return true
    // A ação não se aplicou (ex.: mover a primeira linha para cima). Deixa a tecla seguir, como antes,
    // a menos que ela seja órfã: aí um atalho nativo antigo poderia pegar a tecla por outro caminho.
  } else if (actionForEvent(bindings, event, 'app')) {
    return true
  }

  const orphans = orphanEditorKeys(bindings)
  return readings.some((k) => orphans.has(k))
}

export const CustomShortcuts = Extension.create({
  name: 'customShortcuts',
  // Logo abaixo dos múltiplos cursores (1100), acima de todo o resto (StarterKit 100, VSCodeBlocks 200).
  // Os múltiplos cursores vêm antes porque só usam teclas fixas, que nenhuma ação pode pegar, e
  // porque o acorde Ctrl+K precisa ver a próxima tecla para se desfazer.
  priority: 1000,

  addOptions() {
    return { getBindings: null }
  },

  addProseMirrorPlugins() {
    const { editor } = this
    const getBindings = this.options.getBindings
    return [
      new Plugin({
        key: customShortcutsPluginKey,
        props: {
          handleKeyDown: (_view, event) => (getBindings ? handleShortcutKey(editor, getBindings(), event) : false),
        },
      }),
    ]
  },
})
