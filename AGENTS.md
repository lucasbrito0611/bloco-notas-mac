# AGENTS.md

Guia para agentes de IA (e pessoas) que forem trabalhar neste projeto.

## O que é

**Notas**: um clone do app Notas do Mac para Windows. O objetivo é recriar a experiência do Notas (simples, rápido, organizado) porque o Bloco de Notas do Windows é limitado e as alternativas existentes não têm essa cara. O porquê completo está no [README.md](README.md).

- Repositório: https://github.com/lucasbrito0611/bloco-notas-mac (público, branch única `main`)
- Dono: Lucas Brito. Ele vem do desenvolvimento web e este é o primeiro app de desktop dele, então explique decisões com comparações com a web.
- Idioma: interface, README, mensagens de commit e comentários do código em **português**.

## Stack

| Peça | Papel |
|---|---|
| Electron | Transforma a interface web num app de desktop (Chromium + Node) |
| React 18 | Interface |
| TipTap 3 | Editor de texto rico (por cima do ProseMirror) |
| Vite | Build do frontend para `dist/` |
| electron-builder | Gera o instalador `.exe` (NSIS) em `release/` |
| electron-updater | Atualização automática pelo GitHub Releases |

Escolhemos Electron em vez de Tauri porque é tudo JavaScript e não exige Rust nem Build Tools do Visual Studio. Migrar para Tauri depois é barato: só `electron/` precisaria ser reescrito.

## Estrutura

```
electron/main.cjs         processo principal: janela, notes.json, anexos, protocolo notas:// e atualizações
electron/preload.cjs      ponte segura (contextBridge) que expõe window.notesApi para a interface
electron/attachments.cjs  nomes de arquivo e conversão notas://anexos/<arquivo> → caminho (sem Electron, testável)
electron/backup.cjs       gera e lê o arquivo .notas de exportar/importar (sem Electron, testável)
electron/storage.cjs      ler e gravar o notes.json com segurança: arquivo danificado, .tmp, backup (sem Electron, testável)
electron/exportNote.cjs   exportar UMA nota: JSON do TipTap → Markdown/texto, HTML de impressão, nomes de arquivo (sem Electron, testável)
electron/printNote.cjs    PDF e impressão de uma nota numa janela escondida (usa Electron)
electron/openFile.cjs     arquivos .txt/.md abertos pelo Windows: argv, codificação, quebra de linha, gravação atômica, registro de ids e fila (sem Electron, testável)
src/App.jsx               a interface: pastas, lista de notas, editor, menus, aviso de atualização e o switch das ações de atalho do App
src/components/           FindBar (localizar/substituir), PaletteModal (Ctrl+P e Ctrl+Shift+P), ContextMenu (clique direito e ordenação)
src/components/SettingsModal.jsx  janela de Configurações: aba Atalhos (ver, gravar, conflitos, restaurar) e aba Aparência (com prévia)
src/components/FileEditor.jsx, useOpenFiles.js  editor dos arquivos .txt/.md e controle de gravação deles
src/arquivos.js           lógica pura dos arquivos abertos: pasta virtual, estados, quando gravar, mensagens
src/arquivoExterno.d.ts   contrato (só tipos) entre o processo principal e a interface para os arquivos .txt/.md
src/notes.js              lógica pura das notas: título, prévia, nota vazia, datas, busca, ordenação, grupos, pastas, mover, duplicar, lixeira
src/updates.js            estados do fluxo de atualização (modal, botão, download, instalação)
src/atalhos.js            registro dos atalhos personalizáveis (ACTIONS, FIXED_SHORTCUTS), teclas, validação, conflitos, actionForEvent
src/atalhosApp.js         atalhos do lado da interface: qual ação do App uma tecla dispara (globalActionFor) e a lógica da aba Atalhos
src/configuracoes.js      aparência: opções, padrão, normalizar, ler/gravar no localStorage e applyAppearance (variáveis CSS e data-* no <html>)
src/configuracoes.d.ts    contrato (só tipos) das Configurações: Settings, SettingsApi, atalhos, props da janela
src/useConfiguracoes.js   hook useSettings: estado das Configurações, grava a cada mudança e aplica a aparência
src/changelog.js          novidades de cada versão (janela "Novidades") e comparação de versões
src/motion.js             animações: lista que se reorganiza (FLIP) e nota que recolhe ao ser apagada
src/editor/extensions.js  lista de extensões do TipTap, usada pelo app e pelos testes
src/editor/attachment.js  nó "attachment" (cartão de PDF, planilha etc.)
src/editor/link.js        links: só http/https/mailto, autolink, Ctrl+clique para abrir, cursor de mãozinha
src/editor/blocks.js      atalhos de linhas e blocos no estilo do VS Code (mover, duplicar, apagar, selecionar linha)
src/editor/multiCursor.js múltiplos cursores (Ctrl+D, Ctrl+Alt+L, Alt+Clique...)
src/editor/search.js      localizar e substituir dentro da nota
src/editor/indent.js      recuo com Ctrl+] e Ctrl+[
src/editor/shortcuts.js   extensão CustomShortcuts: roda as ações do editor pela tecla escolhida e engole as teclas antigas
src/editor/plainText.js   texto simples ↔ documento do TipTap (uma linha = um parágrafo) e extensões do editor de arquivos
src/editor/docText.js     mapeia texto plano ↔ posições do ProseMirror (usado pela busca e pelos cursores)
src/styles.css            visual, com tokens de cor em :root e tema escuro via prefers-color-scheme
src/main.jsx              entrada do React; fora do Electron, cai num notesApi que usa localStorage
tests/                    testes unitários (Vitest)
build/icon.svg            fonte do ícone (desenho original, inspirado no Notas)
build/make-icon.cjs       gera build/icon.ico e build/icon.png a partir do SVG
build/installer.nsh       registra o Notas para .txt e .md ("Abrir com", Aplicativos padrão) ao instalar e desfaz ao desinstalar
.github/workflows/test.yml     roda os testes e o build em todo push na main e em PRs
.github/workflows/release.yml  roda os testes e, se passarem, gera e publica o instalador quando uma tag v* é enviada
```

