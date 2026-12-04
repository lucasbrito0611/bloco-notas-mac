import React, { useEffect, useMemo, useRef, useState } from 'react'
import { formatKey, resolveBindings } from '../atalhos.js'
import { ACCENT_OPTIONS, CUSTOM_ACCENT, FONT_OPTIONS, FONT_SIZE_RANGE, parseColor } from '../configuracoes.js'
import { fixedSections, heldModifiers, recordShortcut, restoreConflict, shortcutSections } from '../atalhosApp.js'
import { longDate } from '../notes.js'

// Janela de Configurações (v1.10.0): aba Atalhos (ver e trocar as teclas) e aba Aparência.
// Props (contrato em src/configuracoes.d.ts): api = useSettings() do App, initialTab, onClose.
// Cada mudança vale na hora: api.setShortcut/updateAppearance gravam no localStorage e aplicam no app.
// Enquanto esta janela está aberta, os atalhos globais do App não rodam (o App confere settingsTab).

const TABS = [
  { id: 'atalhos', label: 'Atalhos' },
  { id: 'aparencia', label: 'Aparência' },
]

// Esc dentro de uma pergunta (conflito, "restaurar todos") só desfaz a pergunta, sem fechar a janela.
const escCancels = (cancel) => (e) => {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  cancel()
}

// Avisado na linha de "Inserir linha abaixo" quando ela sai do Ctrl+Enter (veja o AGENTS.md).
const INS_BELOW_NOTE = 'Com outra tecla, o Ctrl+Enter também deixa de sair do bloco monoespaçado. O Shift+Enter continua quebrando a linha.'

function Keys({ value }) {
  // 'Ctrl+Alt+2' → [Ctrl] [Alt] [2]. Nenhuma tecla aceita é o próprio "+", então dividir é seguro.
  return formatKey(value)
    .split('+')
    .map((k, i) => (
      <kbd key={i} className="kbd">
        {k}
      </kbd>
    ))
}

// ---------- aba Atalhos ----------

