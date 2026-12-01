# Registra o Notas como opção para abrir .txt e .md ("Abrir com" e Configurações › Aplicativos padrão).
#
# O electron-builder inclui este arquivo sozinho (build/installer.nsh). Por isso a chave
# "fileAssociations" do package.json NÃO é usada: a macro padrão dela (APP_ASSOCIATE) grava o valor
# padrão de HKCU\Software\Classes\.txt como "Notas.txt" (sequestra o .txt do usuário), e a
# desinstalação (APP_UNASSOCIATE) não devolve esse valor, deixando o .txt sem programa.
#
# Regras aqui:
#  - tudo em HKCU (a instalação é por usuário, sem administrador);
#  - NUNCA escrever nem apagar o valor padrão de Software\Classes\.txt ou .md, nem a chave inteira;
#  - NUNCA mexer em Explorer\FileExts\...\UserChoice (o Windows protege com hash; quem escolhe o
#    programa padrão é o usuário). Se ele escolheu o Notas, ao desinstalar o Windows percebe que o
#    ProgId sumiu e volta para o programa de antes (Bloco de Notas, para o .txt).
#  - não usar "DeleteRegKey /ifempty" em .txt\OpenWithProgids: ele apagaria a chave mesmo com valores
#    de outros programas. Só apagamos o nosso valor.

!define NOTAS_CAPABILITIES "Software\Notas\Capabilities"

# Registra um tipo de arquivo: ProgId próprio + entrada em "Abrir com" + Capabilities.
!macro NOTAS_REGISTRAR_TIPO EXT PROGID DESCRICAO
  # Entra na lista "Abrir com" sem mexer no programa padrão da extensão.
  WriteRegNone HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"

  # O tipo de arquivo do Notas, com ícone e comando de abrir.
  WriteRegStr HKCU "Software\Classes\${PROGID}" "" `${DESCRICAO}`
  WriteRegStr HKCU "Software\Classes\${PROGID}\DefaultIcon" "" `"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0`
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell" "" "open"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open" "" "Abrir com Notas"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open" "FriendlyAppName" "Notas"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open\command" "" `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"`

  # Aplicativos padrão (Configurações): quais tipos o Notas sabe abrir.
  WriteRegStr HKCU "${NOTAS_CAPABILITIES}\FileAssociations" ".${EXT}" "${PROGID}"

  # "Abrir com › Escolher outro aplicativo": tipos aceitos pelo Notas.exe.
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".${EXT}" ""
!macroend

# Desfaz um tipo de arquivo: só o que o Notas criou. Nunca a chave da extensão nem o valor padrão dela.
!macro NOTAS_DESREGISTRAR_TIPO EXT PROGID
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"
  DeleteRegKey HKCU "Software\Classes\${PROGID}"
!macroend

!macro customInstall
  !insertmacro NOTAS_REGISTRAR_TIPO "txt" "Notas.txt" "Documento de texto"
  !insertmacro NOTAS_REGISTRAR_TIPO "md" "Notas.md" "Documento Markdown"

  # Capabilities + RegisteredApplications: faz o Notas aparecer em Configurações › Aplicativos padrão.
  WriteRegStr HKCU "${NOTAS_CAPABILITIES}" "ApplicationName" "Notas"
  WriteRegStr HKCU "${NOTAS_CAPABILITIES}" "ApplicationDescription" "Notas para Windows, inspirado no Notas do Mac"
  WriteRegStr HKCU "${NOTAS_CAPABILITIES}" "ApplicationIcon" `$INSTDIR\${APP_EXECUTABLE_FILENAME},0`
  WriteRegStr HKCU "Software\RegisteredApplications" "Notas" "${NOTAS_CAPABILITIES}"

  # Nome e comando do aplicativo, usados pelo "Abrir com".
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "Notas"
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"`

  # Avisa o Explorer para reler as associações.
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend

!macro customUnInstall
  # Numa atualização automática, o instalador novo roda o desinstalador antigo (--updated) e grava tudo de novo logo depois.
  # Apagar aqui deixaria o Notas.txt sumido por alguns segundos, e o Windows pode desfazer a escolha do usuário
  # ("um padrão de aplicativo foi redefinido"). Por isso só apaga numa desinstalação de verdade.
  ${ifNot} ${isUpdated}
    !insertmacro NOTAS_DESREGISTRAR_TIPO "txt" "Notas.txt"
    !insertmacro NOTAS_DESREGISTRAR_TIPO "md" "Notas.md"

    DeleteRegValue HKCU "Software\RegisteredApplications" "Notas"
    DeleteRegKey HKCU "${NOTAS_CAPABILITIES}"
    # Software\Notas só tem a chave Capabilities, criada acima.
    DeleteRegKey /ifempty HKCU "Software\Notas"
    DeleteRegKey HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"

    System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
  ${endIf}
!macroend
