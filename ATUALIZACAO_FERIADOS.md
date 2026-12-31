# Argus Planner — atualização do calendário

## Instalação no projeto existente

1. Faça um backup dos arquivos atuais ou um commit Git.
2. Extraia o ZIP de atualização.
3. Copie os arquivos mantendo as pastas:
   - **lib/holidays.ts** — novo arquivo com feriados, datas móveis e comemorativas.
   - **components/CalendarDates.tsx** — novo componente visual.
   - **components/Planner.tsx** — substitua pelo arquivo completo atualizado.
   - **app/globals.css** — substitua pelo arquivo completo atualizado.
   - **tests/holidays.test.ts** — teste novo (opcional).
4. Não altere o `.env.local`, o Supabase ou os dados armazenados.
5. Execute `npm run dev` (ou reinicie o servidor de desenvolvimento).
6. Abra Agenda > Mês e selecione junho/2027. O dia 24 deve mostrar “São João”, em vermelho. Ao selecionar o dia, aparece a classificação completa.
7. Para verificar, rode `npm run typecheck`, `npm test` e `npm run build`.

Se você personalizou Planner.tsx ou globals.css desde a versão inicial do Argus Planner, faça a mesclagem das mudanças em vez de substituir o arquivo completo. As alterações de interface estão isoladas no import de CalendarDates e nos componentes CalendarDayNumber, CalendarDateLabels e CalendarDayDetails.

## Funcionamento

- Feriados nacionais, estadual de Pernambuco e municipais de Recife são calculados localmente, sem APIs ou chaves.
- Datas móveis, como Páscoa e Sexta-feira Santa, são calculadas em função do ano.
- Datas comemorativas selecionadas são exibidas em cinza; feriados em vermelho e pontos facultativos federais em âmbar.
- Nenhuma dessas datas integra a lista de Task ou a tabela de sincronização do Supabase. Não conta como compromisso, não afeta a produtividade e não dispara push.
- Pontos facultativos de 2026 e 2027 seguem as portarias federais. Para anos futuros, as datas usuais são projeções; confirme as portarias anuais e os decretos locais. Ponto facultativo federal não equivale a folga obrigatória na iniciativa privada.
- As regras ficam em `lib/holidays.ts`; a lista de commemorativas pode ser expandida ali. Não é uma lista exaustiva de todas as datas comemorativas oficiais brasileiras.
- As regras legais atuais podem mudar e devem ser revisadas; feriados excepcionais ou mudanças de legislação precisam ser acrescentados.

## Fontes de referência

- Portaria MGI nº 10.334, de 28/12/2026 — calendário federal 2027:
  https://www.in.gov.br/en/web/dou/-/portaria-mgi-n-10.334-de-28-de-dezembro-de-2026-753080987
- Portaria MGI nº 11.460, de 29/12/2025 — calendário federal 2026:
  https://www.in.gov.br/web/dou/-/portaria-mgi-n-11.460-de-29-de-dezembro-de-2025-678388627
- Prefeitura do Recife — feriados municipais:
  https://www2.recife.pe.gov.br/servico/feriados-municipais
- Lei estadual PE nº 16.059, de 08/06/2017 — Data Magna (6 de março).

## Validação

Foram executados testes de lógica e checagem de tipos; a compilação de produção foi verificada. Ainda é necessário conferir visualmente no navegador do usuário.