A comunicação interface ↔ disco é feita por IPC: `window.notesApi.save(data)` → `ipcMain.handle('notes:save')`. É o equivalente local de um `fetch` para uma API.

API exposta em `window.notesApi`: `load`, `save`, `saveAttachment({ name, type, bytes })`, `openAttachment(url)`, `cleanupAttachments(urlsEmUso)`, `exportNotes(data, urlsEmUso)`, `importNotes()`, `exportNote(formato, { title, html, doc })` (formato `'pdf' | 'md' | 'txt'`), `printNote({ title, html, doc })`, `onBeforeClose(callback)`, `confirmClose()`, `version`, `getUpdate`, `downloadUpdate`, `installUpdate`, `onUpdate(callback)`, `setTheme(modo)` (`'auto' | 'claro' | 'escuro'`, troca o `nativeTheme.themeSource`), e para os arquivos .txt/.md: `takeOpenFiles()`, `onOpenFiles(callback)`, `saveTextFile(id, texto, { overwrite })`, `reloadTextFile(id)`, `closeTextFile(id)` (tipos em `src/arquivoExterno.d.ts`). Todo método novo precisa de uma versão vazia em `src/main.jsx` (o `notesApi` de fallback), senão o `npm run dev` no navegador quebra.

Coloque lógica nova que não dependa de React ou Electron em `src/notes.js` (ou em `electron/attachments.cjs`, se for do lado do disco) e escreva testes para ela.

## Dados

- Todas as notas e pastas ficam num único arquivo: `%APPDATA%\Notas\notes.json`.
- Formato: `{ folders: [{ id, name }], notes: [{ id, folderId, pinned, createdAt, updatedAt, html, text, deletedAt? }] }`.
- `html` é o conteúdo do TipTap; `text` é o texto puro, usado para título, prévia e busca.
- A pasta com id `notes` é a padrão e não pode ser apagada; apagar outra pasta move as notas para ela.
- A gravação usa arquivo temporário + `fsync` + rename para não corromper o JSON (`saveNotes` em `storage.cjs`).
- Anexos (imagens e arquivos) ficam em `%APPDATA%\Notas\anexos\<8 caracteres aleatórios>-<nome>`. A nota guarda só o endereço `notas://anexos/<arquivo>`, servido pelo `protocol.handle` em `main.cjs`.
- Imagens viram `<img src="notas://...">`; outros arquivos viram `<div data-attachment data-src data-name data-size>`, que abre com duplo clique (`shell.openPath`).
- Uma nota só é "vazia" (e some ao trocar de nota) se não tiver texto, imagem, anexo nem tabela (`isBlank` em `notes.js`).
- Não existe nuvem nem conta. Sincronização seria um recurso novo.

### Lixeira ("Apagadas Recentemente")

