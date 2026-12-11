# Rotina do Atleticano no Android · edição legada pareada

Esta edição descontinuada usa o servidor da família. O aplicativo oficial usa Firebase e pode ser instalado ao lado dela. [Aplicativo oficial](../../README.md) · [Operação do servidor legado](../legacy-self-hosting.md)

A criança marca a tarefa, comemora e recebe uma manchete do Galo. As estrelas da tarefa ficam disponíveis quando o responsável aprova. O app guarda a rotina e as notícias já baixadas para uso sem conexão. Na primeira instalação, conecte o telefone para parear e carregar a família.

## Instalar e vincular

1. Instale o APK assinado publicado no [release pareado 1.0.0-rc.1](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-rc.1). Para atualizar, instale a nova versão por cima da anterior.
2. No site da família com o servidor desta versão, entre com o Google. Na primeira configuração, cadastre o PIN dos pais. Famílias existentes podem precisar entrar novamente com o Google para definir seu PIN.
3. Na área dos pais, abra **Parear Android** e escolha o tipo do aparelho. Use o perfil da criança para o telefone dela. Use o perfil dos pais para um telefone compartilhado que também precisa abrir a área de aprovação.
4. No Android, informe o endereço HTTPS desse mesmo servidor e digite o código de pareamento. Ele expira em cinco minutos e funciona uma vez. Gere um código para cada aparelho.

## Uma rotina completa

Em **Hoje**, toque em **Concluir**. Se o responsável marcou **Requer comprovante**, escreva uma nota ou escolha uma foto no seletor do Android. A tarefa e o comprovante podem aguardar sincronização no aparelho. Quando a família recebe o envio, o responsável vê o comprovante em **Revisões** e pode aprovar ou pedir para refazer. A criança vê o motivo da recusa ao voltar para Hoje.

A comemoração mostra as estrelas em aprovação e o progresso do dia. Depois abre uma notícia do Galo com publicação e data. **Rever meu gol** repete aquele lance. Quando a família já leu as notícias disponíveis, **Já lida** identifica a matéria que voltou a aparecer.

Em **Rotina**, o responsável cria ou edita tarefas, horários, dias da semana, valores em estrelas e prêmios. Um catálogo vazio oferece quatro prêmios iniciais. Nas sugestões do Galo, confira o jogo e ajuste o preço e a disponibilidade antes de salvar. Em **Prêmios**, a criança pode resgatar um item imediato ou pedir um que dependa de aprovação.

Em **Períodos**, o responsável acompanha as estrelas aprovadas, a meta e as datas da família. As configurações permitem definir duração, limites, mensagens de resultado e abertura automática. Ao encerrar, a família vê o resultado daquele período. O saldo disponível continua no extrato.

Para usar comprovantes e criar os quatro prêmios iniciais, atualize o servidor e o site para a mesma tag do APK. No servidor, instale as dependências da tag com `npm ci --prefix backend` e gere o site com `npm ci --prefix frontend` e `npm run build --prefix frontend`. Siga as instruções de atualização e de cópia do banco abaixo.

## Dados da família e extrato de estrelas

No aparelho pareado como responsável, abra a área da família com o PIN e escolha **Mais opções → Editar família**. A tela permite mudar os nomes e o fuso horário, como `America/Sao_Paulo`. As alterações são enviadas ao tocar em **Salvar**.

Em **Prêmios → Extrato de estrelas**, qualquer perfil pareado pode consultar o saldo atual, os créditos, os débitos e os estornos. O extrato mostra a data no fuso da família e o saldo após cada lançamento.

Essas telas precisam de um servidor com a API v1 do piloto Android. O editor usa `GET` e `PUT /api/v1/family` com a sessão pareada e o acesso de responsável liberado pelo PIN. O extrato usa `GET /api/v1/ledger` com a sessão pareada. Para um servidor anterior à API v1, siga a atualização do servidor abaixo.

## Testar sem alterar a família

