import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import openFile from '../electron/openFile.cjs'

const { filesFromArgv, decodeText, encodeText, readTextFile, writeAtomic, createRegistry, createOpenQueue, MAX_BYTES } = openFile

let dir
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-openfile-'))))
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const arquivo = (nome, bytes) => {
  const f = path.join(dir, nome)
  fs.writeFileSync(f, bytes)
  return f
}
const hex = (buf) => Buffer.from(buf).toString('hex')

describe('filesFromArgv', () => {
  it('app instalado: ignora o executável e acha o caminho com espaço e acento', () => {
    expect(filesFromArgv(['C:\\Program Files\\Notas\\Notas.exe', 'C:\\pasta com espaço\\ação.txt'], { isDev: false })).toEqual([
      'C:\\pasta com espaço\\ação.txt',
    ])
  })

  it('app instalado aberto sem arquivo: nada', () => {
    expect(filesFromArgv(['C:\\Notas\\Notas.exe'])).toEqual([])
  })

  it('dev: ignora electron.exe, "." e --dev', () => {
    expect(filesFromArgv(['electron.exe', '.', '--dev'], { isDev: true })).toEqual([])
    expect(filesFromArgv(['electron.exe', '.', '--dev', 'C:\\x\\a.md'], { isDev: true })).toEqual(['C:\\x\\a.md'])
  })

  it('ignora opções do Chromium, mesmo as que levam caminho', () => {
    const argv = ['Notas.exe', '--allow-file-access-from-files', '--user-data-dir=C:\\d\\a.txt', 'C:\\x\\a.txt', '--original-process-start-time=1']
    expect(filesFromArgv(argv)).toEqual(['C:\\x\\a.txt'])
  })

  it('extensão em maiúsculas vale, e só .txt e .md', () => {
    expect(filesFromArgv(['Notas.exe', 'C:\\x\\A.TXT', 'C:\\x\\b.Md', 'C:\\x\\c.docx', 'C:\\x\\d', 'C:\\x\\e.txt.exe'])).toEqual([
      'C:\\x\\A.TXT',
      'C:\\x\\b.Md',
    ])
  })

  it('vários arquivos, sem repetir o mesmo (maiúsculas não contam)', () => {
    expect(filesFromArgv(['Notas.exe', 'C:\\x\\a.txt', 'C:\\x\\b.txt', 'c:\\X\\A.TXT'])).toEqual(['C:\\x\\a.txt', 'C:\\x\\b.txt'])
  })

  it('caminho relativo é resolvido na pasta de quem chamou', () => {
    expect(filesFromArgv(['Notas.exe', 'lista.txt', '..\\outra\\b.md'], { cwd: 'C:\\Users\\eu\\docs' })).toEqual([
      'C:\\Users\\eu\\docs\\lista.txt',
      'C:\\Users\\eu\\outra\\b.md',
    ])
  })

  it('exists, quando dado, filtra o que não existe', () => {
    const existe = (p) => p.endsWith('a.txt')
    expect(filesFromArgv(['Notas.exe', 'C:\\x\\a.txt', 'C:\\x\\b.txt'], { exists: existe })).toEqual(['C:\\x\\a.txt'])
  })
})