- Apagar uma nota não remove nada: só grava `deletedAt` (data em ms) e tira o `pinned`. A nota mantém o `folderId` de origem.
- `TRASH` (`'__trash__'`) é uma pasta virtual. `filterNotes` mostra notas com `deletedAt` **só** nela; em todas as outras pastas, na contagem e na busca, elas não aparecem. Use sempre `filterNotes`/`countNotes` em vez de filtrar `data.notes` na mão.
- A pasta "Apagadas Recentemente" só aparece na barra lateral quando tem alguma nota, como no Mac.
- No lixo, a nota abre só para leitura (`editable: false`) com o botão **Recuperar** (`restoreNote`), que devolve a nota para a pasta de origem, ou para "Notas" se essa pasta foi apagada.
- No lixo, o botão de lixeira apaga de vez (`deleteForever`), com confirmação. "Esvaziar" apaga todas (`emptyTrash`).
- Ao abrir o app, `purgeTrash` apaga de vez o que está no lixo há mais de 30 dias (`TRASH_DAYS`).
- Apagar uma pasta continua movendo as notas dela para "Notas", e não para o lixo.

### Exportar e importar (arquivo `.notas`)

É o jeito de levar as notas para outro computador, sem conta nem nuvem. Os botões ficam no pé da barra lateral.

- O `.notas` é um `.zip` (biblioteca `adm-zip`) com o `notes.json` e a pasta `anexos/`, só com os anexos que alguma nota usa. Gerado e lido em `electron/backup.cjs`.
- Importar copia os anexos para a pasta `anexos` (sem sobrescrever os que já existem, porque o nome tem prefixo aleatório e é o mesmo arquivo) e devolve as notas para a interface, que junta com as atuais usando `mergeData` em `notes.js`.
- `mergeData`: nota que não existe aqui entra; se a mesma nota (mesmo `id`) existe dos dois lados, fica a que mudou por último (o maior entre `updatedAt` e `deletedAt`). Pastas com o mesmo id ou o mesmo nome viram uma só; nota de pasta inexistente vai para "Notas".
- Importar nunca apaga nada. Uma nota apagada de vez aqui volta se estiver no arquivo importado.
- Depois de importar, o editor é recriado (`key` com o contador `imports`) para mostrar a versão nova da nota aberta.

### Proteção dos dados (`electron/storage.cjs`)

Regra de ouro: **nunca sobrescrever um arquivo ruim, nem a última cópia boa, sem guardar uma cópia antes.**

- `readNotes` devolve um `status`: `vazio` (primeira execução), `ok`, `recuperado` (o `notes.json` estava ruim, mas o `notes.json.tmp` de uma gravação interrompida era válido), `corrompido` (copiado para `notes.corrompido-<data-hora>.json` e o app abre com o caderno inicial) ou `erro` (nem a cópia foi possível: nada é gravado nessa sessão).
- Arquivos na pasta de dados: `notes.backup.json` (cópia do arquivo válido, uma por abertura do app), `notes.backup-antigo-<data-hora>.json` (o backup anterior, guardado quando o arquivo estraga) e `notes.corrompido-<data-hora>.json`. O app nunca apaga esses arquivos; a limpeza de anexos também não apaga os anexos que eles citam.
- **Instância única** (`requestSingleInstanceLock`): a segunda abertura só traz a primeira janela para a frente. Duas instâncias gravariam o mesmo `notes.json` uma por cima da outra.
- **Fechar a janela**: o primeiro `close` é cancelado, o `main.cjs` manda `app:before-close`, a interface grava na hora (`dataRef.current`) e chama `confirmClose()`. Se a interface não responder em 2 s, a janela fecha mesmo assim. Isso cobre os 300 ms de atraso do salvamento automático.

### Menu de contexto, mover, duplicar e ordenar

- Clique direito numa nota (`ContextMenu.jsx`): Fixar, Mover para… (submenu de pastas), Duplicar, Apagar. Na lixeira: Recuperar e Apagar permanentemente. Arrastar uma nota até uma pasta da barra lateral também move (`application/x-notas-note-id`).
- `moveNote` e `duplicateNote` ficam em `notes.js`. Mover não muda `updatedAt`. Duplicar cria outro `id` e reaproveita os mesmos endereços `notas://anexos/...` (nada é copiado no disco).
- Ordenação: `SORT_OPTIONS` em `notes.js` (`updatedAt`, `createdAt`, `title`), guardada no `localStorage`, chave `ordenacaoNotas`. As fixadas ficam sempre no topo. **Só a ordenação por data de edição tem grupos por data** (Hoje, Ontem...); nas outras, a lista é contínua. Passe sempre `sortBy` a `filterNotes` e `groupNotes`.
- Mover uma nota para fora da pasta aberta usa a mesma animação de recolher do apagar (`collapse` em `motion.js`).

