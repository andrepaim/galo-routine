# Rotina de Craque · prévia 0.1.0-preview.5

A prévia 5 usa o ícone Gol do Dia, com bola e marca de conclusão dourada, no Android e na interface.

Esta edição funciona em um aparelho compartilhado por uma criança e seus responsáveis. O APK instala um segundo aplicativo no Android 11 ou superior. Mantenha o Android System WebView atualizado.

| Edição | Pacote Android | Dados |
| --- | --- | --- |
| Rotina de Craque | `br.com.andrepaim.rotinadecraque` | Um perfil local, sem conta |
| Galo Stars | `br.com.andrepaim.galoroutine.spark` | Contas Google da família e Firebase |

A prévia usa uma chave própria. Ela não lê nem migra a rotina do Galo Stars. Se uma versão futura usar outra assinatura, pode ser necessário desinstalar a prévia e perder o progresso local. Use um apelido fictício para validar.

A atualização aplica as cores do time já escolhido, sem precisar recriar o perfil. Em **Pais → Time e agenda**, toque em outro time para ver as cores e volte sem salvar para cancelar. A opção **Sem time** usa o azul-marinho e o verde-menta da marca.

## Agenda automática

Com um time salvo, abra **Meu time** para ver os próximos jogos. O app consulta a agenda do ge ao iniciar, a cada seis horas enquanto estiver em uso e ao recuperar a conexão. Ao voltar do segundo plano, ele verifica se a atualização está vencida. O botão de atualização permite tentar novamente. Em caso de falha, o app usa a última agenda salva e tenta de novo após 15 minutos de uso.

- O horário é o de Brasília. Se só houver data, o jogo aparece com **Horário a definir**. A contagem regressiva e as sugestões de tarefas e prêmios dependem de um horário confirmado.
- A área dos pais continua permitindo jogos manuais. Um jogo manual no mesmo dia com o mesmo adversário ou horário tem prioridade. A atualização não edita as tarefas já criadas nem o recado da família.
- A agenda fica em um cache separado, apagado ao trocar o time ou apagar o perfil. **Sem time** desativa a consulta.
- O Android usa a permissão de internet para ler a agenda pública e o canal RSS de notícias do time escolhido no ge. O provedor recebe o IP e a página solicitada. Nenhum campo do perfil é enviado. O WebView continua sem acesso direto à internet. O aplicativo não executa conteúdo remoto nem carrega escudos.

## Notícias do time

Abra **Meu time → Notícias do time** ou, ao enviar uma missão, toque em **Ver notícias do time**. A opção **Próxima manchete** percorre até oito notícias das últimas 72 horas. O app mostra manchete, resumo quando disponível, fonte e horário de Brasília. As imagens e os links externos ficam de fora. A notícia escrita pela família continua em um cartão separado.

- A consulta ao RSS do ge ocorre ao iniciar, ao recuperar a conexão e a cada hora em uso. O botão de atualização busca novamente. Se a consulta falhar, os itens recentes salvos continuam disponíveis. Uma falha nas notícias não afeta os jogos.
- A opção **Pais → Time e agenda → Notícias automáticas do time** vem ligada. Desmarque e salve para manter apenas os jogos e os recados. O app apaga as manchetes salvas ao desligar a opção, mudar de time ou apagar o perfil.
- O filtro de termos sensíveis é limitado. As manchetes vêm de um veículo de imprensa geral e podem incluir assuntos inadequados para crianças. A família deve avaliar se deseja usar o recurso.

## Roteiro para a família

1. Abra **Rotina de Craque** e toque em **Começar com um responsável**. Escolha um apelido, **Atlético Mineiro** ou outra opção e um PIN de seis dígitos. Guarde o PIN. A rotina já vem com três tarefas e dois prêmios editáveis.
2. Em **Hoje**, toque em **Escovar os dentes → Fiz sim! → Continuar**. O placar avança e o saldo continua zerado. Feche e abra o app para conferir o envio pendente.
3. Toque em **Pais**, informe o PIN e aprove a tarefa. Volte para o filho. Confira as duas estrelas no saldo e em **Meu progresso → Extrato**.
4. Abra **Prêmios** e resgate **Escolher a brincadeira**. Em **Pais → Gerenciar prêmios**, aprove o pedido. O saldo diminui em duas estrelas. Marque a entrega ou estorne o pedido para devolver as estrelas.
5. Em **Pais → Time e agenda**, adicione um jogo futuro e uma notícia escrita pela família. Salve e abra **Meu time**. Confira as cores, a contagem regressiva, o recado e o quiz. Os horários seguem Brasília. Trocar o time e salvar limpa a agenda e o recado anteriores.
6. Use **Pais → Gerenciar tarefas** para ajustar horários e dias da semana. Se houver jogo marcado, experimente um desafio do dia do jogo. Para editar os prêmios, abra **Gerenciar prêmios → Catálogo**.
7. Deixe o app em segundo plano enquanto estiver na área dos pais. Ao voltar, confira se a tela infantil reapareceu. Teste o modo avião e a reabertura do aplicativo.
8. Abra **Pais → Perfil e privacidade** para alterar apelido ou PIN. Para encerrar o teste, **Apagar dados deste aparelho** pede confirmação. Isso apaga apenas o perfil desta edição.