Use Node 22 a partir do checkout correspondente ao release. O servidor de demonstração usa uma família fictícia, um banco temporário e uma notícia identificada como demonstração. Ele escuta em loopback e apaga o banco da demonstração ao encerrar normalmente.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
node backend/src/alpha-fixture.js
```

Com o telefone autorizado por USB, execute `adb reverse tcp:3203 tcp:3203`. Se houver dois aparelhos conectados, informe o serial com `adb -s SERIAL reverse tcp:3203 tcp:3203` para cada um. No APK, use `http://127.0.0.1:3203` como servidor. A saída do processo mostra os códigos de pareamento e o PIN do responsável. Para gerar outro código, abra `http://127.0.0.1:3203/__fixture/login` no navegador do computador e use a área dos pais.

Para testar notícias reais, inicie a demonstração com `node backend/src/alpha-fixture.js --live-news`. O terminal informa quando os feeds externos terminam de atualizar.

Na família de teste, o saldo inicial é de 12 estrelas. Conclua **Organizar a mochila**, veja a comemoração e a manchete, aprove pelo segundo aparelho e confira o saldo de 15 estrelas nos dois. Feche e reabra o aplicativo para verificar a persistência.

## Teste de regressão em dois emuladores

Use dois AVDs descartáveis já iniciados, com um único usuário Android e sem o Galo instalado. Passe os dois seriais explicitamente e informe o APK que será testado. O script usa Python 3, o `adb` do Android Platform Tools, Node 22 e as dependências do backend.

```sh
npm ci --prefix backend
python3 scripts/android-smoke.py \
  --child emulator-5590 \
  --parent emulator-5592 \
  --apk /caminho/para/galo-routine.apk
```

O teste inicia seu próprio servidor em loopback, instala o APK nos dois AVDs e vincula os perfis pela interface do Android. Ele interrompe apenas a conexão do aparelho da criança com esse servidor, conclui **Organizar a mochila** e verifica a manchete salva e a fila depois de forçar o fechamento do app. Após reconectar, aprova a tarefa pela interface dos responsáveis, confirma a mudança de 12 para 15 estrelas em ambos os AVDs e confere o lançamento no extrato temporário.

O script recusa aparelhos físicos e emuladores com uma instalação ou dados retidos do Galo. Ao terminar, remove as conexões temporárias e os APKs que instalou. Use `--keep-installed` para inspecionar os APKs e perfis de teste depois da execução. Para repetir o teste nessa opção, use AVDs limpos. A compilação do site e as fontes externas de notícias são dispensáveis, pois a manchete de demonstração vem do servidor de teste.

## Atualizar o servidor da família

Use um backup consistente do SQLite antes da primeira atualização. O serviço mantém WAL ativo. Execute o backup com a API de backup do SQLite ou com o comando `.backup` do cliente sqlite3 e valide a cópia com `PRAGMA integrity_check`. Ensaie a atualização sobre a cópia e confira saldos, tarefas pendentes e pedidos de prêmio antes de iniciar o servidor no banco real.

Antes de reiniciar o servidor, confira as variáveis do serviço. Configure `SESSION_SECRET` com um segredo persistente e `ALLOWED_EMAILS` com os endereços Google dos responsáveis, separados por vírgulas. Uma lista vazia impede novos acessos pelo Google. Confira também `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_URL` e o caminho do banco existente em `DB_PATH`. O redirecionamento do OAuth é `/api/auth/google/callback` no endereço público da família. Entre pelo site e gere um código para verificar a atualização antes de vincular o telefone. O APK e o site usam o mesmo servidor. Para voltar à interface web durante o piloto, mantenha o servidor atualizado para preservar as movimentações já feitas no Android.

As notícias são atualizadas pelo servidor. Ele lê o Google Notícias, consulta o feed do Atlético se necessário e preserva as últimas manchetes disponíveis. Use `GALO_FEED_ENABLED=false` para desativar a atualização agendada em ambientes de teste.
