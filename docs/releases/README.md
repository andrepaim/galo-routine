# Publicar uma versão

O workflow [Release](../../.github/workflows/release.yml) publica uma pré-versão assinada no GitHub quando você envia uma tag. Cada edição tem seu prefixo de tag, sua chave e suas verificações.

| Edição | Tag | Módulo | Secrets do repositório |
| --- | --- | --- | --- |
| Galo Stars | `android-<versionName>` | `:spark` | `GALO_KEYSTORE_B64`, `GALO_KEYSTORE_PASSWORD`, `GALO_SPARK_FIREBASE_CONFIG_B64` |
| Rotina de Craque | `rotina-de-craque-<versionName>` | `:craque` | `CRAQUE_KEYSTORE_B64`, `CRAQUE_KEYSTORE_PASSWORD` |

1. Aumente `versionCode` e `versionName` em `android/spark/build.gradle.kts` ou `android/craque/build.gradle.kts`.
2. Escreva as notas em `docs/releases/<tag>.md`. A primeira linha, `# Subtítulo`, completa o título da versão, e o restante vira a descrição.
3. Faça o commit, envie para `master` e depois envie a tag desse commit:

```sh
git tag rotina-de-craque-0.1.0-preview.6
git push origin rotina-de-craque-0.1.0-preview.6
```

O workflow recusa a tag quando ela não corresponde ao `versionName` ou quando faltam as notas. Ele compila o APK, assina com a chave da edição e confere o pacote e a impressão digital do certificado. Na Rotina de Craque, executa também `scripts/validate-craque-apk.sh`. A versão publicada traz o APK, `SHA256SUMS` e `build-info.json`.

Os secrets das chaves guardam o arquivo PKCS12 e o arquivo de configuração do Firebase em base64:

```sh
base64 -w0 signing.p12 | gh secret set CRAQUE_KEYSTORE_B64
tr -d '\n' < signing.pass | gh secret set CRAQUE_KEYSTORE_PASSWORD
```

Se uma execução falhar antes de publicar, corrija, apague a tag local e remota e envie novamente a tag do novo commit.
