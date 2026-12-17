#!/usr/bin/env node
/**
 * Ambiente local para testar o painel /admin sem a CLI da Vercel.
 *
 * - Compila as funções de /api e as serve em http://localhost:3001
 * - Sobe o Angular (ng serve) com proxy de /api para essa porta
 * - Por padrão SIMULA o GitHub: a publicação grava em .dev-api/ultima-publicacao.json
 *   (nenhum commit, nenhum token, nenhuma chamada de rede). Use --real para usar o GitHub de verdade.
 *
 * Uso: npm run dev:admin [-- --real] [-- --api-only]
 */
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const devDir = join(root, '.dev-api');
const buildDir = join(devDir, 'build');
const saidaMock = join(devDir, 'ultima-publicacao.json');
const API_PORT = 3001;

const args = new Set(process.argv.slice(2));
const usarGitHubReal = args.has('--real');
const somenteApi = args.has('--api-only');

// ---- .env.local (não sobrescreve variáveis já definidas no ambiente) ----
const envPath = join(root, '.env.local');
if (existsSync(envPath)) {
  for (const linha of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linha);
    if (m && !linha.trim().startsWith('#') && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2];
    }
  }
}

// Local: entra no painel sem senha. Use --com-senha para exigir login como em produção.
if (!args.has('--com-senha')) {
  process.env.DEV_ADMIN_SEM_SENHA = '1';
  console.log('[dev] Painel liberado SEM senha (apenas local). Use --com-senha para exigir login.');
}

if (!process.env.ADMIN_PASSWORD) {
  process.env.ADMIN_PASSWORD = 'teste';
  console.log('[dev] ADMIN_PASSWORD não definida; usando a senha de teste: teste');
}
process.env.SESSION_SECRET ||= randomBytes(48).toString('base64');

if (!usarGitHubReal) {
  process.env.GITHUB_TOKEN = 'simulado';
  process.env.GITHUB_REPO = 'simulado/simulado';
}

// ---- Compila /api (TypeScript -> CommonJS) ----
rmSync(buildDir, { recursive: true, force: true });
mkdirSync(buildDir, { recursive: true });
const arquivos = ['api/_lib', 'api/admin'].flatMap((d) =>
  readdirSync(join(root, d))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => `${d}/${f}`)
);
execSync(
  `npx tsc --target es2022 --module commonjs --moduleResolution node --esModuleInterop --skipLibCheck --types node --outDir "${buildDir}" ${arquivos.join(' ')}`,
  { cwd: root, stdio: 'inherit' }
);

// ---- Arquivo de dados que o site lê ----
// No modo simulado, a publicação também grava aqui para a home local refletir a mudança.
// Para não vazar para produção: o arquivo é marcado como "skip-worktree" (o git o ignora em
// status/add/commit) e é restaurado ao estado do git quando este script encerra.
const arquivoDados = 'src/assets/data/aniversariantes.json';
const arquivoDadosAbs = join(root, arquivoDados);
let protegido = false;

function git(comando) {
  return execSync(`git ${comando}`, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
}

function protegerArquivoDeDados() {
  if (protegido) return;
  // Recusa se já houver alterações não commitadas nele (para não perder trabalho ao restaurar).
  if (git(`status --porcelain -- ${arquivoDados}`).trim()) {
    throw new Error(`${arquivoDados} tem alterações não commitadas; commite ou descarte antes de usar o modo simulado.`);
  }
  git(`update-index --skip-worktree ${arquivoDados}`);
  protegido = true;
}

function restaurarArquivoDeDados() {
  if (!protegido) return;
  protegido = false;
  try {
    git(`update-index --no-skip-worktree ${arquivoDados}`);
    git(`checkout -- ${arquivoDados}`);
    console.log(`[dev] ${arquivoDados} restaurado ao estado do git.`);
  } catch (e) {
    console.error(
      `[dev] Não foi possível restaurar ${arquivoDados}. Rode: git update-index --no-skip-worktree ${arquivoDados} && git checkout -- ${arquivoDados}`
    );
  }
}

if (!usarGitHubReal) {
  protegerArquivoDeDados();
  process.on('exit', restaurarArquivoDeDados);
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sinal, () => process.exit(0));
  }
}

// ---- GitHub simulado: intercepta apenas chamadas a api.github.com ----
if (!usarGitHubReal) {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).startsWith('https://api.github.com/')) {
      return fetchOriginal(url, init);
    }
    if ((init.method ?? 'GET') === 'PUT') {
      const { content } = JSON.parse(init.body);
      mkdirSync(devDir, { recursive: true });
      const bytes = Buffer.from(content, 'base64');
      writeFileSync(saidaMock, bytes);
      writeFileSync(arquivoDadosAbs, bytes);
      console.log(`[dev] publicação simulada gravada em ${saidaMock} e em ${arquivoDados} (só local, ignorado pelo git)`);
      return Response.json({ commit: { html_url: 'http://localhost:3001/commit-simulado' } });
    }
    if (existsSync(arquivoDadosAbs)) {
      const content = readFileSync(arquivoDadosAbs).toString('base64');
      return Response.json({ sha: 'simulado', content, encoding: 'base64' });
    }
    return new Response('{}', { status: 404 });
  };
}

// ---- Servidor de API ----
const require = createRequire(import.meta.url);
const rotas = {
  '/api/admin/login': require(join(buildDir, 'admin/login.js')).default,
  '/api/admin/logout': require(join(buildDir, 'admin/logout.js')).default,
  '/api/admin/session': require(join(buildDir, 'admin/session.js')).default,
  '/api/admin/aniversariantes': require(join(buildDir, 'admin/aniversariantes.js')).default
};

const servidor = createServer(async (req, res) => {
  const handler = rotas[(req.url ?? '').split('?')[0]];
  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ erro: 'Rota não encontrada.' }));
    return;
  }

  const partes = [];
  for await (const parte of req) partes.push(parte);
  const bruto = Buffer.concat(partes).toString('utf8');
  try {
    req.body = bruto ? JSON.parse(bruto) : undefined;
  } catch {
    req.body = undefined;
  }

  res.status = (codigo) => {
    res.statusCode = codigo;
    return res;
  };
  res.json = (dados) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(dados));
    return res;
  };

  await handler(req, res);
});

servidor.listen(API_PORT, '127.0.0.1', () => {
  console.log(`[dev] API em http://localhost:${API_PORT} (GitHub ${usarGitHubReal ? 'REAL' : 'SIMULADO'})`);
  if (!process.env.DEV_ADMIN_SEM_SENHA) {
    console.log(`[dev] Senha do painel: ${process.env.ADMIN_PASSWORD === 'teste' ? 'teste' : 'a de ADMIN_PASSWORD no .env.local'}`);
  }
});

if (!somenteApi) {
  // NG_PORT (opcional) permite usar outra porta quando a 4200 já está ocupada.
  const ngPort = /^\d+$/.test(process.env.NG_PORT ?? '') ? process.env.NG_PORT : '4200';
  console.log(`[dev] Subindo o Angular... abra http://localhost:${ngPort}/admin quando ele terminar de compilar.`);
  const ngArgs = ['ng', 'serve', '--proxy-config', 'proxy.conf.json'];
  if (ngPort !== '4200') {
    ngArgs.push('--port', ngPort);
  }
  const ng = spawn('npx', ngArgs, {
    cwd: root,
    stdio: 'inherit',
    shell: true
  });
  ng.on('exit', () => {
    servidor.close();
    process.exit(0);
  });
}