### Exportar uma nota e imprimir

Não confundir com o `.notas`, que leva todas as notas. Aqui é a nota aberta, pela paleta de comandos (`Ctrl+Shift+P`) ou `Ctrl+Alt+P` para imprimir (`Ctrl+P` já é "ir para nota").

- A interface manda `{ title, html, doc }`: `html` do editor para o PDF e `doc` (JSON do TipTap) para Markdown e texto.
- PDF e impressão abrem uma janela escondida (`printNote.cjs`) com `sandbox`, sem scripts (CSP em `buildPrintHtml`), sem navegação e com a fonte Inter embutida em base64. Ela é sempre destruída no fim.
- Markdown: as imagens e anexos usados vão para `<nome>.assets/`, ao lado do `.md`, e só são copiados os endereços `notas://anexos/` que existem (`resolveAttachment`). Links `http(s)` ficam como estão.
- O nome do arquivo é higienizado (`safeExportName`) na interface **e** no processo principal, que não confia no que recebe.

### Arquivos .txt e .md abertos pelo Windows

Duplo clique ou "Abrir com" num `.txt`/`.md` chama `"Notas.exe" "caminho"`. O arquivo abre na pasta virtual **"Arquivos abertos"** e é editado como texto simples, com as edições gravadas **no próprio arquivo**, como no Bloco de Notas.

- **Não é uma nota:** não entra no `notes.json`, na busca, no `.notas` nem no `mergeData`. Na pasta de arquivos a nota aberta é `null`, então exportar, imprimir, fixar e apagar não agem. "Salvar nas notas" copia o texto para uma nota nova em "Notas".
- **Chegada:** o `main.cjs` guarda os caminhos numa fila (`createOpenQueue`). A interface assina `onOpenFiles` e depois chama `takeOpenFiles()` ao carregar. Com o app já aberto, a segunda instância repassa os argumentos por `requestSingleInstanceLock({ argv, cwd, defaultApp })` (`additionalData`; o `argv` do evento `second-instance` pode vir reordenado pelo Chromium) e a janela vem para a frente.
- **Segurança:** a interface só conhece o `id`. O principal guarda `id → caminho` e nunca grava num caminho que veio da interface.
- **Leitura:** UTF-8 (com ou sem BOM), UTF-16LE com BOM e windows-1252 como reserva. A quebra de linha (`\r\n` ou `\n`) é detectada e mantida ao gravar. Acima de 5 MB ou binário, não abre (`MAX_BYTES` em `openFile.cjs`, `MAX_FILE_BYTES` em `arquivos.js`: os dois precisam bater). Arquivo somente leitura abre só para leitura (`readOnly`).
- **Gravação:** 300 ms depois da última tecla, uma por vez por arquivo (`useOpenFiles.js`), e só quando o texto difere do que está no disco: é isso que garante que abrir não grava. É atômica (`.tmp` na mesma pasta + `fsync` + `rename`). Se outro programa mudou o arquivo, volta `alterado-fora` e a interface oferece "Manter o meu" (`overwrite: true`) ou "Recarregar". Ao fechar a janela, os arquivos pendentes são gravados junto com as notas.
- **Registro no Windows:** `build/installer.nsh`, tudo em `HKCU`: ProgIds `Notas.txt`/`Notas.md`, `OpenWithProgids`, `Applications\Notas.exe` e `Capabilities` + `RegisteredApplications` (para aparecer em Configurações › Aplicativos padrão). O Windows não deixa um app virar padrão sozinho: o usuário escolhe.
- **Não use `build.fileAssociations`.** A macro do electron-builder grava o valor padrão de `HKCU\Software\Classes\.txt` (toma o .txt do usuário), a desinstalação não desfaz isso (o .txt fica sem programa) e o comando sai sem aspas. No `installer.nsh`, nunca escreva nem apague o valor padrão de `.txt`/`.md`, nunca toque em `UserChoice` e não use `DeleteRegKey /ifempty` nessas chaves.
- **O `customUnInstall` só apaga o registro fora de atualização** (`${ifNot} ${isUpdated}`): na atualização automática o instalador novo roda o desinstalador antigo, e apagar o ProgId nesse meio-tempo pode fazer o Windows desfazer a escolha do usuário.

### Configurações (atalhos e aparência)

Janela aberta por `Ctrl+,` (ação `open-settings`), pela paleta ("Abrir Configurações", "› Atalhos", "› Aparência"), pelo botão "Configurações" no pé da barra lateral e por "Personalizar atalhos…" no fim do menu `Aa`. Componente: `src/components/SettingsModal.jsx`; contrato em `src/configuracoes.d.ts`.