function ShortcutsTab({ api, bindings }) {
  const [query, setQuery] = useState('')
  const [recording, setRecording] = useState(null) // id da ação gravando
  const [held, setHeld] = useState('') // modificadores segurados durante a gravação
  // Aviso embaixo de uma linha: { id, kind: 'error' | 'info' | 'conflict', text?, key?, conflict?, restoring? }
  const [notice, setNotice] = useState(null)
  const [confirmAll, setConfirmAll] = useState(false)
  const [fixedOpen, setFixedOpen] = useState(false)

  const sections = useMemo(() => shortcutSections(bindings, query), [bindings, query])
  const fixed = useMemo(() => fixedSections(query), [query])
  const anyChanged = Object.keys(api.settings.shortcuts).length > 0
  const label = (id) => sections.flatMap((s) => s.items).find((i) => i.id === id)?.label || ''
  // Depois de Restaurar, Trocar ou Cancelar, o botão clicado some: o foco volta para o atalho da linha.
  const focusChip = (id) => requestAnimationFrame(() => document.querySelector(`[data-chip="${id}"]`)?.focus())

  const start = (id) => {
    setRecording(id)
    setHeld('')
    setNotice(null)
    setConfirmAll(false)
  }
  const stop = () => {
    setRecording(null)
    setHeld('')
  }

  // A tecla não pode chegar ao resto da janela (o Esc fecharia as Configurações).
  const onRecordKeyDown = (e, id) => {
    e.stopPropagation()
    const r = recordShortcut(bindings, id, e)
    if (r.letFocusMove) return stop() // Tab: o foco segue para o próximo controle
    e.preventDefault()
    if (r.kind === 'wait') return setHeld(heldModifiers(e))
    if (r.kind === 'invalid') {
      setHeld('')
      return setNotice({ id, kind: 'error', text: r.message })
    }
    stop()
    if (r.kind === 'remove') {
      api.setShortcut(id, null)
      setNotice(null)
    } else if (r.kind === 'set') {
      api.setShortcut(id, r.key)
      setNotice(null)
    } else if (r.kind === 'conflict') {
      setNotice({ id, kind: 'conflict', key: r.key, conflict: r.conflict })
    } else setNotice(null) // cancel ou same
  }

  const restore = (id) => {
    const conflict = restoreConflict(bindings, id)
    if (!conflict) {
      api.resetShortcut(id)
      setNotice(null)
      return focusChip(id)
    }
    const defaultKey = sections.flatMap((s) => s.items).find((i) => i.id === id)?.defaultKey
    setNotice({ id, kind: 'conflict', key: defaultKey, conflict, restoring: true })
  }

  // Trocar: a outra ação fica sem atalho e esta fica com a tecla.
  const swap = () => {
    const { id, key, conflict, restoring } = notice
    api.setShortcut(conflict.id, null)
    if (restoring) api.resetShortcut(id)
    else api.setShortcut(id, key)
    setNotice({ id, kind: 'info', text: `"${conflict.label}" ficou sem atalho.` })
    focusChip(id)
  }
  const cancelNotice = () => {
    const id = notice?.id
    setNotice(null)
    if (id) focusChip(id)
  }

  return (
    <div className="sc-tab">
      <div className="sc-top">
        <input
          className="settings-search"
          type="search"
          data-autofocus
          placeholder="Buscar ação ou tecla"
          aria-label="Buscar atalho por nome ou tecla"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Esc com texto limpa a busca; vazio, fecha a janela (sobe até o diálogo).
            if (e.key === 'Escape' && query) {
              e.stopPropagation()
              setQuery('')
            }
          }}
        />
        <p className="settings-help">Clique num atalho e aperte as teclas novas. Esc cancela; Backspace deixa a ação sem atalho.</p>
      </div>

      {sections.map((s) => (
        <section key={s.group} className="sc-group" aria-label={s.group}>
          <h3>{s.group}</h3>
          {s.items.map((item) => {
            const isRec = recording === item.id
            const myNotice = notice?.id === item.id ? notice : null
            return (
              <div key={item.id} className={`sc-row ${item.changed ? 'changed' : ''}`}>
                <div className="sc-name">
                  <span>{item.label}</span>
                  {item.changed && (
                    <span className="sc-changed" title="Alterado por você">
                      alterado
                    </span>
                  )}
                  {item.aliases.length > 0 && <span className="sc-alias">também {item.aliases.map(formatKey).join(', ')}</span>}
                </div>
                <button
                  data-chip={item.id}
                  className={`sc-chip ${isRec ? 'rec' : ''} ${item.key ? '' : 'none'}`}
                  aria-label={`${item.label}: ${item.key ? formatKey(item.key) : 'sem atalho'}. ${isRec ? 'Aperte as teclas novas.' : 'Mudar atalho.'}`}
                  title={isRec ? 'Esc cancela; Backspace deixa sem atalho' : 'Mudar atalho'}
                  onClick={() => !isRec && start(item.id)}
                  onKeyDown={isRec ? (e) => onRecordKeyDown(e, item.id) : undefined}
                  onKeyUp={isRec ? (e) => setHeld(heldModifiers(e)) : undefined}
                  onBlur={isRec ? stop : undefined}
                >
                  {isRec ? (
                    <span className="sc-rec-text">{held ? `${held}…` : 'Pressione o novo atalho…'}</span>
                  ) : item.key ? (
                    <Keys value={item.key} />
                  ) : (
                    'Sem atalho'
                  )}
                </button>
                <div className="sc-reset-cell">
                  {item.changed && (
                    <button className="link-btn" onClick={() => restore(item.id)} title={item.defaultKey ? `Voltar para ${formatKey(item.defaultKey)}` : 'Voltar ao padrão'}>
                      Restaurar
                    </button>
                  )}
                </div>
                {myNotice?.kind === 'error' && (
                  <p className="sc-notice error" role="alert">
                    {myNotice.text}
                  </p>
                )}
                {myNotice?.kind === 'info' && (
                  <p className="sc-notice" role="status">
                    {myNotice.text}
                  </p>
                )}
                {myNotice?.kind === 'conflict' && (
                  <div className="sc-notice conflict" role="alert" onKeyDown={escCancels(cancelNotice)}>
                    <span>
                      {formatKey(myNotice.key)} já é usado por <b>{myNotice.conflict.label}</b>.
                    </span>
                    <span className="sc-notice-actions">
                      <button className="btn primary" autoFocus onClick={swap} title={`"${myNotice.conflict.label}" fica sem atalho`}>
                        Trocar
                      </button>
                      <button className="btn" onClick={cancelNotice}>
                        Cancelar
                      </button>
                    </span>
                  </div>
                )}
                {item.id === 'ins-below' && item.changed && <p className="sc-notice">{INS_BELOW_NOTE}</p>}
              </div>
            )
          })}
        </section>
      ))}
      {!sections.length && !fixed.length && <p className="settings-empty">Nenhum atalho encontrado.</p>}

      {fixed.length > 0 && (
        <section className="sc-fixed">
          <button className="sc-fixed-toggle" aria-expanded={fixedOpen || !!query} onClick={() => setFixedOpen((v) => !v)}>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
            Atalhos fixos
          </button>
          {(fixedOpen || query) && (
            <div className="sc-fixed-body">
              <p className="settings-help">Estes não mudam: os de múltiplos cursores e os do Windows (copiar, colar, desfazer…) funcionam sempre do mesmo jeito.</p>
              {fixed.map((g) => (
                <div key={g.group} className="sc-group">
                  <h3>{g.group}</h3>
                  {g.items.map((f, i) => (
                    <div key={`${f.keys}-${i}`} className="sc-row fixed">
                      <div className="sc-name">
                        <span>{f.label}</span>
                      </div>
                      <span className="sc-chip static">{f.keys.includes('Clique') || f.keys.includes(' ') ? <kbd className="kbd">{f.keys}</kbd> : <Keys value={f.keys} />}</span>
                      <div className="sc-reset-cell" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="settings-spacer" />
      <footer className="settings-foot">
        {confirmAll ? (
          <div className="confirm-inline" role="alert" onKeyDown={escCancels(() => setConfirmAll(false))}>
            <span>Voltar todos os atalhos ao padrão?</span>
            <button
              className="btn primary"
              autoFocus
              onClick={() => {
                api.resetShortcuts()
                setConfirmAll(false)
                setNotice(null)
              }}
            >
              Restaurar todos
            </button>
            <button className="btn" onClick={() => setConfirmAll(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="btn wide" disabled={!anyChanged} onClick={() => setConfirmAll(true)}>
            Restaurar todos os atalhos
          </button>
        )}
      </footer>
      {/* Usado só pelo leitor de tela para anunciar o resultado da gravação. */}
      <span className="sr-only" aria-live="polite">
        {recording ? `Gravando atalho de ${label(recording)}` : ''}
      </span>
    </div>
  )
}

// ---------- aba Aparência ----------

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Switch({ label, hint, checked, onChange }) {
  return (
    <div className="setting-row">
      <div className="setting-text">
        <span className="setting-label">{label}</span>
        {hint && <span className="setting-hint">{hint}</span>}
      </div>
      <button role="switch" aria-checked={checked} aria-label={label} className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </div>
  )
}

function Field({ label, hint, children, stacked }) {
  return (
    <div className={`setting-row ${stacked ? 'stacked' : ''}`}>
      <div className="setting-text">
        <span className="setting-label">{label}</span>
        {hint && <span className="setting-hint">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

// Uma nota de exemplo com as mesmas classes do editor e da lista: as variáveis e os data-* que
// applyAppearance põe no <html> valem aqui também, então a prévia mostra o que as notas vão mostrar.
function Preview() {
  const agora = useMemo(() => longDate(Date.now()), [])
  return (
    <div className="settings-preview" aria-hidden="true">
      <div className="preview-list">
        <div className="note-item sel">
          <div className="note-title">Lista de compras</div>
          <div className="note-sub">
            <span className="note-time">10:42</span>
            <span className="note-preview">Feira de sábado, pão, café</span>
          </div>
        </div>
        <div className="note-item">
          <div className="note-title">Ideias de viagem</div>
          <div className="note-sub">
            <span className="note-time">Ontem</span>
            <span className="note-preview">Praia em janeiro</span>
          </div>
        </div>
      </div>
      <div className="preview-editor">
        <div className="note-date">{agora}</div>
        <div className="editor">
          <div className="ProseMirror">
            <p>Lista de compras</p>
            <h2>Feira de sábado</h2>
            <p>Passar cedo, antes de esquentar, e levar a sacola grande.</p>
            <ul data-type="taskList">
              <li data-checked="true">
                <label>
                  <input type="checkbox" checked readOnly tabIndex={-1} />
                </label>
                <div>
                  <p>Pão</p>
                </div>
              </li>
              <li data-checked="false">
                <label>
                  <input type="checkbox" readOnly tabIndex={-1} />
                </label>
                <div>
                  <p>Café</p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

const THEMES = [
  { id: 'auto', label: 'Automático' },
  { id: 'claro', label: 'Claro' },
  { id: 'escuro', label: 'Escuro' },
]
const SPACINGS = [
  { id: 'compacto', label: 'Compacto' },
  { id: 'normal', label: 'Normal' },
  { id: 'amplo', label: 'Amplo' },
]
const WIDTHS = [
  { id: 'estreita', label: 'Estreita' },
  { id: 'media', label: 'Média' },
  { id: 'larga', label: 'Larga' },
  { id: 'total', label: 'Toda a janela' },
]
const FILE_FONTS = [
  { id: 'igual', label: 'Igual às notas' },
  { id: 'monoespacada', label: 'Monoespaçada' },
]

// Campo da cor própria: seletor de cores do Windows + texto em hexadecimal ou RGB.
// O texto só vale quando é uma cor completa e válida; ao digitar, a tela não pula por cores no meio do caminho.
function CustomColorField({ color, onChange }) {
  const [draft, setDraft] = useState(null) // null = não está digitando: mostra a cor em vigor
  const invalid = draft !== null && draft.trim() !== '' && !parseColor(draft)
  const commit = () => {
    const c = parseColor(draft ?? '')
    if (c) onChange(c)
    setDraft(null)
  }
  return (
    <Field label="Cor própria" hint="Digite um hexadecimal (#1E90FF) ou um RGB (30, 144, 255). A mesma cor vale nos temas claro e escuro.">
      <div className="color-field">
      <div className="color-input">
        <input type="color" aria-label="Escolher a cor" value={color} onChange={(e) => (setDraft(null), onChange(e.target.value))} />
        <input
          type="text"
          aria-label="Cor em hexadecimal ou RGB"
          aria-invalid={invalid}
          className={invalid ? 'invalid' : ''}
          spellCheck={false}
          placeholder="#1E90FF ou 30, 144, 255"
          value={draft ?? color.toUpperCase()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
        />
      </div>
      {invalid && (
        <span className="color-error" role="alert">
          Cor inválida. Use #RRGGBB ou três números de 0 a 255.
        </span>
      )}
      </div>
    </Field>
  )
}

function AppearanceTab({ api }) {
  const a = api.settings.appearance
  const set = (patch) => api.updateAppearance(patch)
  const [confirmReset, setConfirmReset] = useState(false)
  const size = (delta) => set({ fontSize: Math.min(FONT_SIZE_RANGE.max, Math.max(FONT_SIZE_RANGE.min, a.fontSize + delta)) })

  return (
    <div className="ap-tab">
      <Preview />

      <div className="settings-section">
        <Field label="Tema" hint={a.theme === 'auto' ? 'Segue o tema do Windows.' : null}>
          <Segmented label="Tema" options={THEMES} value={a.theme} onChange={(theme) => set({ theme })} />
        </Field>
        <Field label="Cor de destaque">
          <div className="swatches" role="radiogroup" aria-label="Cor de destaque">
            {ACCENT_OPTIONS.map((o) => (
              <button
                key={o.id}
                role="radio"
                aria-checked={a.accent === o.id}
                aria-label={o.label}
                title={o.label}
                className={`swatch ${a.accent === o.id ? 'on' : ''}`}
                style={{ '--swatch': o.swatch }}
                onClick={() => set({ accent: o.id })}
              />
            ))}
            <button
              role="radio"
              aria-checked={a.accent === CUSTOM_ACCENT}
              aria-label="Cor própria"
              title="Cor própria"
              className={`swatch custom ${a.accent === CUSTOM_ACCENT ? 'on' : ''}`}
              style={a.accent === CUSTOM_ACCENT ? { '--swatch': a.accentColor } : undefined}
              onClick={() => set({ accent: CUSTOM_ACCENT })}
            />
          </div>
        </Field>
        {a.accent === CUSTOM_ACCENT && <CustomColorField color={a.accentColor} onChange={(accentColor) => set({ accentColor })} />}
      </div>

      <div className="settings-section">
        <Field label="Fonte das notas" stacked>
          <div className="font-grid" role="radiogroup" aria-label="Fonte das notas">
            {FONT_OPTIONS.map((f) => (
              <button key={f.id} role="radio" aria-checked={a.fontFamily === f.id} className={a.fontFamily === f.id ? 'on' : ''} style={{ fontFamily: f.css }} onClick={() => set({ fontFamily: f.id })}>
                {f.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Tamanho do texto" hint="O zoom do editor (Ctrl+= e Ctrl+-) continua valendo por cima.">
          <div className="stepper">
            <button aria-label="Diminuir o texto" title="Diminuir" disabled={a.fontSize <= FONT_SIZE_RANGE.min} onClick={() => size(-1)}>
              −
            </button>
            <output aria-live="polite">{a.fontSize} px</output>
            <button aria-label="Aumentar o texto" title="Aumentar" disabled={a.fontSize >= FONT_SIZE_RANGE.max} onClick={() => size(1)}>
              +
            </button>
          </div>
        </Field>
        <Field label="Espaçamento entre linhas">
          <Segmented label="Espaçamento entre linhas" options={SPACINGS} value={a.lineSpacing} onChange={(lineSpacing) => set({ lineSpacing })} />
        </Field>
        <Field label="Largura do texto" hint="Numa janela larga, o texto fica numa coluna no meio.">
          <Segmented label="Largura do texto" options={WIDTHS} value={a.textWidth} onChange={(textWidth) => set({ textWidth })} />
        </Field>
      </div>

      <div className="settings-section">
        <Switch label="Primeira linha como título" hint="A primeira linha da nota fica grande e em negrito." checked={a.firstLineAsTitle} onChange={(v) => set({ firstLineAsTitle: v })} />
        <Switch label="Mostrar prévia na lista" hint="Um trecho do texto embaixo do título de cada nota." checked={a.showPreview} onChange={(v) => set({ showPreview: v })} />
        <Switch label="Mostrar data no topo da nota" checked={a.showNoteDate} onChange={(v) => set({ showNoteDate: v })} />
      </div>

      <div className="settings-section">
        <Field label="Fonte dos arquivos de texto" hint="Para os arquivos .txt e .md abertos no Notas.">
          <Segmented label="Fonte dos arquivos de texto" options={FILE_FONTS} value={a.fileFont} onChange={(fileFont) => set({ fileFont })} />
        </Field>
      </div>

      <div className="settings-spacer" />
      <footer className="settings-foot">
        {confirmReset ? (
          <div className="confirm-inline" role="alert" onKeyDown={escCancels(() => setConfirmReset(false))}>
            <span>Voltar a aparência ao padrão?</span>
            <button
              className="btn primary"
              autoFocus
              onClick={() => {
                api.resetAppearance()
                setConfirmReset(false)
              }}
            >
              Restaurar
            </button>
            <button className="btn" onClick={() => setConfirmReset(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="btn wide" onClick={() => setConfirmReset(true)}>
            Restaurar aparência padrão
          </button>
        )}
      </footer>
    </div>
  )
}

// ---------- a janela ----------

// O que o Tab alcança (a aba não selecionada e as caixinhas da prévia têm tabindex="-1" e ficam de fora).
const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), [tabindex="0"]'

export function SettingsModal({ api, initialTab = 'atalhos', onClose }) {
  const [tab, setTab] = useState(initialTab === 'aparencia' ? 'aparencia' : 'atalhos')
  const dialogRef = useRef(null)
  const bodyRef = useRef(null)
  const bindings = useMemo(() => resolveBindings(api.settings.shortcuts), [api.settings.shortcuts])

  // Se o foco escapar da janela (o botão clicado sumiu, ou um clique num espaço vazio), Esc ainda fecha
  // e Tab volta para dentro dela. Os atalhos do App não rodam enquanto ela está aberta (o App confere).
  useEffect(() => {
    const onDocKey = (e) => {
      if (dialogRef.current?.contains(e.target)) return
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'Tab') {
        e.preventDefault()
        dialogRef.current?.querySelector(FOCUSABLE)?.focus()
      }
    }
    document.addEventListener('keydown', onDocKey)
    return () => document.removeEventListener('keydown', onDocKey)
  }, [onClose])

  // Foco entra na janela ao abrir e ao trocar de aba (na busca dos atalhos ou na própria aba).
  useEffect(() => {
    const el = dialogRef.current?.querySelector('[data-autofocus]') || dialogRef.current?.querySelector('[role="tab"][aria-selected="true"]')
    el?.focus()
    bodyRef.current?.scrollTo?.(0, 0)
  }, [tab])

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    // Tab não sai da janela: do último controle volta para o primeiro, e vice-versa.
    if (e.key === 'Tab') {
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  // Setas trocam de aba, como nas abas do Windows.
  const onTabKeyDown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = TABS.findIndex((t) => t.id === tab)
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
    setTab(next.id)
    requestAnimationFrame(() => dialogRef.current?.querySelector(`#settings-tab-${next.id}`)?.focus())
  }

  return (
    <div className="modal-backdrop settings-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" ref={dialogRef} onKeyDown={onKeyDown}>
        <header className="settings-head">
          <h2 id="settings-title">Configurações</h2>
          <div className="settings-tabs" role="tablist" aria-label="Seções das Configurações">
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`settings-tab-${t.id}`}
                role="tab"
                aria-selected={tab === t.id}
                aria-controls="settings-panel"
                tabIndex={tab === t.id ? 0 : -1}
                className={tab === t.id ? 'on' : ''}
                onClick={() => setTab(t.id)}
                onKeyDown={onTabKeyDown}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button className="settings-close" aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>
        <div className="settings-body" id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`} ref={bodyRef}>
          {tab === 'atalhos' ? <ShortcutsTab api={api} bindings={bindings} /> : <AppearanceTab api={api} />}
        </div>
      </div>
    </div>
  )
}