describe('codificação: ida e volta byte a byte', () => {
  const TEXTO = 'Ação, coração e açaí: ÀÉÎÕÜ ñ ç\nsegunda linha'

  const idaEVolta = (bytes) => {
    const lido = decodeText(Buffer.from(bytes))
    expect(lido.ok).toBe(true)
    const { buffer, encoding } = encodeText(lido.text, lido)
    expect(hex(buffer)).toBe(hex(bytes))
    expect(encoding).toBe(lido.encoding)
    return lido
  }

  it('utf8 com acentos e emoji', () => {
    const r = idaEVolta(Buffer.from('Olá, ç 😀 \u{1F680}\nfim', 'utf8'))
    expect(r.encoding).toBe('utf8')
    expect(r.text).toBe('Olá, ç 😀 \u{1F680}\nfim')
  })

  it('utf8 com BOM mantém o BOM', () => {
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(TEXTO)])
    const r = idaEVolta(bytes)
    expect(r.encoding).toBe('utf8bom')
    expect(r.text).toBe(TEXTO)
  })

  it('utf16le com BOM e CRLF continua utf16le com CRLF', () => {
    const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(TEXTO.replace(/\n/g, '\r\n') + ' 😀', 'utf16le')])
    const r = idaEVolta(bytes)
    expect(r).toMatchObject({ encoding: 'utf16le', eol: '\r\n', text: TEXTO + ' 😀' })
  })

  it('windows-1252 continua windows-1252 (inclui € “ ” … e os bytes sem desenho)', () => {
    const bytes = Buffer.from([...Buffer.from('A\xe7\xe3o \x80 \x93oi\x94 \x85 \x81\x8d\x8f\x90\x9d', 'latin1'), 0x0d, 0x0a, 0x78])
    const r = idaEVolta(bytes)
    expect(r).toMatchObject({ encoding: 'windows1252', eol: '\r\n' })
    expect(r.text.startsWith('Ação € “oi” …')).toBe(true)
  })

  it('todos os 256 bytes (menos o 0, que indica binário) voltam iguais em windows-1252', () => {
    const todos = Buffer.from(Array.from({ length: 255 }, (_, i) => i + 1).filter((b) => b !== 0x0d && b !== 0x0a))
    // 0xC3 seguido de 0x80 etc. poderia ser UTF-8 válido por acaso; a lista inteira em ordem não é.
    const lido = decodeText(todos)
    expect(lido.encoding).toBe('windows1252')
    expect(hex(encodeText(lido.text, lido).buffer)).toBe(hex(todos))
  })

  it('a tabela do windows-1252 bate com a do padrão (TextDecoder)', () => {
    const todos = Buffer.from(Array.from({ length: 256 }, (_, i) => i))
    const esperado = new TextDecoder('windows-1252').decode(todos)
    const meu = decodeText(Buffer.concat([Buffer.from('\xe7', 'latin1'), todos.subarray(1)])) // sem o 0
    expect(meu.text).toBe(esperado.slice(0, 1).replace('\0', '\xe7') + esperado.slice(1))
  })

  it('windows-1252 que ganhou um caractere que não cabe vira utf8, e a codificação nova é devolvida', () => {
    const lido = decodeText(Buffer.from('A\xe7\xe3o', 'latin1'))
    expect(lido.encoding).toBe('windows1252')
    const { buffer, encoding } = encodeText(lido.text + ' 😀', lido)
    expect(encoding).toBe('utf8')
    expect(buffer.toString('utf8')).toBe('Ação 😀')
  })

  it('UTF-8 e windows-1252 se distinguem: "ç" em Latin-1 sozinho não é UTF-8 válido', () => {
    expect(decodeText(Buffer.from([0x61, 0xe7, 0x61])).encoding).toBe('windows1252')
    expect(decodeText(Buffer.from([0x61, 0xc3, 0xa7, 0x61])).encoding).toBe('utf8')
  })

  it('BOM de UTF-8 seguido de bytes inválidos volta igual (lido como windows-1252)', () => {
    const bytes = Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0xe7])
    expect(idaEVolta(bytes).encoding).toBe('windows1252')
  })

  it('um segundo BOM dentro do texto não é engolido', () => {
    const bytes = Buffer.from([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf, 0x61])
    expect(idaEVolta(bytes).encoding).toBe('utf8bom')
  })
})

describe('quebra de linha', () => {
  it('CRLF na maioria → "\\r\\n", e o texto sai com "\\n"', () => {
    expect(decodeText(Buffer.from('a\r\nb\r\nc\n'))).toMatchObject({ eol: '\r\n', text: 'a\nb\nc\n' })
  })

  it('LF na maioria → "\\n"', () => {
    expect(decodeText(Buffer.from('a\nb\nc\r\n'))).toMatchObject({ eol: '\n', text: 'a\nb\nc\n' })
  })

  it('empate e arquivo sem quebra → "\\n"', () => {
    expect(decodeText(Buffer.from('a\r\nb\n')).eol).toBe('\n')
    expect(decodeText(Buffer.from('uma linha só')).eol).toBe('\n')
  })

  it('ao gravar, usa a quebra do arquivo e nunca produz "\\r\\r\\n"', () => {
    expect(encodeText('a\nb', { encoding: 'utf8', eol: '\r\n' }).buffer.toString()).toBe('a\r\nb')
    expect(encodeText('a\r\nb\nc', { encoding: 'utf8', eol: '\r\n' }).buffer.toString()).toBe('a\r\nb\r\nc')
    expect(encodeText('a\r\nb', { encoding: 'utf8', eol: '\n' }).buffer.toString()).toBe('a\nb')
  })
})

