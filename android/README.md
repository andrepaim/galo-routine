# Rotina do Atleticano para Android

Use JDK 21 e Android SDK com a plataforma 36. O aplicativo requer Android 11 ou mais recente.

```sh
cd android
./prepare-omnishell
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

O Gradle inclui a árvore Android do Omnishell no commit fixado em `prepare-omnishell`. O APK incorpora o programa e os cartões em `../pronto/generated`. Consulte [o programa Pronto](../pronto/README.md) para regenerá-los.

O endereço do servidor é escolhido ao vincular um aparelho. Para preencher o campo no build de teste, passe `-PgaloApiOrigin=http://127.0.0.1:3203` e use `adb reverse tcp:3203 tcp:3203` com o servidor de teste. Instalações remotas usam HTTPS. Em um aparelho novo, abra o site da família para obter um código de pareamento. O código define se o aparelho pode desbloquear a área dos responsáveis.

O APK de teste fica em `app/build/outputs/apk/debug/app-debug.apk`. Para gerar um pacote para assinatura externa, execute `./gradlew :app:assembleRelease`.

## Código-fonte e licenças

A distribuição do aplicativo Android combinado usa a GNU GPL versão 3. O código-fonte correspondente está na tag de cada APK. O script `prepare-omnishell` fixa o código do host e prepara a dependência local do Gradle. O arquivo `omnishell-fonts.patch` permite registrar no DivKit as fontes do Android para a manchete e a comemoração. Os avisos e textos de licença acompanham o APK na pasta `assets/licenses`.
