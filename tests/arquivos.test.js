import { describe, it, expect } from 'vitest'
import {
  addOpened,
  editFile,
  shouldSave,
  beginSave,
  finishSave,
  keepMine,
  applyReload,
  removeFile,
  unsavedIds,
  filterFiles,
  folderOf,
  extOf,
  statusLabel,
  openFailureMessage,
  hasUnsaved,
} from '../src/arquivos.js'

const aberto = (id, text = 'olá', extra = {}) => ({
  ok: true,
  id,
  path: `C:\\Users\\Ana\\Documentos\\${id}.txt`,
  name: `${id}.txt`,
  text,
  encoding: 'utf8',
  eol: '\r\n',
  mtimeMs: 1000,
  ...extra,
})
const get = (files, id) => files.find((f) => f.id === id)
const abrir = (...results) => addOpened([], results).files

describe('abrir arquivos', () => {
  it('adiciona, seleciona o último aberto e separa as falhas', () => {
    const falha = { ok: false, path: 'C:\\x.bin', name: 'x.bin', error: 'binario' }
    const r = addOpened([], [aberto('a'), falha, aberto('b')])
    expect(r.files.map((f) => f.id)).toEqual(['a', 'b'])
    expect(r.selectId).toBe('b')
    expect(r.failures).toEqual([falha])
  })

  it('abrir não deixa nada para gravar', () => {
    const files = abrir(aberto('a', 'linha 1\n\nlinha 3\n'))
    expect(hasUnsaved(get(files, 'a'))).toBe(false)
    expect(shouldSave(get(files, 'a'))).toBe(false)
    expect(beginSave(files, 'a').request).toBeNull()
    expect(statusLabel(get(files, 'a'))).toBe('Salvo')
  })

  it('o mesmo arquivo de novo não duplica e atualiza o conteúdo se não houver edição', () => {
    const files = abrir(aberto('a', 'velho'))
    const r = addOpened(files, [aberto('a', 'novo', { mtimeMs: 2000 })])
    expect(r.files).toHaveLength(1)
    expect(r.selectId).toBe('a')
    expect(get(r.files, 'a')).toMatchObject({ text: 'novo', savedText: 'novo', mtimeMs: 2000, revision: 1 })
  })

  it('o mesmo arquivo de novo, sem mudança no disco, não recria o editor', () => {
    const files = abrir(aberto('a', 'igual'))
    expect(get(addOpened(files, [aberto('a', 'igual')]).files, 'a').revision).toBe(0)
  })

  it('o mesmo arquivo de novo, com edição pendente, mantém o que foi digitado', () => {
    let files = abrir(aberto('a', 'disco'))
    files = editFile(files, 'a', 'digitado')
    const r = addOpened(files, [aberto('a', 'disco mudou')])
    expect(r.files).toHaveLength(1)
    expect(r.selectId).toBe('a')
    expect(get(r.files, 'a')).toMatchObject({ text: 'digitado', savedText: 'disco', revision: 0 })
  })

  it('arquivo marcado como só leitura já abre assim', () => {
    expect(get(abrir(aberto('a', 'x', { readOnly: true })), 'a').status).toBe('somente-leitura')
  })
})