- **Onde fica:** `localStorage`, chave `configuracoes`: `{ version: 1, appearance: { theme, accent, accentColor, fontFamily, fontSize, lineSpacing, textWidth, firstLineAsTitle, showPreview, showNoteDate, fileFont }, shortcuts: { [idDaAção]: 'Ctrl+Shift+H' | null } }`. Em `shortcuts` só entra o que o usuário mudou (`null` = sem atalho); voltar ao padrão apaga a entrada. `normalizeSettings` aceita qualquer JSON e nunca lança. Não entra no `notes.json` nem no `.notas`.
- **Aparência:** `applyAppearance` (em `configuracoes.js`) põe no `<html>` as variáveis `--editor-font`, `--editor-font-size`, `--editor-line-height`, `--editor-max-width` e os atributos `data-theme`, `data-accent`, `data-first-line`, `data-preview`, `data-note-date`, `data-file-font`; o CSS faz o resto. **Cor própria:** com `accent: 'personalizada'`, `accentColor` (`'#rrggbb'`, lida de hexadecimal ou RGB por `parseColor`) vira `--accent`, `--accent-soft` (25% de opacidade) e `--accent-text` (preto ou branco, o de maior contraste) direto em `html.style` por `accentVars`, valendo nos dois temas; ao trocar para uma cor da lista, `applyAppearance` remove essas três variáveis e o CSS volta a mandar. O `main.jsx` aplica antes do primeiro desenho (sem piscar) e o `useSettings` a cada mudança. O tema forçado vai para o Electron por `setTheme` e o CSS continua só com `prefers-color-scheme`. Com os padrões, o visual é o mesmo da 1.9.0: não mude isso ao mexer no `styles.css`. A prévia da aba Aparência usa as mesmas classes do editor e da lista (`.ProseMirror`, `.note-item`), então segue as mesmas regras.
- **Teclas:** formato canônico `"Ctrl+Alt+Shift+Tecla"` (`eventToKey`, `formatKey` para mostrar). Letras e dígitos são lidos pelo `event.code` (posição física): no ABNT2, `Ctrl+Alt` chega como AltGr e o `event.key` vira "²", "ł"... Por isso em Dvorak/AZERTY o atalho segue a posição da tecla, não a letra (limitação conhecida). Com atalho em `Ctrl+Alt+<tecla>`, o caractere do AltGr dessa tecla deixa de ser digitado.
- **Quem trata cada tecla:** ações `scope: 'editor'` rodam dentro do TipTap (`CustomShortcuts`, prioridade logo abaixo dos múltiplos cursores), que lê `getBindings()` a cada tecla: mudar um atalho não recria o editor. Ações `scope: 'app'` sobem até o `onKey` do `App.jsx`, que chama `globalActionFor` (em `atalhosApp.js`) e faz o `switch` em `runAppAction`. O `onKey` **não** ignora `defaultPrevented` (o ProseMirror já chamou `preventDefault` nas teclas do App) e só descarta um evento com AltGr quando nenhuma ação casou. Com janela aberta (Configurações, atualização, novidades, menu de contexto, renomeando) nada roda; com a paleta aberta, só `quick-open` e `command-palette`. Despache sempre por `actionForEvent`/`globalActionFor`, nunca comparando `e.key`: os aliases (`Ctrl+Shift+=`, `Ctrl+Shift+9`) e o teclado numérico só valem por eles.
- **Exceção:** `Ctrl+Shift+L` (lista de verificação) com o foco fora do editor (lista, pastas) foca o editor e alterna, como antes da 1.10.0 (`editorActionFromOutside`, só para `fmt-task`).
- **Atalho novo:** acrescente a ação em `ACTIONS` (`src/atalhos.js`) com `id`, `label`, `group` (um de `SHORTCUT_GROUPS`), `scope`, `defaultKey` e, no editor, `run(editor)`. Se for do App, ponha o `case` em `runAppAction` no `App.jsx`. A janela de Configurações pega sozinha. Na paleta, as ações do editor entram sozinhas (com o nome e a tecla do registro); as do App precisam de uma entrada na lista de comandos da paleta, com `shortcut: sc(id)`. Dicas de botão usam `withShortcut(texto, bindings[id])`. Não escreva tecla fixa em texto de interface.
- **Atalhos fixos** (`FIXED_SHORTCUTS`): múltiplos cursores, os do sistema (Ctrl+C/V/X/Z/Y/A), F2/F3, setas e Delete da lista. Aparecem só para consulta e contam como conflito. `validateKey` recusa as teclas reservadas (do Windows e do menu do Electron: `Ctrl+Shift+I`, `Ctrl+R`). Os aceleradores do menu do Electron (`Ctrl+W`, `F11`) agem antes da página, inclusive enquanto a janela está gravando uma tecla.
- **Conflito:** gravar a tecla de outra ação pergunta "Trocar" (a outra fica sem atalho) ou "Cancelar". "Restaurar" uma ação também confere conflito (`restoreConflict`): sem isso, duas ações teriam a mesma tecla e, no editor, as duas rodariam.
- **Múltiplos cursores no ABNT2:** `multiCursor.js` reconhece `Ctrl+Alt+L/U/↑/↓` com AltGr pelo `event.code`; qualquer outra tecla com AltGr segue digitando.

