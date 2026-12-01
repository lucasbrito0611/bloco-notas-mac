// Contrato: abrir e editar arquivos de texto do disco (.txt e .md) dentro do Notas.
// Só tipos, sem lógica. Quem implementa: electron/ (processo principal) e src/App.jsx (interface).
//
// Fluxo:
// 1. O Windows abre o Notas com o caminho do arquivo (duplo clique, "Abrir com").
//    Se o app já estiver aberto, a segunda instância repassa o caminho para a primeira.
// 2. O processo principal lê, decodifica e guarda o arquivo numa fila (a interface pode ainda não ter carregado).
// 3. A interface pega a fila com takeOpenFiles() ao carregar; os que chegarem depois vêm por onOpenFiles().
// 4. A interface edita o texto e grava com saveTextFile(id, texto). O caminho nunca vem da interface:
//    o principal só grava em arquivos que ele mesmo abriu (mapa id → caminho).
// 5. Esses arquivos NÃO entram no notes.json, na busca, no .notas nem no mergeData.

/** Codificação detectada ao ler; a mesma é usada ao gravar. */
export type Codificacao = 'utf8' | 'utf8bom' | 'utf16le' | 'windows1252'

/** Arquivo aberto com sucesso. */
export interface ArquivoAberto {
  ok: true
  /** Identifica o arquivo nesta sessão (gerado pelo principal). Abrir o mesmo caminho de novo devolve o mesmo id. */
  id: string
  /** Caminho absoluto (só para mostrar ao usuário). */
  path: string
  /** Nome com extensão, ex.: "lista.txt". */
  name: string
  /** Conteúdo decodificado, com quebras de linha normalizadas para "\n". */
  text: string
  encoding: Codificacao
  /** Quebra de linha original, mantida ao gravar. */
  eol: '\r\n' | '\n'
  /** Data de modificação no disco quando foi lido/gravado pela última vez. */
  mtimeMs: number
  /** O arquivo é somente leitura no disco: a interface já abre só para leitura (gravar daria 'sem-permissao'). */
  readOnly: boolean
}

export type ErroAbrir = 'nao-encontrado' | 'grande-demais' | 'binario' | 'sem-permissao' | 'erro'

/** Arquivo que o Windows mandou abrir, mas não deu para abrir. */
export interface FalhaAbrir {
  ok: false
  path: string
  name: string
  error: ErroAbrir
  /** Tamanho em bytes, quando error = 'grande-demais'. */
  size?: number
  message?: string
}

export type ResultadoAbrir = ArquivoAberto | FalhaAbrir

export interface OpcoesGravar {
  /** true = gravar mesmo se o arquivo mudou no disco desde a última leitura. */
  overwrite?: boolean
}

export type ResultadoGravar =
  | { ok: true; mtimeMs: number; encoding: Codificacao }
  | {
      ok: false
      /** 'alterado-fora': outro programa mudou o arquivo; a interface oferece recarregar ou sobrescrever. */
      error: 'alterado-fora' | 'nao-encontrado' | 'sem-permissao' | 'id-desconhecido' | 'erro'
      message?: string
    }

/** Métodos novos em window.notesApi (preload.cjs + fallback vazio em src/main.jsx). */
export interface NotesApiArquivos {
  /** Devolve e esvazia a fila de arquivos pedidos pelo Windows. Chamar uma vez ao carregar. */
  takeOpenFiles(): Promise<ResultadoAbrir[]>
  /** Arquivos pedidos depois que a interface carregou (ex.: duplo clique com o app aberto). Devolve a função para cancelar. */
  onOpenFiles(callback: (arquivos: ResultadoAbrir[]) => void): () => void
  /** Grava o texto (com "\n") no arquivo, com a codificação e quebra de linha originais e gravação atômica. */
  saveTextFile(id: string, text: string, options?: OpcoesGravar): Promise<ResultadoGravar>
  /** Lê de novo do disco (ex.: depois de 'alterado-fora', para recarregar). */
  reloadTextFile(id: string): Promise<ResultadoAbrir>
  /** A interface fechou o arquivo; o principal esquece o id. */
  closeTextFile(id: string): Promise<void>
}
