# IeadSubSede

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 19.0.7.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Karma](https://karma-runner.github.io) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Painel admin de aniversariantes (`/admin`)

Permite que um usuário autorizado envie a planilha `.xlsx` pelo navegador e atualize a seção de aniversariantes sem rodar scripts.

**Fluxo:** login com senha → upload da planilha → o navegador lê o arquivo e mostra uma pré-visualização com avisos → "Publicar no site" → a função `/api/admin/aniversariantes` valida os dados e faz **commit** de `src/assets/data/aniversariantes.json` no GitHub → o push dispara o deploy normal da Vercel (o site reflete a mudança quando o deploy termina).

A planilha segue o mesmo formato do script abaixo (abas por mês, nome na coluna B, data na coluna D, a partir da linha 4). A lista enviada **substitui** a atual.

### Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `ADMIN_PASSWORD` | sim | Senha de acesso ao painel. |
| `SESSION_SECRET` | sim | Segredo aleatório (mín. 32 caracteres) para assinar o cookie de sessão. Ex.: `openssl rand -base64 48`. |
| `GITHUB_TOKEN` | sim | Fine-grained token restrito a **este repositório**, com permissão `Contents: Read and write`. |
| `GITHUB_REPO` | sim | `dono/repositorio`. |
| `GITHUB_BRANCH` | não | Branch monitorada pelo deploy (padrão `master`). |
| `GITHUB_DATA_PATH` | não | Caminho do JSON (padrão `src/assets/data/aniversariantes.json`). |

Nunca versione esses valores. Se a senha ou o token vazarem, troque-os e revogue o token no GitHub.

### Testar localmente

`ng serve` não executa as funções de `/api`. Para testar o fluxo completo use a CLI da Vercel (`npx vercel dev`) com as variáveis acima em `.env.local` (`.env*` e `.vercel` estão no `.gitignore`).

### Segurança e limitações

- Sessão em cookie `HttpOnly; Secure; SameSite=Strict`, válida por 8 horas; senha comparada em tempo constante.
- Não há limite de tentativas de login por IP (só um atraso fixo após erro). Use senha longa e, se necessário, ative o Vercel Firewall/Rate Limiting em `/api/admin/login`.
- Todos os administradores compartilham a mesma senha e os commits saem em nome do dono do `GITHUB_TOKEN` (não há trilha por usuário).
- `/admin` tem `noindex` e está bloqueado no `robots.txt`.

## Importar aniversariantes (Excel -> JSON)

> Alternativa manual: continua válida e usa a mesma regra de leitura do painel.

Esta aplicação usa o arquivo `src/assets/data/aniversariantes.json` para exibir os aniversariantes da semana na Home.

### Pré-requisitos

1. Ter Python instalado e disponível no terminal (`python --version`).
2. Ter a planilha `.xlsx` ou `.xltx` com os aniversariantes por mês.

### Passo a passo

1. Coloque/atualize a planilha em um caminho local (exemplo: `C:\Users\seu.usuario\Downloads\Aniversariantes Sub Sede - 2026.xltx.xlsx`).
2. Rode o import com o caminho da planilha:

```bash
npm run import:aniversariantes -- --input "C:\Users\seu.usuario\Downloads\Aniversariantes Sub Sede - 2026.xltx.xlsx" --output "src/assets/data/aniversariantes.json" --strict-sheet-month
```

3. O script vai gerar/atualizar o JSON em `src/assets/data/aniversariantes.json`.
4. Suba a aplicação (`npm start`) e confira a seção de aniversariantes na Home.

### O que cada parâmetro faz

- `--input`: caminho do arquivo Excel.
- `--output`: caminho do JSON de saída.
- `--strict-sheet-month`: se a data estiver com mês diferente do nome da aba, o script ajusta para o mês da aba e emite aviso.

### Observações sobre o formato

- O JSON final fica no padrão:
  - `nome`
  - `data` em `MM-DD` (ex.: `02-14`)
- O ano da planilha não é usado, porque aniversário recorrente considera apenas mês/dia.