### Limpeza de anexos

Depois de apagar algo de vez, e toda vez que o app abre, a interface manda para o `main.cjs` a lista de anexos ainda usados (`attachmentUrls`, que inclui as notas no lixo). O `main.cjs` apaga da pasta `anexos` os arquivos que não estão na lista (`orphanFiles`), **mas só os com mais de 1 hora**: um anexo recém-colado já está no disco, mas pode ainda não ter sido salvo na nota.

## Comandos

```bash
npm install
npm run dev     # Vite em localhost:5173 + Electron com recarga automática
npm start       # build do frontend e abre o app
npm test        # testes unitários (Vitest)
npm run dist    # roda os testes e gera o instalador em release/ (não publica)
npm run icon    # regenera icon.ico e icon.png depois de editar build/icon.svg
```

## Como lançar uma versão

A publicação é automática e acontece **por versão, não por commit**. Commits comuns na `main` não geram instalador.

Antes de tudo, escreva as novidades da versão nova no topo de `CHANGELOG` em `src/changelog.js`, para quem usa o app (não para quem programa) e faça commit. **Sem essa entrada, os testes falham e o release não sai.**

```bash
npm version patch          # 1.0.0 → 1.0.1, faz commit e cria a tag v1.0.1
git push --follow-tags     # envia o commit e a tag
```

Quando a tag `v*` chega no GitHub, o workflow `Release` primeiro roda o `test.yml` (testes + build). **Se algum teste falhar, o release não começa e nada é publicado.** Se passarem, ele roda numa máquina Windows, gera `Notas-Setup.exe` com o electron-builder (`--publish never`) e depois usa o `gh` para criar a release (se ainda não existir) e anexar o `.exe`, o `.blockmap` e o `latest.yml`, repetindo até 5 vezes se a API do GitHub devolver erro 500. Se o job falhar mesmo assim, use "Re-run failed jobs" no Actions: ele continua de onde parou.

O instalador tem nome fixo, sem versão (`artifactName` em `package.json`), para que o link https://github.com/lucasbrito0611/bloco-notas-mac/releases/latest/download/Notas-Setup.exe sempre baixe a versão mais recente. Não coloque a versão de volta no nome. O texto de instruções no topo de cada release vem de `.github/release-notes.md`; as notas do que mudou são geradas automaticamente abaixo dele.

### Atualização automática (no app instalado)

O fluxo é o padrão dos apps de desktop (`setupUpdates` em `main.cjs`, só quando `app.isPackaged`; estados em `src/updates.js`, com testes):

1. Ao abrir, e depois a cada 4 horas, o app lê o `latest.yml` da última release. Ele **só verifica**, sem baixar nada (`autoDownload = false`).
2. Se houver versão nova, aparece um **modal** com "Atualizar" e "Agora não".
3. **Agora não** → nada é baixado nem instalado (`autoInstallOnAppQuit = false`) e aparece um botão **Atualizar** fixo no topo da janela, até o usuário atualizar. Se sair uma versão ainda mais nova, o modal volta.
4. **Atualizar** (no modal ou no botão) → baixa mostrando a porcentagem. Quando termina, a interface salva as notas na hora e chama `quitAndInstall(true, true)`: instala em silêncio e **reabre o app sozinho**.
5. Erro no download → modal de erro com "Tentar de novo". Erro ao só verificar (ex.: sem internet) é ignorado.

Como a verificação pode terminar antes de a interface abrir, o `main.cjs` guarda o último aviso e a interface o pede com `getUpdate()` ao carregar.

### Janela de novidades

