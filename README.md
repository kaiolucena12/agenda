# Argus Planner

Agenda pessoal responsiva em **Node.js, Next.js (App Router), React, TypeScript e Tailwind CSS**. Pode funcionar sem conta, em modo local, ou com login e sincronização via Supabase. Feita em português, com fuso America/Recife (UTC−03).

## Comece agora — sem banco de dados

1. Instale Node.js 22 LTS ou superior (recomendado), se ainda não tiver.
2. Abra a pasta do projeto no VS Code ou no terminal.
3. Execute:

```bash
npm ci
npm run dev
```

Abra http://localhost:3000. Em modo local, os dados ficam no localStorage deste navegador; limpar os dados do site apaga a agenda. Faça backups em Ajustes. O login, a sincronização e o push de verdade precisam da configuração a seguir.

## O que já vem configurado

- Fitness (verde): academia de segunda a sexta, boxe terça e quinta. Como não foram informados horários, os eventos iniciais são de dia inteiro, editáveis. Academia começa em 04/01/2027 e boxe em 05/01/2027.
- RB (azul): grupo profissional, pronto para adicionar demandas.
- Pessoal, Família (rosa), Financeiro e Saúde.
- Demandas sem data: “Fazer plano de saúde” e “Cancelar Cartão de Todos” (exemplos editáveis). No dashboard ou na aba Demandas, adicione, conclua ou abra a tarefa e desmarque “Sem data definida” para agendá-la.
- Fins de semana com sua filha: **sábado e domingo**, a partir de **02/01/2027**, a cada 14 dias, sem término. Janeiro: 02–03, 16–17, 30–31. Fevereiro: 13–14, 27–28. A agenda gera as ocorrências dinamicamente, inclusive em anos seguintes. A família aparece em destaque no dashboard.
- Lembrete inicial do fim de semana às 08:00 do sábado (pode alterar ou desligar). Nenhum horário de retirada/devolução foi presumido.
- Calendário diário, semanal e mensal, pesquisa, filtros e grupos editáveis, subtarefas, prioridades, anotações, histórico de conclusão por ocorrência, edição ou exclusão da série inteira ou da ocorrência individual, modo escuro, backup JSON e instalação PWA.

## Supabase: conta, dados e sincronização

