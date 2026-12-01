// Abrir e gravar arquivos .txt e .md do disco (o que o Windows manda abrir). Sem dependência do Electron, para poder ser testado.
//
// Estes arquivos NÃO entram no notes.json: são editados como texto simples e gravados de volta no próprio arquivo,
// com a mesma codificação e a mesma quebra de linha de antes (como o Bloco de Notas faz).
// O contrato com a interface está em src/arquivoExterno.d.ts.
const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')

const EXTENSIONS = ['.txt', '.md']
// Arquivo grande trava o editor: acima disso, nem tentamos abrir.
const MAX_BYTES = 5 * 1024 * 1024

// ---------- argumentos da linha de comando ----------

// Devolve só os argumentos que são caminhos de arquivos .txt/.md, como caminhos absolutos.
// - argv[0] é o executável. Rodando com `electron .` (isDev), argv[1] é a pasta do app.
// - Opções (--dev, --allow-file-access-from-files, ...) começam com "-" e são ignoradas: o Chromium pode acrescentar as suas.
// - cwd: pasta de quem chamou, para resolver caminhos relativos (a segunda instância manda a dela).
// - exists: filtro opcional (injetável nos testes). O main não usa: arquivo que sumiu deve aparecer como erro, não ser ignorado.
// O app só roda no Windows, então os caminhos são sempre lidos no formato do Windows (e o teste roda em qualquer sistema).
function filesFromArgv(argv, { isDev = false, cwd, exists } = {}) {
  const win = path.win32
  const found = new Map() // chave sem maiúsculas → caminho, para não repetir o mesmo arquivo
  for (const arg of (argv || []).slice(isDev ? 2 : 1)) {
    if (typeof arg !== 'string' || !arg || arg.startsWith('-')) continue
    if (!EXTENSIONS.includes(win.extname(arg).toLowerCase())) continue
    const full = cwd ? win.resolve(cwd, arg) : win.resolve(arg)
    if (exists && !exists(full)) continue
    if (!found.has(full.toLowerCase())) found.set(full.toLowerCase(), full)
  }
  return [...found.values()]
}

// ---------- codificação ----------

// windows-1252 é igual ao Latin-1, menos nos bytes 0x80 a 0x9F (€, “, ”, …). O Buffer do Node não tem esse encoder,
// então a tabela fica aqui. Os 5 bytes sem desenho (0x81, 0x8D, 0x8F, 0x90, 0x9D) viram o caractere de controle de mesmo número,
// como no padrão WHATWG; assim todo byte volta como veio.
const CP1252_ALTO = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
]
const CP1252_BYTE = new Map(CP1252_ALTO.map((codigo, i) => [codigo, 0x80 + i]))

const decodificarWindows1252 = (buf) =>
  buf.toString('latin1').replace(/[\x80-\x9f]/g, (c) => String.fromCharCode(CP1252_ALTO[c.charCodeAt(0) - 0x80]))

// null se algum caractere não existe em windows-1252 (emoji, escrita não latina...).
function codificarWindows1252(texto) {
  const bytes = Buffer.allocUnsafe(texto.length)
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i)
    const b = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : CP1252_BYTE.get(c)
    if (b === undefined) return null
    bytes[i] = b
  }
  return bytes
}

const BOM_UTF8 = Buffer.from([0xef, 0xbb, 0xbf])
const BOM_UTF16LE = Buffer.from([0xff, 0xfe])
const utf8Estrito = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }) // ignoreBOM: não engole um BOM que faça parte do texto

const binario = (message) => ({ ok: false, error: 'binario', message })

// Detecta a codificação e a quebra de linha. Texto devolvido com "\n". ok: false = não é um arquivo de texto que a gente edite.
function decodeText(buf) {
  let texto
  let encoding

  if (buf[0] === 0xfe && buf[1] === 0xff) {
    return binario('Este arquivo usa UTF-16 invertido (big-endian), que o Notas não edita.')
  }
  if (buf[0] === BOM_UTF16LE[0] && buf[1] === BOM_UTF16LE[1]) {
    if (buf.length % 2 !== 0) return binario('O arquivo não é um texto válido.')
    texto = buf.subarray(2).toString('utf16le')
    // UTF-32 também começa com FF FE, mas tem caracteres nulos.
    if (texto.includes('\0')) return binario('O arquivo não é um texto.')
    encoding = 'utf16le'
  } else {
    if (buf.includes(0)) return binario('O arquivo parece não ser um texto (tem bytes nulos).')
    const temBom = buf.subarray(0, 3).equals(BOM_UTF8)
    try {
      texto = utf8Estrito.decode(temBom ? buf.subarray(3) : buf)
      encoding = temBom ? 'utf8bom' : 'utf8'
    } catch {
      // Não é UTF-8 válido: o jeito antigo do Windows. Lê o arquivo inteiro (inclusive um "BOM" falso), que volta igual.
      texto = decodificarWindows1252(buf)
      encoding = 'windows1252'
    }
  }

  // "\r\n" se for a maioria das quebras; senão "\n" (inclusive arquivo sem quebra nenhuma).
  const crlf = (texto.match(/\r\n/g) || []).length
  const lf = (texto.match(/\n/g) || []).length - crlf
  const eol = crlf > lf ? '\r\n' : '\n'
  return { ok: true, text: texto.replace(/\r\n/g, '\n'), encoding, eol }
}