describe('arquivo vazio, binário e limite', () => {
  it('arquivo vazio abre como texto vazio em utf8', () => {
    const f = arquivo('vazio.txt', '')
    expect(readTextFile(f)).toMatchObject({ ok: true, text: '', encoding: 'utf8', eol: '\n' })
    expect(encodeText('', { encoding: 'utf8', eol: '\n' }).buffer.length).toBe(0)
  })

  it('bytes nulos → binario', () => {
    expect(decodeText(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x01]))).toMatchObject({ ok: false, error: 'binario' })
    expect(readTextFile(arquivo('imagem.txt', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0])))).toMatchObject({ ok: false, error: 'binario' })
  })

  it('UTF-16 invertido (big-endian), UTF-32 e UTF-16 truncado não são abertos', () => {
    expect(decodeText(Buffer.from([0xfe, 0xff, 0x00, 0x61])).error).toBe('binario')
    expect(decodeText(Buffer.from([0xff, 0xfe, 0x00, 0x00, 0x61, 0x00, 0x00, 0x00])).error).toBe('binario')
    expect(decodeText(Buffer.from([0xff, 0xfe, 0x61])).error).toBe('binario')
  })

  it('exatamente 5 MB abre; 1 byte a mais → grande-demais com o tamanho', () => {
    const noLimite = arquivo('limite.txt', Buffer.alloc(MAX_BYTES, 'a'))
    expect(readTextFile(noLimite).ok).toBe(true)
    const acima = arquivo('acima.txt', Buffer.alloc(MAX_BYTES + 1, 'a'))
    expect(readTextFile(acima)).toMatchObject({ ok: false, error: 'grande-demais', size: MAX_BYTES + 1 })
  })

  it('arquivo que não existe → nao-encontrado; pasta → erro', () => {
    expect(readTextFile(path.join(dir, 'nao-existe.txt'))).toMatchObject({ ok: false, error: 'nao-encontrado' })
    fs.mkdirSync(path.join(dir, 'pasta.txt'))
    expect(readTextFile(path.join(dir, 'pasta.txt')).ok).toBe(false)
  })
})

describe('gravação atômica', () => {
  it('troca o conteúdo e não deixa temporário', () => {
    const f = arquivo('a.txt', 'antigo')
    writeAtomic(f, Buffer.from('novo'))
    expect(fs.readFileSync(f, 'utf8')).toBe('novo')
    expect(fs.readdirSync(dir)).toEqual(['a.txt'])
  })

  it('se o rename falhar, o temporário é apagado', () => {
    const alvo = path.join(dir, 'pasta')
    fs.mkdirSync(alvo)
    fs.writeFileSync(path.join(alvo, 'dentro.txt'), 'x') // pasta não vazia: não dá para trocar por um arquivo
    expect(() => writeAtomic(alvo, Buffer.from('novo'))).toThrow()
    expect(fs.readdirSync(dir)).toEqual(['pasta'])
  })
})