1. Crie um projeto Supabase.
2. No SQL Editor, execute o arquivo completo `supabase/schema.sql`. As regras RLS restringem o estado da agenda ao dono e as tabelas de push são acessadas exclusivamente pelo servidor.
3. Copie `.env.example` para `.env.local` (no Windows, use o Explorador ou PowerShell).
4. Preencha a URL do projeto, a chave anon (legada ou chave publicável compatível) e a service role no ambiente privado:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA
SUPABASE_SERVICE_ROLE_KEY=SUA_CHAVE_PRIVADA_DO_SERVIDOR
```

5. Reinicie `npm run dev`. Crie sua conta na própria tela de login. Se o projeto exigir confirmação de e-mail, confirme antes de entrar. Configure autenticação por e-mail e URLs autorizadas no Supabase para seu domínio.

**Atenção:** o modo local e o modo com conta são separados. Para migrar uma agenda local, exporte o backup JSON antes de ativar Supabase e importe-o após entrar. Não envie a chave service role ao cliente, Git ou chat. A sincronização salva um documento por conta; alterações simultâneas em diferentes aparelhos seguem a lógica da última gravação. Use um aparelho por vez para editar em segurança.

## Notificações push reais (inclusive com o aplicativo fechado)

O projeto inclui Service Worker, manifest, backend de inscrição, rota de teste e rota protegida de envio. Uma notificação push pode ser entregue com a página fechada em um aparelho/navegador compatível. Não é um alarme de precisão, pois o sistema operacional ou a rede podem atrasar/omitir entregas.

1. Configure Supabase conforme acima.
2. No terminal, gere as chaves:

```bash
npm run push:keys
```

3. Preencha em `.env.local` (e no ambiente da hospedagem):

```dotenv
NEXT_PUBLIC_VAPID_PUBLIC_KEY=CHAVE_PUBLICA_GERADA
VAPID_PRIVATE_KEY=CHAVE_PRIVADA_GERADA
VAPID_SUBJECT=mailto:SEU_EMAIL_REAL
CRON_SECRET=TOKEN_ALEATORIO_LONGO_E_PRIVADO
```

4. Publique o app em ambiente Node/Next com HTTPS (fora localhost). Em Vercel, por exemplo, envie o código a um repositório e importe o projeto, configurando todas as variáveis de ambiente. Nunca versione o .env.local.
5. Configure um agendador externo ou cron do servidor para chamar **a cada minuto** a rota abaixo, enviando o token no cabeçalho. Não use o token na URL. O projeto não inclui uma programação automática de execução porque cada provedor tem limites e configurações próprios.

```bash
curl -fsS -H "Authorization: Bearer SEU_CRON_SECRET" https://SEU-DOMINIO/api/push/dispatch
```

Exemplo em servidor Linux, com o segredo configurado em ambiente seguro:

```cron
* * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://SEU-DOMINIO/api/push/dispatch
```

O processo de cron precisa ter acesso à variável de ambiente. A rotina tolera até 20 minutos de atraso do agendador e evita duplicação por ocorrência, horário e aparelho. Para uso pessoal, a lógica consulta o documento da agenda; projetos de grande escala precisam paginar/otimizar a consulta e aplicar controles de taxa e auditoria.

6. No celular, entre na conta. Para instalar:
   - Android: menu do navegador > Instalar aplicativo/Adicionar à tela inicial.
   - iPhone/iPad: Safari > Compartilhar > Adicionar à Tela de Início; abra o aplicativo instalado. Web push exige um sistema/navegador compatível.
7. Em Ajustes, toque em **Ativar neste aparelho**, aceite a permissão e use **Enviar teste**. Faça o teste de ponta a ponta no seu dispositivo, com o app em segundo plano.
8. Escolha o lembrete de cada compromisso. O lembrete para evento de dia inteiro usa 08h. Um compromisso sem data não gera notificação até ser agendado.

O Service Worker oferece instalação e recebimento de push; o carregamento offline completo de todos os arquivos não está implementado. O primeiro carregamento e a sincronização exigem acesso à aplicação.

## Scripts

```bash
npm run dev        # desenvolvimento
npm run typecheck  # checagem TypeScript
npm test           # testes de recorrência e datas
npm run build      # build de produção
npm start          # inicia build de produção
```

## Estrutura

- `app/page.tsx`, `app/layout.tsx`, `app/globals.css`: página e estilos.
- `components/Planner.tsx`: dashboard, calendário, demandas, formulários e ajustes.
- `lib/model.ts`: modelo, data, recorrência e lembretes.
- `lib/supabase.ts`, `lib/server.ts`: integração cliente/servidor.
- `app/api/push/`: inscrição, teste e disparo.
- `public/`: ícones PWA, manifest e Service Worker.
- `supabase/schema.sql`: tabelas, segurança e políticas.
- `tests/model.test.ts`: testes automatizados.

## Limites desta versão

O build de produção, a checagem TypeScript e os testes da lógica de recorrência foram executados. Ainda é necessário validar visualmente em navegadores reais e testar autenticação, Supabase e notificações após configurar e publicar. Este é um projeto pessoal inicial; funções extras sugeridas no planejamento (IA, voz, Kanban, Google Calendar, widget nativo, Pomodoro, relatórios avançados, controle completo de hábitos e anexos) são possíveis evoluções, não funcionalidades já implementadas.

## Calendário de feriados de Recife

Esta versão inclui feriados nacionais, de Pernambuco e do Recife, pontos facultativos federais e datas comemorativas selecionadas, calculados à parte dos compromissos. Veja `ATUALIZACAO_FERIADOS.md` para detalhes e fontes.
