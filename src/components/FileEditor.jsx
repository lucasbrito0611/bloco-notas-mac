import React, { useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { buildPlainTextExtensions, textToDoc, docToText } from '../editor/plainText.js'
import { statusLabel, hasUnsaved } from '../arquivos.js'
import { FindBar } from './FindBar.jsx'

// Editor de um arquivo .txt/.md aberto do disco, em texto simples (uma linha = um parágrafo).
// Separado do NoteEditor: sem formatação, tabela, anexo, fixar nem exportar.
// O pai recria o componente (key com id + revision) quando o conteúdo vem de fora (recarregar, abrir de novo).
// Criar o editor com o texto não dispara "update", então abrir nunca grava.
// getBindings: os atalhos em vigor (os mesmos das notas), lidos a cada tecla. As ações de linha valem aqui;
// as de formatação não têm comando neste editor e a tecla segue o caminho normal.
export function FileEditor({ file, onChange, onSaveToNotes, onClose, onReload, onKeepMine, onRetry, onChordChange, getBindings, findBar, editorRef, end, closeIcon }) {
  const readOnly = file.status === 'somente-leitura'
  const editor = useEditor({
    extensions: buildPlainTextExtensions({ onChordChange, getBindings }),
    content: textToDoc(file.text),
    editable: !readOnly,
    shouldRerenderOnTransaction: true,
    // onChange é estável (vem do controle dos arquivos), então não importa o TipTap guardar a primeira versão.
    onUpdate: ({ editor }) => onChange(file.id, docToText(editor.state.doc)),
  })

  useEffect(() => {
    editorRef.current = editor
    return () => (editorRef.current = null)
  }, [editor, editorRef])

  // O false evita o evento "update" (veja as armadilhas no AGENTS.md).
  useEffect(() => {
    editor?.setEditable(!readOnly, false)
  }, [editor, readOnly])

  if (!editor) return null
  const status = statusLabel(file)
  const statusKind = file.status === 'ok' ? (file.saving || hasUnsaved(file) ? 'saving' : 'saved') : 'warn'
  const canSaveToNotes = Boolean(file.text.trim())

  return (
    <>
      <header className="editor-bar drag">
        <div className="tools no-drag">
          <button className="tool" title="Fechar arquivo" onClick={onClose}>
            {closeIcon}
          </button>
          <button className="bar-btn" title="Copiar o texto para uma nota nova" disabled={!canSaveToNotes} onClick={onSaveToNotes}>
            Salvar nas notas
          </button>
        </div>
        <div className="file-title" title={file.path}>
          <div className="file-name">
            <span>{file.name}</span>
            <span className={`file-status ${statusKind}`} role="status">
              {status}
            </span>
          </div>
          <div className="file-path">{file.path}</div>
        </div>
        {end}
      </header>
      <FindBar editor={editor} readOnly={readOnly} label="Localizar no arquivo" {...findBar} />
      {file.status === 'conflito' && (
        <div className="file-banner" role="alert">
          <span>
            <b>{file.name}</b> foi alterado por outro programa. Recarregar troca o que está aqui pelo que está no arquivo; manter o seu grava este texto
            por cima.
          </span>
          <div className="file-banner-actions">
            <button className="btn" onClick={onKeepMine}>
              Manter o meu
            </button>
            <button className="btn primary" onClick={onReload}>
              Recarregar
            </button>
          </div>
        </div>
      )}
      {readOnly && (
        <div className="file-banner">
          <span>Este arquivo é somente leitura: o Notas não consegue gravar nele. Para guardar o texto, use "Salvar nas notas".</span>
          <div className="file-banner-actions">
            <button className="btn primary" disabled={!canSaveToNotes} onClick={onSaveToNotes}>
              Salvar nas notas
            </button>
          </div>
        </div>
      )}
      {file.status === 'erro' && (
        <div className="file-banner error" role="alert">
          <span>{file.error}</span>
          {hasUnsaved(file) && (
            <div className="file-banner-actions">
              <button className="btn" onClick={onRetry}>
                Tentar de novo
              </button>
            </div>
          )}
        </div>
      )}
      <div className="editor-scroll" onMouseDown={(e) => e.target === e.currentTarget && editor.commands.focus('end')}>
        <EditorContent editor={editor} className={`editor file-editor ${readOnly ? 'read-only' : ''}`} spellCheck={false} />
      </div>
    </>
  )
}