describe('arquivos abertos (createRegistry)', () => {
  it('abrir o mesmo caminho de novo devolve o mesmo id, relido do disco', () => {
    const f = arquivo('lista.txt', 'um')
    const r = createRegistry()
    const a = r.open(f)
    expect(a).toMatchObject({ ok: true, name: 'lista.txt', text: 'um', encoding: 'utf8' })
    fs.writeFileSync(f, 'dois')
    const b = r.open(f)
    expect(b.id).toBe(a.id)
    expect(b.text).toBe('dois')
    expect(r.open(arquivo('outra.txt', 'x')).id).not.toBe(a.id)
  })

  // Só no Windows: lá "LISTA.TXT" e "lista.txt" são o mesmo arquivo. O CI roda em Linux, que diferencia maiúsculas.
  it.runIf(process.platform === 'win32')('no Windows, o mesmo caminho com outras maiúsculas devolve o mesmo id', () => {
    const f = arquivo('lista.txt', 'um')
    const r = createRegistry()
    const a = r.open(f)
    expect(r.open(f.toUpperCase().replace(/^(.):/, (m) => m.toLowerCase())).id).toBe(a.id)
  })

  it('grava de volta no próprio arquivo: UTF-16 com CRLF continua UTF-16 com CRLF', () => {
    const original = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('linha 1\r\nlinha 2', 'utf16le')])
    const f = arquivo('u16.txt', original)
    const r = createRegistry()
    const a = r.open(f)
    const g = r.save(a.id, 'linha 1\nlinha 2\nlinha 3')
    expect(g).toMatchObject({ ok: true, encoding: 'utf16le' })
    expect(hex(fs.readFileSync(f))).toBe(hex(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('linha 1\r\nlinha 2\r\nlinha 3', 'utf16le')])))
  })

  it('windows-1252 continua windows-1252; com emoji passa para utf8 e o registro guarda isso', () => {
    const f = arquivo('w.txt', Buffer.from('caf\xe9\n', 'latin1'))
    const r = createRegistry()
    const a = r.open(f)
    expect(r.save(a.id, 'café\nação\n')).toMatchObject({ ok: true, encoding: 'windows1252' })
    expect(hex(fs.readFileSync(f))).toBe(hex(Buffer.from('caf\xe9\na\xe7\xe3o\n', 'latin1')))
    expect(r.save(a.id, 'café 😀\n')).toMatchObject({ ok: true, encoding: 'utf8' })
    expect(fs.readFileSync(f, 'utf8')).toBe('café 😀\n')
    // a próxima gravação já parte de utf8
    expect(r.save(a.id, 'ação\n')).toMatchObject({ ok: true, encoding: 'utf8' })
    expect(hex(fs.readFileSync(f))).toBe(hex(Buffer.from('ação\n', 'utf8')))
  })

  it('várias gravações seguidas funcionam (a data guardada acompanha a do disco)', () => {
    const f = arquivo('s.txt', 'a')
    const r = createRegistry()
    const { id } = r.open(f)
    for (const t of ['b', 'c', 'd']) expect(r.save(id, t).ok).toBe(true)
    expect(fs.readFileSync(f, 'utf8')).toBe('d')
  })

  it('arquivo mudado por fora → alterado-fora e nada é gravado; overwrite: true grava', () => {
    const f = arquivo('x.txt', 'meu')
    const r = createRegistry()
    const { id } = r.open(f)
    fs.writeFileSync(f, 'de outro programa')
    const novo = new Date(Date.now() + 5000)
    fs.utimesSync(f, novo, novo) // garante data diferente mesmo em disco com data grossa
    expect(r.save(id, 'minha edição')).toMatchObject({ ok: false, error: 'alterado-fora' })
    expect(fs.readFileSync(f, 'utf8')).toBe('de outro programa')
    expect(r.save(id, 'minha edição', { overwrite: true }).ok).toBe(true)
    expect(fs.readFileSync(f, 'utf8')).toBe('minha edição')
  })

  it('reload lê de novo e atualiza a data, e depois dá para gravar sem overwrite', () => {
    const f = arquivo('r.txt', 'v1')
    const r = createRegistry()
    const { id } = r.open(f)
    fs.writeFileSync(f, 'v2')
    const novo = new Date(Date.now() + 5000)
    fs.utimesSync(f, novo, novo)
    expect(r.reload(id)).toMatchObject({ ok: true, id, text: 'v2' })
    expect(r.save(id, 'v3').ok).toBe(true)
  })

  it('somente leitura → sem-permissao, sem gravar nem deixar temporário', () => {
    const f = arquivo('ro.txt', 'fixo')
    fs.chmodSync(f, 0o444)
    const r = createRegistry()
    const { id, readOnly } = r.open(f)
    expect(readOnly).toBe(true) // a interface já abre só para leitura
    expect(r.open(arquivo('rw.txt', 'livre')).readOnly).toBe(false)
    fs.rmSync(path.join(dir, 'rw.txt'))
    expect(r.save(id, 'tentativa')).toMatchObject({ ok: false, error: 'sem-permissao' })
    expect(r.save(id, 'tentativa', { overwrite: true })).toMatchObject({ ok: false, error: 'sem-permissao' })
    expect(fs.readFileSync(f, 'utf8')).toBe('fixo')
    expect(fs.readdirSync(dir)).toEqual(['ro.txt'])
    fs.chmodSync(f, 0o666)
  })

  it('id inventado → id-desconhecido; depois de fechar, o id deixa de valer e um novo é gerado', () => {
    const f = arquivo('c.txt', 'x')
    const r = createRegistry()
    expect(r.save('inventado', 'x')).toMatchObject({ ok: false, error: 'id-desconhecido' })
    expect(r.reload('inventado')).toMatchObject({ ok: false, error: 'erro' })
    const a = r.open(f)
    r.close(a.id)
    expect(r.save(a.id, 'y')).toMatchObject({ ok: false, error: 'id-desconhecido' })
    expect(fs.readFileSync(f, 'utf8')).toBe('x')
    expect(r.open(f).id).not.toBe(a.id)
  })

  it('nunca grava em outro caminho: um id só leva ao arquivo que foi aberto', () => {
    const a = arquivo('a.txt', 'a')
    const b = arquivo('b.txt', 'b')
    const r = createRegistry()
    const { id } = r.open(a)
    r.save(id, 'novo')
    expect(fs.readFileSync(a, 'utf8')).toBe('novo')
    expect(fs.readFileSync(b, 'utf8')).toBe('b')
  })

  it('arquivo apagado → nao-encontrado; com overwrite, recria', () => {
    const f = arquivo('sumiu.txt', 'x')
    const r = createRegistry()
    const { id } = r.open(f)
    fs.rmSync(f)
    expect(r.save(id, 'y')).toMatchObject({ ok: false, error: 'nao-encontrado' })
    expect(fs.existsSync(f)).toBe(false)
    expect(r.save(id, 'y', { overwrite: true }).ok).toBe(true)
    expect(fs.readFileSync(f, 'utf8')).toBe('y')
  })

  it('texto que não é string é recusado', () => {
    const r = createRegistry()
    const { id } = r.open(arquivo('t.txt', 'x'))
    expect(r.save(id, { not: 'string' })).toMatchObject({ ok: false, error: 'erro' })
  })

  it('falha ao abrir devolve caminho, nome e o erro', () => {
    const r = createRegistry()
    const f = path.join(dir, 'não existe.txt')
    expect(r.open(f)).toMatchObject({ ok: false, path: f, name: 'não existe.txt', error: 'nao-encontrado' })
    const grande = arquivo('grande.md', Buffer.alloc(MAX_BYTES + 10, 'a'))
    expect(r.open(grande)).toMatchObject({ ok: false, error: 'grande-demais', size: MAX_BYTES + 10 })
  })
})

