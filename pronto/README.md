# Programa Pronto do Galo Stars

O Pronto descreve o aplicativo oficial: o Android e o site montam as mesmas telas React de `frontend/src/official`. O programa usa Pronto v1.37.1 e CUE v0.18.0. O módulo CUE fixa também Omnishell, Mecha, Sayt e Bayt. [Referência de design oficial](../docs/android/official-design.md)

## Documentos

- `brief.md` resume o produto. `ir.html` é o documento funcional revisado: cada tela, seus estados e os caminhos entre eles, com os critérios de `acceptance.md` que cada caminho atende. O IR cita o SHA-256 do resumo, e `program.cue` cita o SHA-256 do IR.
- `DESIGN.md` é a fonte do visual. O cabeçalho YAML declara as cores, os raios, os tamanhos de texto e a barra inferior. O texto explica o uso de cada cor, a tipografia, a forma dos botões e a navegação. Os papéis de cor do Pronto (`primary`, `accent`, `neutral`…) são, por restrição em `program.cue`, as mesmas cores nomeadas (`chalk`, `gold`, `pitch`…).
- `program.cue` instancia `pronto.#App` com as telas de `shell/screens/*.html`. `spark.cue` declara os rótulos de Hoje usados pelo Android.

## Gerar e verificar

A partir deste diretório, com Python 3 e CUE disponíveis, execute:

```sh
./generate.py
./generate.py --check
python3 test_program.py
```

O gerador confere o módulo e o programa com `cue mod tidy --check` e `cue vet -c`. Também compara telas, estados e caminhos do programa com o IR, verifica os dois resumos SHA-256 e exige que cada critério seja citado. Use `CUE` para escolher o executável. O arquivo `.mise.toml` lista a versão. Os arquivos gerados ficam versionados para que o build funcione sem CUE.

| Arquivo gerado | Quem lê |
| --- | --- |
| `generated-spark/design.json` | `frontend/tailwind.config.js`, para as cores `pitch`, `surface`, `raised`, `chalk`, `mist`, `ash`, `gold`, `secondary` e `danger` do site e do APK |
| `generated-spark/view.json` | O host Android (`SparkPronto.kt`), para o título do app e os rótulos de Hoje |

Para mudar uma cor oficial, edite `DESIGN.md`, execute `./generate.py` e confira as telas. Nenhuma etapa do gerador publica o aplicativo.

O registro CUE fixa o [Pronto](https://github.com/bonisoft3/pronto/tree/ea5e6aa2661d828630ef55601a51076f97e6c350).