// O contrário de decodeText: devolve { buffer, encoding }. A codificação pode mudar: um arquivo windows-1252
// que ganhou um caractere que não cabe nele (ex.: emoji) é gravado em UTF-8, e quem chamou deve guardar a nova.
function encodeText(texto, { encoding, eol }) {
  // Primeiro tudo vira "\n", depois "\n" vira a quebra do arquivo: nunca sai "\r\r\n".
  let corpo = texto.replace(/\r\n/g, '\n')
  if (eol === '\r\n') corpo = corpo.replace(/\n/g, '\r\n')

  if (encoding === 'windows1252') {
    const bytes = codificarWindows1252(corpo)
    if (bytes) return { buffer: bytes, encoding }
    encoding = 'utf8'
  }
  if (encoding === 'utf16le') return { buffer: Buffer.concat([BOM_UTF16LE, Buffer.from(corpo, 'utf16le')]), encoding }
  if (encoding === 'utf8bom') return { buffer: Buffer.concat([BOM_UTF8, Buffer.from(corpo, 'utf8')]), encoding }
  return { buffer: Buffer.from(corpo, 'utf8'), encoding: 'utf8' }
}

// ---------- disco ----------

const MENSAGENS = {
  ENOENT: 'O arquivo não foi encontrado.',
  ENOTDIR: 'O arquivo não foi encontrado.',
  EACCES: 'Sem permissão para acessar o arquivo.',
  EPERM: 'Sem permissão para acessar o arquivo (ou ele está em uso por outro programa).',
  EBUSY: 'O arquivo está em uso por outro programa.',
  EISDIR: 'Isso é uma pasta, não um arquivo.',
}

const erroDoDisco = (err) => ({
  error: err.code === 'ENOENT' || err.code === 'ENOTDIR' ? 'nao-encontrado' : err.code === 'EACCES' || err.code === 'EPERM' ? 'sem-permissao' : 'erro',
  message: MENSAGENS[err.code] || `Não foi possível acessar o arquivo (${err.code || err.message}).`,
})

// Lê e decodifica um arquivo. { ok: true, text, encoding, eol, mtimeMs } ou { ok: false, error, size?, message }.
// Usa o mesmo descritor para ver o tamanho, a data e o conteúdo: tudo é do mesmo instante, e arquivo enorme nunca vai para a memória.
function readTextFile(file) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const st = fs.fstatSync(fd)
    if (!st.isFile()) return { ok: false, error: 'erro', message: MENSAGENS.EISDIR }
    const grande = (size) => ({
      ok: false,
      error: 'grande-demais',
      size,
      message: `O arquivo tem ${(size / 1024 / 1024).toFixed(1)} MB e o limite é ${MAX_BYTES / 1024 / 1024} MB.`,
    })
    if (st.size > MAX_BYTES) return grande(st.size)
    const buf = fs.readFileSync(fd)
    if (buf.length > MAX_BYTES) return grande(buf.length) // cresceu enquanto lia
    const r = decodeText(buf)
    // No Windows, "somente leitura" aparece como falta do bit de escrita: a interface já abre o arquivo só para leitura.
    return r.ok ? { ...r, mtimeMs: st.mtimeMs, readOnly: !(st.mode & 0o200) } : r
  } catch (err) {
    return { ok: false, ...erroDoDisco(err) }
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// Troca o arquivo pelo novo. Antivírus e indexador do Windows às vezes seguram o arquivo por um instante: tenta algumas vezes.
function renomear(de, para) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return fs.renameSync(de, para)
    } catch (err) {
      if (tentativa >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err
      dormir(40 * tentativa)
    }
  }
}