describe('fila de entrega (createOpenQueue)', () => {
  const montar = () => {
    const enviados = []
    const abertos = []
    const fila = createOpenQueue({
      open: (c) => (abertos.push(c), { ok: true, path: c }),
      send: (lote) => enviados.push(lote.map((a) => a.path)),
    })
    return { fila, enviados, abertos }
  }
  const x = (n) => path.resolve(dir, n)

  it('antes da primeira chamada, os arquivos esperam; take() entrega todos e esvazia', () => {
    const { fila, enviados } = montar()
    fila.receive([x('a.txt')])
    fila.receive([x('b.txt'), x('c.txt')])
    expect(enviados).toEqual([])
    expect(fila.take().map((a) => a.path)).toEqual([x('a.txt'), x('b.txt'), x('c.txt')])
    expect(fila.take()).toEqual([])
  })

  it('depois do take(), os novos vão por send(), uma vez só', () => {
    const { fila, enviados } = montar()
    fila.take()
    fila.receive([x('a.txt')])
    fila.receive([x('b.txt')])
    expect(enviados).toEqual([[x('a.txt')], [x('b.txt')]])
    expect(fila.take()).toEqual([])
  })

  it('o mesmo arquivo esperando na fila não é entregue duas vezes', () => {
    const { fila } = montar()
    fila.receive([x('a.txt')])
    fila.receive([x('A.TXT')])
    expect(fila.take()).toHaveLength(1)
  })

  it('só lê o arquivo na hora de entregar', () => {
    const { fila, abertos } = montar()
    fila.receive([x('a.txt')])
    expect(abertos).toEqual([])
    fila.take()
    expect(abertos).toEqual([x('a.txt')])
  })

  it('reset(): enquanto a página recarrega, o que chega espera o próximo take()', () => {
    const { fila, enviados } = montar()
    fila.take()
    fila.reset()
    fila.receive([x('a.txt')])
    expect(enviados).toEqual([])
    expect(fila.take()).toHaveLength(1)
  })
})
