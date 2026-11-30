import { ConfigError } from './auth';

const GITHUB_API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

interface GitHubConfig {
  token: string;
  repo: string;
  branch: string;
  path: string;
}

function getConfig(): GitHubConfig {
  const token = process.env['GITHUB_TOKEN'];
  const repo = process.env['GITHUB_REPO'];
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new ConfigError('GITHUB_TOKEN/GITHUB_REPO ausentes ou inválidos.');
  }
  return {
    token,
    repo,
    branch: process.env['GITHUB_BRANCH'] || 'master',
    path: process.env['GITHUB_DATA_PATH'] || 'src/assets/data/aniversariantes.json'
  };
}

async function chamar(cfg: GitHubConfig, url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'site-admin-aniversariantes',
      ...(init.headers ?? {})
    }
  });
}

export interface ResultadoPublicacao {
  alterado: boolean;
  commitUrl?: string;
}

/** Cria um commit atualizando o JSON no repositório (ou informa que nada mudou). */
export async function publicarArquivo(conteudo: string, mensagem: string): Promise<ResultadoPublicacao> {
  const cfg = getConfig();
  const url = `${GITHUB_API}/repos/${cfg.repo}/contents/${cfg.path}`;

  const atual = await chamar(cfg, `${url}?ref=${encodeURIComponent(cfg.branch)}`);
  let sha: string | undefined;

  if (atual.ok) {
    const dados = (await atual.json()) as { sha: string; content?: string; encoding?: string };
    sha = dados.sha;
    if (dados.content && dados.encoding === 'base64') {
      const existente = Buffer.from(dados.content, 'base64').toString('utf-8');
      if (existente === conteudo) {
        return { alterado: false };
      }
    }
  } else if (atual.status !== 404) {
    throw new GitHubError(`Falha ao ler arquivo atual (HTTP ${atual.status}).`, atual.status);
  }

  const resposta = await chamar(cfg, url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: mensagem,
      content: Buffer.from(conteudo, 'utf-8').toString('base64'),
      branch: cfg.branch,
      ...(sha ? { sha } : {})
    })
  });

  if (!resposta.ok) {
    throw new GitHubError(`Falha ao gravar arquivo (HTTP ${resposta.status}).`, resposta.status);
  }

  const resultado = (await resposta.json()) as { commit?: { html_url?: string } };
  return { alterado: true, commitUrl: resultado.commit?.html_url };
}