describe('gravar', () => {
  it('editar → grava o texto exato, uma gravação por vez', () => {
    let files = abrir(aberto('a', 'um'))
    files = editFile(files, 'a', 'um\n\ndois\n')
    expect(shouldSave(get(files, 'a'))).toBe(true)
    expect(statusLabel(get(files, 'a'))).toBe('Salvando…')

    const { files: f2, request } = beginSave(files, 'a')
    expect(request).toEqual({ id: 'a', text: 'um\n\ndois\n', options: { overwrite: false } })
    // Enquanto grava, não começa outra gravação, mesmo com mais texto.
    const f3 = editFile(f2, 'a', 'um\n\ndois\ntrês')
    expect(beginSave(f3, 'a').request).toBeNull()

    // Ao terminar, o disco tem o texto enviado; o que foi digitado depois ainda precisa ser gravado.
    const f4 = finishSave(f3, 'a', request.text, { ok: true, mtimeMs: 5000, encoding: 'utf8' })
    expect(get(f4, 'a')).toMatchObject({ saving: false, savedText: 'um\n\ndois\n', mtimeMs: 5000 })
    expect(shouldSave(get(f4, 'a'))).toBe(true)
    const { request: r2 } = beginSave(f4, 'a')
    const f5 = finishSave(beginSave(f4, 'a').files, 'a', r2.text, { ok: true, mtimeMs: 6000 })
    expect(shouldSave(get(f5, 'a'))).toBe(false)
    expect(statusLabel(get(f5, 'a'))).toBe('Salvo')
  })

  it('voltar ao texto original não grava', () => {
    let files = abrir(aberto('a', 'x'))
    files = editFile(files, 'a', 'xy')
    files = editFile(files, 'a', 'x')
    expect(shouldSave(get(files, 'a'))).toBe(false)
  })

  it('conflito ("alterado-fora") para de gravar até o usuário escolher', () => {
    let files = abrir(aberto('a', 'x'))
    files = editFile(files, 'a', 'meu')
    const { files: f2, request } = beginSave(files, 'a')
    files = finishSave(f2, 'a', request.text, { ok: false, error: 'alterado-fora' })
    expect(get(files, 'a').status).toBe('conflito')
    expect(statusLabel(get(files, 'a'))).toBe('Alterado fora do Notas')
    expect(shouldSave(get(files, 'a'))).toBe(false)
    // Continuar digitando também não grava (nada de gravar em loop).
    files = editFile(files, 'a', 'meu mais')
    expect(shouldSave(get(files, 'a'))).toBe(false)
    expect(unsavedIds(files)).toEqual([])
  })

  it('"Manter o meu" manda overwrite uma vez e depois volta ao normal', () => {
    let files = abrir(aberto('a', 'x'))
    files = editFile(files, 'a', 'meu')
    let step = beginSave(files, 'a')
    files = finishSave(step.files, 'a', step.request.text, { ok: false, error: 'alterado-fora' })

    files = keepMine(files, 'a')
    step = beginSave(files, 'a')
    expect(step.request).toEqual({ id: 'a', text: 'meu', options: { overwrite: true } })
    files = finishSave(step.files, 'a', step.request.text, { ok: true, mtimeMs: 9000 })
    expect(get(files, 'a')).toMatchObject({ status: 'ok', overwrite: false, savedText: 'meu' })

    files = editFile(files, 'a', 'meu 2')
    expect(beginSave(files, 'a').request.options).toEqual({ overwrite: false })
  })

  it('"Recarregar" troca o texto pelo do disco e recria o editor', () => {
    let files = abrir(aberto('a', 'x'))
    files = editFile(files, 'a', 'meu')
    const step = beginSave(files, 'a')
    files = finishSave(step.files, 'a', step.request.text, { ok: false, error: 'alterado-fora' })
    files = applyReload(files, 'a', aberto('a', 'do outro programa', { mtimeMs: 7000 }))
    expect(get(files, 'a')).toMatchObject({ text: 'do outro programa', savedText: 'do outro programa', status: 'ok', revision: 1, mtimeMs: 7000 })
    expect(shouldSave(get(files, 'a'))).toBe(false)
  })

  it('recarregar um arquivo que sumiu mostra erro', () => {
    let files = abrir(aberto('a', 'x'))
    files = applyReload(files, 'a', { ok: false, path: 'C:\\a.txt', name: 'a.txt', error: 'nao-encontrado' })
    expect(get(files, 'a').status).toBe('erro')
    expect(get(files, 'a').error).toMatch(/não foi encontrado/)
  })

  it('"sem-permissao" deixa o arquivo só para leitura e não tenta de novo', () => {
    let files = abrir(aberto('a', 'x'))
    files = editFile(files, 'a', 'y')
    const step = beginSave(files, 'a')
    files = finishSave(step.files, 'a', step.request.text, { ok: false, error: 'sem-permissao' })
    expect(get(files, 'a').status).toBe('somente-leitura')
    expect(statusLabel(get(files, 'a'))).toBe('Somente leitura')
    expect(shouldSave(get(files, 'a'))).toBe(false)
    expect(shouldSave(get(editFile(files, 'a', 'z'), 'a'))).toBe(false)
  })

  it('depois de um erro, só tenta de novo quando o usuário edita', () => {
    let files = abrir(aberto('a', 'x'))
    files = editFile(files, 'a', 'y')
    let step = beginSave(files, 'a')
    files = finishSave(step.files, 'a', step.request.text, { ok: false, error: 'erro', message: 'EBUSY' })
    expect(get(files, 'a').status).toBe('erro')
    expect(get(files, 'a').error).not.toMatch(/EBUSY/)
    expect(shouldSave(get(files, 'a'))).toBe(false)

    files = editFile(files, 'a', 'yz')
    expect(get(files, 'a').status).toBe('ok')
    step = beginSave(files, 'a')
    expect(step.request.text).toBe('yz')
  })

  it('resposta vazia ou exceção conta como erro', () => {
    let files = editFile(abrir(aberto('a')), 'a', 'novo')
    const step = beginSave(files, 'a')
    files = finishSave(step.files, 'a', 'novo', undefined)
    expect(get(files, 'a')).toMatchObject({ status: 'erro', saving: false })
  })
})

