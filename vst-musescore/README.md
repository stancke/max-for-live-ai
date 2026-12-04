# MuseScore MIDI — VST3

Instrumento VST3 Windows x64 feito em C++/JUCE. Converte partituras com o MuseScore Studio instalado, exibe a partitura com OpenSheetMusicDisplay e gera MIDI pela saida do plugin. Nao produz audio proprio: roteie o MIDI a uma faixa com instrumento. Todos os arquivos grafico/JS do visualizador estao incorporados ao VST3. O WebView2 Runtime precisa estar instalado.

## No Ableton Live

1. Em Preferencias > Plug-Ins, ative a pasta de sistema VST3 e faca uma nova busca de plug-ins.
2. Insira **MuseScore MIDI** em uma faixa MIDI. Importe um arquivo `.mscz`, `.mscx`, `.musicxml`, `.mxl`, `.xml` ou `.mid`. O MuseScore instalado faz a conversao.
3. Em outra faixa MIDI, adicione um instrumento. Em **MIDI From**, selecione a faixa que contem o plugin e, no seletor inferior, selecione a saida do **MuseScore MIDI**. Ajuste Monitor para **In**. O Live pode exigir que as entradas e saidas estejam visiveis no mixer.
4. Com **Play do Ableton** ativado, inicie o transporte do Live: o plugin comeca a partitura no inicio e acompanha o BPM do Live. Stop interrompe as notas. Cada nova transicao de Stop para Play reinicia a partitura; o plugin nao segue automaticamente mudancas de posicao ou loops do Arrangement. Os botoes PLAY e STOP tambem controlam a reproducao interna. Desative Play do Ableton para usar o BPM proprio.
5. Segure e arraste **Arraste MIDI para o Arrangement** para uma faixa MIDI do Live para criar um clipe. O arquivo exportado e independente do sequenciador interno. Para evitar notas duplicadas, interrompa o plugin ou desative/controle o roteamento ao reproduzir simultaneamente o clipe arrastado.

A partitura e o MIDI sao salvos no estado do plugin junto com o projeto do Live. O cursor destaca a posicao, nao cada cabeca de nota individual. Repeticoes complexas, ornamentos, swing, fontes de notacao e mudancas de andamento da partitura podem ter diferencas entre o MIDI exportado e a visualizacao. O sequenciador usa um unico BPM por vez, seguindo o andamento do host quando sincronizado; nao aplica o mapa de andamento interno do MIDI. Pausa e retomada do Live reiniciam a partitura. Com importacao enquanto o transporte ja toca, pare e inicie o transporte novamente.

A versao VST nao usa a Live API e nao cria clipes automaticamente. O sinal MIDI precisa do roteamento entre faixas do Live. O comportamento real em hosts deve ser testado em um Set isolado antes de uso em producao.

## Modo edição

Abra **Modo edição** na janela da partitura. Arraste uma nota azul para cima ou para baixo para alterar a altura. Arraste para os lados, ou use os botões Antes/Depois, para deslocar a nota no tempo no passo selecionado; é necessária uma pausa adjacente suficiente. O movimento usa a armadura e os acidentes anteriores do compasso. Solte para aplicar ao rascunho. Para ajustar diretamente a altura, o acidente ou a oitava, clique em **Ajustes da nota**, escolha instrumento, compasso e nota e use **Alterar nota**. Também é possível transformar uma nota em pausa ou transformar uma pausa em nota. A duração é preservada. Clique em **Aplicar ao MIDI** e aguarde a conversão pelo MuseScore antes de dar Play ou arrastar o arquivo. **Descartar** volta à última versão aplicada.

A edição fica pendente até a conversão terminar e bloqueia a reprodução e o arraste, impedindo que o MIDI antigo seja usado por engano. O rascunho fica no estado do plugin ao fechar a janela e ao salvar o projeto. Uma falha de conversão preserva a edição para tentar novamente.

Em Ajustes da nota, também é possível trocar a clave da pauta a partir do compasso selecionado, alterar a fórmula de compasso e escolher figuras e ponto de aumento. O compasso é aplicado a todas as partes até a próxima mudança de fórmula: o editor ajusta pausas em compassos simples e recusa mudanças que cortariam notas ou exigiriam reorganizar vozes, acordes ou anacruses. Para alongar uma nota, deve haver pausa imediatamente depois; ao encurtá-la, o editor cria pausas e preserva o restante do compasso. A duração e o deslocamento ainda não editam acordes, quiálteras, apojaturas ou ligaduras. Notas ligadas, notas de percussão, associações ambíguas e a conversão de notas de acordes em pausas não são editáveis neste modo. As notas azuis são aquelas que puderam ser identificadas com segurança; casos não mapeados não respondem ao arraste. Mudanças de armadura e articulações ainda não são oferecidas pelo editor. Nem toda diferença de notação e interpretação do MusicXML é preservada pelo conversor.

## Compilacao

Requisitos Windows: Visual Studio C++ com SDK Windows, CMake 3.22+, JUCE 8.0.12, SDK WebView2 (pacote NuGet Microsoft.Web.WebView2). Opcionalmente configure `JUCE_DIR` para uma copia local de JUCE e `JUCE_WEBVIEW2_PACKAGE_LOCATION` para o diretorio que contem a pasta do pacote WebView2.

```
cmake -S . -B build -DJUCE_DIR=C:/caminho/JUCE -DJUCE_WEBVIEW2_PACKAGE_LOCATION=C:/caminho/pacotes
cmake --build build --config Release --target MuseScoreVST_VST3
cmake --build build --config Release --target MuseScoreTests
```

Para testar também a renderização dentro do WebView2 real, execute `MuseScoreTests.exe --webview "caminho/partitura.musicxml" "caminho/partitura.mid"`. O teste precisa de uma sessão gráfica Windows ativa e de um par válido de arquivos.

OpenSheetMusicDisplay 2.3.1 esta incluido em `Assets`; sua licenca esta ao lado. JUCE tem licenciamento proprio; verifique os termos aplicaveis antes de redistribuir o binario.
