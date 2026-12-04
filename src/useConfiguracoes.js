// Hook das configurações: lê do localStorage, grava a cada mudança e aplica a aparência na página.
// Só o App.jsx usa; várias instâncias não se sincronizam entre si (cada uma tem o seu estado).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyAppearance, DEFAULT_SETTINGS, loadSettings, normalizeAppearance, saveSettings } from './configuracoes.js'

/**
 * @param {{ defaultKeyOf?: (actionId: string) => string | null | undefined }} [options]
 *   defaultKeyOf(id) devolve o atalho padrão da ação. Serve para o override sumir quando o usuário volta ao padrão.
 *   Esta frente não importa a frente A: o App passa, por exemplo, `(id) => ACTIONS.find((a) => a.id === id)?.defaultKey`.
 *   Por omissão devolve `undefined` (padrão desconhecido): nenhum override é descartado.
 * @returns {import('./configuracoes').SettingsApi}
 */
export function useSettings(options) {
  const defaultKeyOf = typeof options?.defaultKeyOf === 'function' ? options.defaultKeyOf : () => undefined
  const [settings, setSettings] = useState(() => loadSettings(localStorage))

  // Sempre a versão mais nova da função, sem recriar os callbacks abaixo a cada render.
  const defaultKeyRef = useRef(defaultKeyOf)
  defaultKeyRef.current = defaultKeyOf

  // Grava só o que mudou (abrir o app não reescreve nada) e aplica a aparência (idempotente).
  const gravado = useRef(settings)
  useEffect(() => {
    if (gravado.current !== settings) {
      saveSettings(localStorage, settings)
      gravado.current = settings
    }
    applyAppearance(settings.appearance)
  }, [settings])

  const updateAppearance = useCallback((patch) => {
    setSettings((s) => {
      // Campo inválido no patch fica como estava (e não vai para o padrão).
      const appearance = normalizeAppearance({ ...s.appearance, ...patch }, s.appearance)
      return JSON.stringify(appearance) === JSON.stringify(s.appearance) ? s : { ...s, appearance }
    })
  }, [])

  const setShortcut = useCallback((actionId, key) => {
    if (typeof actionId !== 'string' || !actionId || actionId === '__proto__' || (typeof key !== 'string' && key !== null)) return
    setSettings((s) => {
      const voltouAoPadrao = defaultKeyRef.current(actionId) === key
      const { [actionId]: atual, ...resto } = s.shortcuts
      const hadOverride = Object.prototype.hasOwnProperty.call(s.shortcuts, actionId)
      if (voltouAoPadrao) return hadOverride ? { ...s, shortcuts: resto } : s
      if (hadOverride && atual === key) return s
      return { ...s, shortcuts: { ...s.shortcuts, [actionId]: key } }
    })
  }, [])

  const resetShortcut = useCallback((actionId) => {
    setSettings((s) => {
      if (!Object.prototype.hasOwnProperty.call(s.shortcuts, actionId)) return s
      const { [actionId]: _, ...resto } = s.shortcuts
      return { ...s, shortcuts: resto }
    })
  }, [])

  const resetShortcuts = useCallback(() => {
    setSettings((s) => (Object.keys(s.shortcuts).length ? { ...s, shortcuts: {} } : s))
  }, [])

  const resetAppearance = useCallback(() => {
    setSettings((s) =>
      JSON.stringify(s.appearance) === JSON.stringify(DEFAULT_SETTINGS.appearance)
        ? s
        : { ...s, appearance: { ...DEFAULT_SETTINGS.appearance } },
    )
  }, [])

  return useMemo(
    () => ({ settings, updateAppearance, setShortcut, resetShortcut, resetShortcuts, resetAppearance }),
    [settings, updateAppearance, setShortcut, resetShortcut, resetShortcuts, resetAppearance],
  )
}