## Limites da prévia

- A agenda e as manchetes dependem do formato e da disponibilidade dos canais do ge. Não há links externos, publicidade, fotos, convites, sincronização do perfil ou backup remoto.
- O perfil, o histórico, o saldo e o verificador do PIN ficam no armazenamento local do WebView. O PIN restringe o acesso à interface dos pais. O aplicativo não cifra a rotina com o PIN. Após cinco erros, o app impõe uma espera de 30 segundos. A tela dos pais fecha ao sair do aplicativo ou após dez minutos na mesma tela principal.
- Não há recuperação do PIN. Limpar os dados do app nas configurações do Android ou desinstalá-lo apaga o perfil. O histórico cresce com o uso. Se o armazenamento encher, o aplicativo pode recusar novos registros.
- A cada dez missões aprovadas, o craque sobe um nível até chegar a Lenda. O placar inclui envios pendentes. O extrato registra apenas aprovações, débitos e estornos.
- O nome e as referências aos clubes ainda precisam de revisão de marca antes da distribuição pública. As ilustrações são próprias. Não há vínculo com os clubes.

## Compilação e testes

Use Node.js 22, JDK 21, Android SDK 36 e Build Tools 35.0.0. Defina `ANDROID_HOME` e `JAVA_HOME`. A partir da raiz do repositório, execute os comandos a seguir.

```bash
npm --prefix frontend ci
npm --prefix spark-web ci
(cd spark-web && npx --no-install playwright install chromium)
npm --prefix frontend test -- --run
android/gradlew -p android :craque:assembleDebug :craque:lintDebug :craque:testDebugUnitTest
npm --prefix spark-web run test:craque
android/gradlew -p android :craque:assembleRelease :craque:lintRelease
```

Para desenvolvimento local, execute `npm --prefix frontend run dev:craque`. O navegador usa seu próprio perfil. Em um emulador descartável, `android/gradlew -p android :craque:connectedDebugAndroidTest` verifica o WebView, a persistência e os eventos de bloqueio e de retorno. Para verificar os cinco calendários e seus canais RSS ao vivo em um emulador com internet, acrescente `-Pandroid.testInstrumentationRunnerArguments.liveSchedules=true`. As assinaturas de debug e da prévia são diferentes.

O APK sem assinatura fica em `android/craque/build/outputs/apk/release/craque-release-unsigned.apk`. Use uma chave exclusiva fora do repositório. O script de assinatura compartilhado recebe as variáveis abaixo somente na chamada. Não use as credenciais do Galo Stars.

```bash
GALO_KEYSTORE="$CRAQUE_KEYSTORE" GALO_PASSWORD_FILE="$CRAQUE_PASSWORD_FILE" GALO_KEY_ALIAS=craque-preview \
  scripts/sign-android-release.sh android/craque/build/outputs/apk/release/craque-release-unsigned.apk "$PWD/craque-preview.apk"
scripts/validate-craque-apk.sh "$PWD/craque-preview.apk"
```

O validador verifica assinatura, alinhamento, identidade, permissões e arquivos incluídos. Em seguida, extrai a interface do APK para testes em Chromium. Defina `CRAQUE_SHOTS` com um caminho absoluto para guardar as capturas.

As prévias publicadas no GitHub são compiladas, assinadas e validadas pelo workflow de release ao enviar uma tag `rotina-de-craque-<versionName>`. [Como publicar uma versão](../releases/README.md)

## Antes da publicação

- Validar com a família em aparelhos físicos, inclusive em telas pequenas e com fontes ampliadas.
- Confirmar as condições de uso e redistribuição dos dados esportivos, das manchetes e dos resumos com o provedor antes da publicação.
- Confirmar nome e identidade visual, revisar os textos que mencionam clubes e manter a listagem independente.
- Revisar tratamento de dados infantis, política de privacidade pública, contato de suporte, faixa etária, classificação e declarações do Play Console.
- Decidir a política de assinatura, atualização, armazenamento e recuperação. Disponibilizar o código-fonte correspondente e os avisos de licença na distribuição. Preparar o Android App Bundle de produção e testar a instalação pelo canal interno.