Ao abrir, o app compara a versão atual com a última aberta (`localStorage`, chave `ultimaVersaoAberta`) e, se subiu, mostra as entradas do `CHANGELOG` entre as duas (`newsSince`). Na primeira instalação não mostra nada. O link "Notas x.y.z · Novidades", no pé da barra lateral, abre o histórico inteiro. Se o modal de atualização estiver aberto, ele tem prioridade. Para testar: no DevTools, `localStorage.setItem('ultimaVersaoAberta', '1.0.0')` e recarregue.

Histórico: até a v1.0.2 o app usava `checkForUpdatesAndNotify()` (notificação do Windows e instalação ao fechar). A v1.1.0 baixava sozinha e mostrava "Reiniciar" na barra lateral. O fluxo com modal vale a partir da v1.2.0.

**Como testar sem publicar e sem reinstalar o app do usuário:** gere o app empacotado fingindo ser uma versão antiga (`npx electron-builder --win --dir -c.extraMetadata.version=1.0.0`), crie `release/win-unpacked/resources/app-update.yml` com `owner`, `repo`, `provider: github` e um `updaterCacheDirName` próprio (o `--dir` não gera esse arquivo) e rode o `Notas.exe` com `NOTAS_DATA_DIR` apontando para uma pasta temporária. Para não instalar de verdade, troque o handler `update:install` no processo principal durante o teste.

Use `minor` para recursos novos e `patch` para correções. A versão do `package.json` precisa bater com a tag, por isso use sempre `npm version` em vez de criar a tag na mão.

## Armadilhas conhecidas

- **`ELECTRON_RUN_AS_NODE=1` no terminal do Claude.** O app do Claude é feito em Electron e deixa essa variável no ambiente, o que faz o `electron` rodar como Node puro (`app` fica `undefined`). Rode com `env -u ELECTRON_RUN_AS_NODE npx electron .`. No terminal normal do usuário isso não acontece.
- **TipTap 3 não põe `data-type="taskItem"` no `<li>`.** Para estilizar o checklist, use `ul[data-type='taskList'] > li`.
- **`dist/` é do Vite e `release/` é do electron-builder.** Não mude o `output` do electron-builder para `dist`, senão um apaga o outro.
- **Ícone da janela.** Instalado, o app usa o ícone embutido no `Notas.exe`; em desenvolvimento, aponta para `build/icon.ico`.
- **Não copie o ícone da Apple.** O ícone é um desenho próprio, porque o original é marca registrada.
- **Aviso do SmartScreen.** O instalador não tem assinatura digital, então o Windows mostra "O Windows protegeu o computador" na primeira execução ("Mais informações" → "Executar assim mesmo"). Resolver isso exige um certificado pago.
- **Animações.** Tempos e curva ficam em `--motion`, `--motion-fast` e `--ease` (`:root`) e repetidos em `src/motion.js`. Apagar uma nota espera o recolhimento (~220 ms) antes de mexer nos dados. A barra lateral fica sempre montada (fechada, `width: 0` + `inert`). Itens da lista precisam de `data-flip` para animar ao mudar de lugar. Tudo respeita `prefers-reduced-motion`.
- **Notas vazias somem** ao trocar de nota, como no Mac. Isso é intencional (`selectNote` e `newNote` em `App.jsx`).
- **`setEditable` dispara o `onUpdate`.** No TipTap, `editor.setEditable(x)` emite o evento `update`, e o `onUpdate` do app grava `updatedAt = agora`. Use sempre `setEditable(x, false)`. Na v1.3.0 isso fazia toda nota aberta pular para "Hoje", e com a importação faria uma nota só vista "ganhar" de uma editada de verdade.
- **Links (`src/editor/link.js`).** O `StarterKit` do TipTap 3 já inclui a extensão Link: configure-a por `StarterKit.configure({ link })` em vez de adicionar `@tiptap/extension-link` (duas cópias quebram o editor). Só `http`, `https` e `mailto` são aceitos, validados com `new URL`. O autolink chama `isAllowedUri` com o texto cru (`www.exemplo.com`), por isso `linkableHrefOf` vem antes. No Windows, `Ctrl` é o modificador de seleção de nó do ProseMirror, então o Ctrl+clique é tratado em `handleClick` devolvendo `true`. O clique simples em link de bloco não editável (lixeira) navegaria a janela do app: o `click` faz `preventDefault`. `Ctrl+K` e `Alt+Clique` já são do multi-cursor, não use para links.
- **AltGr no ABNT2.** No Windows, `Ctrl+Alt` é o mesmo que AltGr: `Ctrl+Alt+2` chega com `event.key === '²'` e `getModifierState('AltGraph')`. O `prosemirror-keymap` não acha `Mod-Alt-2` nesses casos, por isso os atalhos do projeto casam pelo `event.code` (veja "Configurações"). Teste com evento sintético trocando o `getModifierState` (o jsdom ignora o AltGraph no construtor): veja `tests/vscode.test.js` e `tests/atalhosApp.test.js`.
- **`Ctrl+Enter` tem três papéis no TipTap.** Além de "inserir linha abaixo" (`ins-below`), a tecla quebra linha e sai do bloco de código. Se o usuário trocar `ins-below`, a tecla antiga é engolida e esses dois somem junto (`Shift+Enter` continua quebrando linha). A janela de Configurações avisa.
- **Testar com a janela atrás de outras.** Com a janela encoberta, o Chromium pausa o `requestAnimationFrame` e o `focus()` do TipTap não acontece. Para testes automáticos (CDP), abra o Electron com `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding`.
- **Fechar a janela espera a interface.** Se mexer no `close` do `main.cjs`, lembre que `quitAndInstall` (atualização) passa por ele. O limite de 2 s evita travar, mas esse fluxo só foi verificado por leitura de código.
- **Comandos de tabela, um por vez.** `addRowAfter`, `addColumnAfter` etc. não funcionam encadeados na mesma `chain()` (as posições ficam desatualizadas e dá "Position out of range"). Rode um comando por chamada.
- **Testar o app sem mexer nas notas de verdade.** O app instalado e o `npm start` usam a mesma pasta `%APPDATA%\Notas`. Para testes, defina `NOTAS_DATA_DIR` com outra pasta (veja `main.cjs`).
- **Tamanho do pacote.** `build.electronLanguages` leva só `pt-BR` e `en-US`. `dependencies` só tem o que `electron/*.cjs` usa em tempo de execução (`adm-zip`, `electron-updater` e `@fontsource-variable/inter`, que o `printNote.cjs` lê para embutir a fonte no PDF: sem ela, o PDF cai em silêncio para a Segoe UI). React e TipTap ficam em `devDependencies`, porque o Vite já os empacota. Um pacote novo usado em `electron/` precisa ir para `dependencies`, senão o app instalado quebra e **nenhum teste avisa** (os testes rodam com tudo instalado). Confira com `npx @electron/asar list release/win-unpacked/resources/app.asar` e teste o `win-unpacked`. `compression: "maximum"` não ajuda: o electron-builder já comprime no máximo.
- **Abertura.** `electron-updater`, `backup.cjs`, `exportNote.cjs` e `printNote.cjs` são carregados sob demanda (`require` dentro da função), e a janela nasce com `show: false` e aparece no `ready-to-show`. Não volte esses `require` para o topo do `main.cjs`.
- **Não deixe o electron-builder publicar sozinho** (`--publish always`). Ele envia os arquivos em paralelo, cada envio tenta criar a release e um deles quebra com "Unexpected end of JSON input". Por isso o workflow gera com `--publish never` e publica com `gh release create`.