describe('fechar a janela e fechar arquivo', () => {
  it('unsavedIds lista só o que precisa ir para o disco', () => {
    let files = abrir(aberto('a'), aberto('b'), aberto('c'))
    files = editFile(files, 'a', 'mudou')
    files = editFile(files, 'b', 'mudou também')
    const step = beginSave(files, 'b')
    expect(unsavedIds(step.files)).toEqual(['a', 'b'])
  })

  it('fechar tira da lista', () => {
    const files = abrir(aberto('a'), aberto('b'))
    expect(removeFile(files, 'a').map((f) => f.id)).toEqual(['b'])
  })
})

describe('lista e textos', () => {
  it('busca pelo nome e pelo caminho, sem acento', () => {
    const files = abrir(aberto('lista'), aberto('relatorio', 'x', { path: 'D:\\Trabalho\\Relatório.md', name: 'Relatório.md' }))
    expect(filterFiles(files, 'relatorio').map((f) => f.id)).toEqual(['relatorio'])
    expect(filterFiles(files, 'trabalho').map((f) => f.id)).toEqual(['relatorio'])
    expect(filterFiles(files, '').length).toBe(2)
  })

  it('pasta e extensão', () => {
    expect(folderOf('C:\\Users\\Ana\\lista.txt')).toBe('C:\\Users\\Ana')
    expect(folderOf('/home/ana/x.md')).toBe('/home/ana')
    expect(extOf('lista.TXT')).toBe('TXT')
    expect(extOf('LEIAME')).toBe('')
  })

  it('mensagens de falha ao abrir, sem termos técnicos', () => {
    expect(openFailureMessage({ ok: false, name: 'grande.txt', error: 'grande-demais', size: 12 * 1024 * 1024 })).toBe(
      '"grande.txt" é grande demais para o Notas (12 MB). O limite é 5 MB.',
    )
    expect(openFailureMessage({ ok: false, name: 'foto.txt', error: 'binario' })).toMatch(/não parece ser um arquivo de texto/)
    expect(openFailureMessage({ ok: false, name: 'x.txt', error: 'nao-encontrado' })).toMatch(/não foi encontrado/)
    expect(openFailureMessage({ ok: false, name: 'x.txt', error: 'erro', message: 'EACCES: permission denied' })).toBe('Não foi possível abrir "x.txt".')
  })
})