// Grava de forma atômica, como saveNotes em storage.cjs: temporário NA MESMA PASTA (rename entre discos não é atômico),
// fsync e rename. Se algo falhar, o arquivo antigo continua inteiro e o temporário é apagado. Lança o erro.
function writeAtomic(file, buffer) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(4).toString('hex')}.tmp`)
  let fd
  try {
    fd = fs.openSync(tmp, 'wx') // 'wx': nunca sobrescreve um arquivo que já exista
    fs.writeFileSync(fd, buffer)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = undefined
    renomear(tmp, file)
  } catch (err) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {}
    }
    try {
      fs.rmSync(tmp, { force: true })
    } catch {}
    throw err
  }
}

// ---------- arquivos abertos nesta sessão ----------

// O principal só grava em arquivos que ele mesmo abriu: a interface fala por id, nunca por caminho.
function createRegistry() {
  const porId = new Map() // id → { path, encoding, eol, mtimeMs }
  const idPorCaminho = new Map() // caminho sem maiúsculas → id (o Windows não diferencia)

  // Lê do disco e guarda. Abrir o mesmo caminho de novo devolve o mesmo id, com o texto relido.
  function open(arquivo) {
    const full = path.resolve(arquivo)
    const name = path.basename(full)
    const r = readTextFile(full)
    if (!r.ok) {
      const { ok, ...falha } = r
      return { ok: false, path: full, name, ...falha }
    }
    const chave = full.toLowerCase()
    let id = idPorCaminho.get(chave)
    if (!id) {
      id = crypto.randomUUID()
      idPorCaminho.set(chave, id)
    }
    porId.set(id, { path: full, encoding: r.encoding, eol: r.eol, mtimeMs: r.mtimeMs })
    return { ok: true, id, path: full, name, text: r.text, encoding: r.encoding, eol: r.eol, mtimeMs: r.mtimeMs, readOnly: r.readOnly }
  }

  function save(id, texto, { overwrite = false } = {}) {
    const entrada = porId.get(id)
    if (!entrada) return { ok: false, error: 'id-desconhecido', message: 'Este arquivo não está aberto.' }
    if (typeof texto !== 'string') return { ok: false, error: 'erro', message: 'Texto inválido.' }

    // Se o arquivo é um atalho (link simbólico), o rename trocaria o atalho em vez do arquivo: grava no destino.
    let alvo = entrada.path
    try {
      alvo = fs.realpathSync(alvo)
    } catch {}

    let st = null
    try {
      st = fs.statSync(alvo)
    } catch (err) {
      // Sumiu do disco: só recria se a interface confirmou (overwrite).
      if (err.code !== 'ENOENT' || !overwrite) return { ok: false, ...erroDoDisco(err) }
    }
    if (st) {
      if (!st.isFile()) return { ok: false, error: 'erro', message: MENSAGENS.EISDIR }
      if (!overwrite && st.mtimeMs !== entrada.mtimeMs) {
        return { ok: false, error: 'alterado-fora', message: 'Outro programa mudou este arquivo depois que o Notas o abriu.' }
      }
      // No Windows, "somente leitura" aparece como falta do bit de escrita.
      if (!(st.mode & 0o200)) return { ok: false, error: 'sem-permissao', message: 'O arquivo é somente leitura.' }
    }

    const { buffer, encoding } = encodeText(texto, entrada)
    try {
      writeAtomic(alvo, buffer)
      const mtimeMs = fs.statSync(alvo).mtimeMs
      entrada.mtimeMs = mtimeMs
      entrada.encoding = encoding // pode ter virado utf8 se entrou um caractere que não cabe em windows-1252
      return { ok: true, mtimeMs, encoding }
    } catch (err) {
      return { ok: false, ...erroDoDisco(err) }
    }
  }

  function reload(id) {
    const entrada = porId.get(id)
    if (!entrada) {
      // ErroAbrir não tem 'id-desconhecido': usa 'erro' com mensagem.
      return { ok: false, path: '', name: '', error: 'erro', message: 'Este arquivo não está aberto.' }
    }
    return open(entrada.path)
  }

  function close(id) {
    const entrada = porId.get(id)
    if (!entrada) return
    porId.delete(id)
    idPorCaminho.delete(entrada.path.toLowerCase())
  }

  return { open, save, reload, close }
}

// ---------- fila de entrega ----------

// A interface pode ainda não ter carregado quando o Windows manda um arquivo (e selecionar vários arquivos no Explorer
// abre um processo por arquivo). Os caminhos esperam numa fila até a interface chamar take(); depois disso, vão direto por send().
// Tudo roda de forma síncrona no processo principal, então um arquivo ou está na fila (e sai no take) ou já foi enviado: nunca os dois.
// open(caminho) lê o arquivo só na hora de entregar; send(lista) manda para a interface.
function createOpenQueue({ open, send }) {
  const chave = (p) => path.resolve(p).toLowerCase()
  let fila = []
  let pronta = false

  const esvaziar = () => {
    const lote = fila
    fila = []
    return lote.map(open)
  }

  return {
    // Chega arquivo (primeira abertura ou segunda instância). O mesmo caminho esperando na fila não é repetido.
    receive(caminhos) {
      for (const caminho of caminhos) {
        fila = fila.filter((c) => chave(c) !== chave(caminho))
        fila.push(caminho)
      }
      if (pronta && fila.length) send(esvaziar())
    },
    // A interface carregou e pede o que esperava.
    take() {
      pronta = true
      return esvaziar()
    },
    // A página começou a recarregar: o que chegar agora espera o próximo take().
    reset() {
      pronta = false
    },
  }
}

module.exports = {
  EXTENSIONS,
  MAX_BYTES,
  filesFromArgv,
  decodeText,
  encodeText,
  readTextFile,
  writeAtomic,
  createRegistry,
  createOpenQueue,
}
