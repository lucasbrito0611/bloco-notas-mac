// Novidades de cada versão, mostradas na janela "Novidades" depois que o app se atualiza.
// Escreva para quem usa o app, não para quem programa. A versão mais nova fica em cima.
// Antes de `npm version`, adicione aqui a entrada da versão nova: sem ela os testes falham e o release não sai.
export const CHANGELOG = [
  {
    version: '1.10.0',
    items: [
      'Nova janela de Configurações. Abra com Ctrl+, (Ctrl e vírgula), pela paleta de comandos (Ctrl+Shift+P) ou pelo botão Configurações no pé da barra de pastas.',
      'Veja todos os atalhos de teclado num lugar só e troque os que quiser: clique no atalho e aperte as teclas novas. Se a combinação já for usada por outra coisa, o Notas avisa e pergunta se você quer trocar.',
      'Os cabeçalhos agora têm atalho à vista: o menu Aa mostra Ctrl+Alt+1 (Título), Ctrl+Alt+2 (Cabeçalho), Ctrl+Alt+3 (Subcabeçalho) e Ctrl+Alt+0 (Corpo), e esses atalhos passaram a funcionar no teclado brasileiro (ABNT2). Os atalhos de múltiplos cursores com Ctrl+Alt também.',
      'Deixe as notas do seu jeito: escolha a fonte, o tamanho do texto, o espaçamento entre as linhas, a largura do texto, o tema (claro, escuro ou igual ao Windows) e a cor de destaque, que pode ser uma da lista ou uma cor sua, digitada em hexadecimal (como #1E90FF) ou em RGB. Também dá para desligar o título automático na primeira linha, a prévia na lista e a data no topo da nota, e escolher uma fonte de máquina de escrever para os arquivos .txt e .md.',
    ],
  },
  {
    version: '1.9.0',
    items: [
      'Agora o Notas abre arquivos de texto (.txt) e Markdown (.md). Clique com o botão direito no arquivo, escolha "Abrir com" e depois Notas. O que você escrever é salvo no próprio arquivo, como no Bloco de Notas.',
      'O botão "Salvar nas notas" copia o texto do arquivo para uma nota nova. Se outro programa mudar o arquivo enquanto ele está aberto, o Notas avisa e você escolhe qual versão manter.',
      'Para abrir esses arquivos sempre no Notas, escolha-o em Configurações › Aplicativos › Aplicativos padrão.',
      'O Notas ficou mais leve: o download é menor, o app ocupa menos espaço no computador e não mostra mais uma janela vazia ao abrir.',
    ],
  },
  {
    version: '1.8.0',
    items: [
      'Clique com o botão direito numa nota para fixar, mover para outra pasta, duplicar ou apagar. Também dá para arrastar a nota até uma pasta e escolher como a lista é ordenada (por edição, criação ou título).',
      'Exporte a nota aberta como PDF, Markdown ou texto, e imprima, pela paleta de comandos (Ctrl+Shift+P). Para imprimir direto, use Ctrl+Alt+P.',
      'Links nas notas: cole um endereço sobre um texto selecionado e ele vira link. Para abrir, segure Ctrl e clique.',
      'Suas notas ficam mais protegidas: o app salva antes de fechar, guarda uma cópia se o arquivo de notas for danificado e só abre uma janela por vez.',
    ],
  },
  {
    version: '1.7.0',
    items: [
      'Novos atalhos no estilo do VS Code para editar mais rápido: mover, duplicar, apagar ou selecionar linhas inteiras, recuar texto e ajustar o zoom do editor.',
      'Múltiplos cursores e seleção de trechos iguais com Ctrl+D, Ctrl+Alt+L, Alt+Clique e setas com Ctrl+Alt.',
      'Localizar e substituir dentro da nota aberta com Ctrl+F e Ctrl+H (e busca em todas as notas com Ctrl+Shift+F).',
      'Ir rápido para qualquer nota com Ctrl+P, paleta de comandos com Ctrl+Shift+P e histórico de navegação com Alt+←/→.',
    ],
  },
  {
    version: '1.6.0',
    items: [
      'Visual novo, mais parecido com o Notas do Mac: letras novas, ícones mais finos e texto ocupando a largura toda.',
      'A barra de pastas começa escondida. Abra pelo botão no canto de cima, e o app lembra se você deixou aberta.',
      'A busca agora fica no meio da barra de cima, e os botões de apagar e de nova nota ficam em cima da lista.',
    ],
  },
  {
    version: '1.5.0',
    items: [
      'O app ficou mais suave: a barra de pastas desliza ao abrir e fechar, e as notas se movem com animação ao apagar, fixar ou mudar de lugar.',
      'Agora, sempre que o Notas for atualizado, esta janela mostra o que há de novo. Para rever, clique em "Novidades", embaixo da barra de pastas.',
    ],
  },
  {
    version: '1.4.0',
    items: ['Exportar e importar as notas num arquivo .notas, para levar tudo para outro computador.'],
  },
  {
    version: '1.3.0',
    items: [
      'Lixeira: notas apagadas vão para "Apagadas Recentemente" e podem ser recuperadas por 30 dias.',
      'O app libera espaço sozinho, apagando imagens e arquivos que nenhuma nota usa mais.',
    ],
  },
  {
    version: '1.2.0',
    items: ['Atualizar ficou mais fácil: o app pergunta antes, mostra quanto falta para baixar e abre de novo sozinho.'],
  },
  {
    version: '1.1.0',
    items: ['Imagens, arquivos anexos e tabelas nas notas.', 'O app avisa quando sai uma versão nova.'],
  },
  {
    version: '1.0.2',
    items: ['Ficou mais fácil baixar o instalador da versão mais recente.'],
  },
  {
    version: '1.0.1',
    items: ['Correções no instalador.'],
  },
  {
    version: '1.0.0',
    items: ['Primeira versão: pastas, notas fixadas, busca, lista de verificação e formatação de texto.'],
  },
]

const parse = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? '') ? v.split('.').map(Number) : null)

// Compara número a número: como texto, "1.10.0" viria antes de "1.9.0".
export function compareVersions(a, b) {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

// O que mostrar ao abrir: as entradas depois da última versão vista, até a atual, da mais nova para a mais antiga.
// Na primeira instalação (nada visto ainda) e fora do app (versão "web"), não mostra nada.
export function newsSince(changelog, lastSeen, current) {
  if (!parse(lastSeen) || !parse(current)) return []
  return changelog
    .filter((e) => compareVersions(e.version, lastSeen) > 0 && compareVersions(e.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
}
