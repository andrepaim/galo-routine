# Rotina do Atleticano no Android

A criança marca a tarefa, comemora e recebe uma manchete do Galo. As estrelas da tarefa ficam disponíveis quando o responsável aprova. O app guarda a rotina e as notícias já baixadas para uso sem conexão. Na primeira instalação, conecte o telefone para parear e carregar a família.

## Instalar e vincular

1. Instale o APK assinado publicado nos [releases](https://github.com/andrepaim/galo-routine/releases). Para atualizar, instale a nova versão por cima da anterior.
2. No site da família com o servidor desta versão, entre com o Google. Na primeira configuração, cadastre o PIN dos pais. Famílias existentes podem precisar entrar novamente com o Google para definir seu PIN.
3. Na área dos pais, abra **Parear Android** e escolha o tipo do aparelho. Use o perfil da criança para o telefone dela. Use o perfil dos pais para um telefone compartilhado que também precisa abrir a área de aprovação.
4. No Android, informe o endereço HTTPS desse mesmo servidor e digite o código de pareamento. Ele expira em cinco minutos e funciona uma vez. Gere um código para cada aparelho.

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

## Atualizar o servidor da família

Use um backup consistente do SQLite antes da primeira atualização. O serviço mantém WAL ativo. Execute o backup com a API de backup do SQLite ou com o comando `.backup` do cliente sqlite3 e valide a cópia com `PRAGMA integrity_check`. Ensaie a atualização sobre a cópia e confira saldos, tarefas pendentes e pedidos de prêmio antes de iniciar o servidor no banco real.

O servidor precisa de `SESSION_SECRET`, configuração de Google OAuth, `PUBLIC_URL` e acesso ao arquivo em `DB_PATH`. O redirecionamento do OAuth é `/api/auth/google/callback` nesse endereço. O APK e o site usam o mesmo servidor. Para voltar à interface web durante o piloto, mantenha o servidor atualizado para preservar as movimentações já feitas no Android.

As notícias são atualizadas pelo servidor. Ele lê o Google Notícias, consulta o feed do Atlético se necessário e preserva as últimas manchetes disponíveis. Use `GALO_FEED_ENABLED=false` para desativar a atualização agendada em ambientes de teste.