## Próximos passos

A lista fica no [README.md](README.md), na seção "Próximos passos". Ao terminar um item, marque com `[x]` lá.

## Convenções

- Visual inspirado no Notas do Mac, mas com os botões de janela nativos do Windows 11 e o efeito Mica.
- Fonte **Inter** (`@fontsource-variable/inter`, importada em `src/main.jsx` e incluída no app), no lugar da SF Pro, que só pode ser usada em aparelhos da Apple.
- Ícones desenhados a partir da **Lucide** (licença ISC), copiados para o mapa `ICONS` em `App.jsx`. Não copie os SF Symbols da Apple.
- Como no Mac: a barra de pastas começa escondida (a escolha fica no `localStorage`, chave `barraLateralAberta`); apagar e nova nota ficam em cima da lista; na barra do editor, a formatação fica à esquerda e a busca no meio; a nota selecionada fica cinza, e na cor de destaque (amarela por padrão) só quando o foco está na lista.
- Cor de destaque amarela por padrão (`--accent`; o usuário pode trocar nas Configurações, por `data-accent`, e cada cor define também `--accent-soft` e `--accent-text`); links em azul (`--link`); ações destrutivas em `--danger`. Sempre defina cores como variáveis em `:root` e o equivalente no tema escuro.
- Atalhos usam `Ctrl` (padrão do Windows), não `Cmd`.
- Mantenha o README em primeira pessoa, como se fosse o Lucas falando.
- **Commits saem só no nome do Lucas.** Não adicione `Co-Authored-By: Claude` nem "Generated with Claude Code" em commits ou PRs.
