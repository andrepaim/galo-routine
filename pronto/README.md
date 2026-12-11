# Programa Pronto do Android

O aplicativo usa Pronto v1.37.1, Omnishell v0.53.0, CUE v0.18.0 e Deno 2.9.7. O módulo CUE fixa também Mecha, Sayt e Bayt. O aplicativo oficial com Firebase usa rótulos da projeção de Hoje em `spark.cue` e apresenta a interface React do Galo Stars. Na edição legada pareada, o servidor da família continua responsável pelas regras de autorização e pela contabilidade de estrelas. [Referência de design oficial](../docs/android/official-design.md)

## Gerar e verificar

A partir deste diretório, com Python 3, CUE e Deno disponíveis, execute:

```sh
./generate.py
./generate.py --check
python3 test_program.py
```

O primeiro build baixa os módulos do registro CUE e dois arquivos do projetor Omnishell de um commit fixo. O gerador verifica o SHA-256 dos dois arquivos. Use `OMNISHELL_SRC` para apontar a uma cópia local desse commit e `CUE` e `DENO` para selecionar os executáveis. O arquivo `.mise.toml` lista as versões utilizadas. Os assets já compilados ficam versionados para que o build do APK possa empacotá-los localmente.

## Projeções da edição pareada e do Firebase

- `program.cue` instancia o tipo `pronto.#App`. A paleta de `DESIGN.md`, a língua, as rotas e as nove telas HTML formam a entrada do terminal. O hash do documento de design funcional `ir.html` é conferido na geração.
- A máquina de navegação usa o tipo `terminal.#Machine` do Omnishell. Ela abre a notícia ao sair da comemoração e conduz o acesso de responsável pelo PIN. O export `generated/galo.json` projeta as transições, títulos, cores, temporizador e mensagem de feed vazio para o host Kotlin.
- O gerador chama o emissor de CSS do Pronto, monta a configuração de rotas de `pronto.#shellConfig` e executa o `project-native.ts` original. As árvores DivKit e seus URIs de ação ficam em `generated/cards.json`. Os ajustes de tipografia, contraste e tamanho dos controles das duas telas de destaque são definidos em `native.cue`. O gerador incorpora o escudo da aplicação web para uso offline.
- O host Android fornece nome, estrelas, confirmação local e progresso diário da tarefa na comemoração. Na notícia fornece uma manchete real, fonte, data original e resumo do cache da família. Nomes das variáveis de texto são `{taskName}`, `{taskStars}`, `{submissionState}`, `{winProgress}`, `{headline}`, `{byline}` e `{summary}`. Ações DivKit de navegação emitem `pronto://event/NAVIGATE?screen=news` ou `?screen=today`.
- O pareamento, a proteção das credenciais, a gravação da conclusão, a autorização do PIN e a atualização do feed pertencem ao host e à API. O evento de conclusão entra na máquina depois da gravação. O evento de desbloqueio entra depois que a API concede acesso. Os dados de revisão e os comandos de gestão vêm da API autorizada.
- `spark.cue` exporta `generated-spark/view.json` para o aplicativo de teste Firebase Spark. O host Kotlin lê os rótulos da projeção, autentica a conta e verifica o acesso com Firebase. A WebView apresenta os mesmos componentes React usados no site oficial.

Esta é uma projeção Android. O alvo lógico `pages` deixa o terminal local, e `capabilities.native` seleciona Android. Nenhuma etapa do gerador publica o aplicativo.

O registro CUE fixa o [Pronto](https://github.com/bonisoft3/pronto/tree/ea5e6aa2661d828630ef55601a51076f97e6c350) e o projetor corresponde a [Omnishell](https://github.com/bonisoft3/omnishell/tree/fccb2e668fe8767ae5bc295374c933fec72b6198).
