import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const COOKIE_NAME = 'admin_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const COOKIE_PATH = '/api/admin';

export class ConfigError extends Error {}

function getSecret(): string {
  const secret = process.env['SESSION_SECRET'];
  if (!secret || secret.length < 32) {
    throw new ConfigError('SESSION_SECRET ausente ou menor que 32 caracteres.');
  }
  return secret;
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Compara a senha informada com ADMIN_PASSWORD em tempo constante. */
export function senhaConfere(informada: string): boolean {
  const esperada = process.env['ADMIN_PASSWORD'];
  if (!esperada) {
    throw new ConfigError('ADMIN_PASSWORD não configurada.');
  }
  return timingSafeEqual(sha256(informada), sha256(esperada));
}

function assinar(payload: string): string {
  return createHmac('sha256', getSecret()).update(payload).digest('base64url');
}

function criarToken(): string {
  const expiraEm = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = String(expiraEm);
  return `${payload}.${assinar(payload)}`;
}

function lerCookie(req: VercelRequest, nome: string): string | null {
  const header = req.headers.cookie;
  if (!header) {
    return null;
  }
  for (const parte of header.split(';')) {
    const [chave, ...resto] = parte.trim().split('=');
    if (chave === nome) {
      return resto.join('=');
    }
  }
  return null;
}

/**
 * Libera o painel sem senha, SOMENTE no ambiente local (npm run dev:admin).
 * Exige DEV_ADMIN_SEM_SENHA=1 (definida apenas por scripts/dev-admin.mjs) e é
 * ignorada se houver qualquer sinal de produção (Vercel / NODE_ENV=production).
 */
function bypassLocalAtivo(): boolean {
  return (
    process.env['DEV_ADMIN_SEM_SENHA'] === '1' &&
    !process.env['VERCEL'] &&
    !process.env['VERCEL_ENV'] &&
    process.env['NODE_ENV'] !== 'production'
  );
}

export function sessaoValida(req: VercelRequest): boolean {
  if (bypassLocalAtivo()) {
    return true;
  }

  const token = lerCookie(req, COOKIE_NAME);
  if (!token) {
    return false;
  }

  const [payload, assinatura, extra] = token.split('.');
  if (!payload || !assinatura || extra !== undefined) {
    return false;
  }

  const esperada = Buffer.from(assinar(payload));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) {
    return false;
  }

  const expiraEm = Number(payload);
  return Number.isFinite(expiraEm) && expiraEm > Math.floor(Date.now() / 1000);
}

export function iniciarSessao(res: VercelResponse): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${criarToken()}; HttpOnly; Secure; SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=${SESSION_TTL_SECONDS}`
  );
}

export function encerrarSessao(res: VercelResponse): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=0`
  );
}

/** Garante método, JSON e resposta sem cache. Retorna false se já respondeu. */
export function prepararRequisicao(
  req: VercelRequest,
  res: VercelResponse,
  metodo: 'GET' | 'POST'
): boolean {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== metodo) {
    res.setHeader('Allow', metodo);
    res.status(405).json({ erro: 'Método não permitido.' });
    return false;
  }

  if (metodo === 'POST' && !String(req.headers['content-type'] ?? '').includes('application/json')) {
    res.status(415).json({ erro: 'Content-Type deve ser application/json.' });
    return false;
  }

  return true;
}

export function responderErroInterno(res: VercelResponse, erro: unknown): void {
  if (erro instanceof ConfigError) {
    console.error('[admin] configuração incompleta:', erro.message);
    res.status(500).json({ erro: 'Servidor sem configuração completa. Avise o responsável técnico.' });
    return;
  }
  console.error('[admin] erro inesperado:', erro);
  res.status(500).json({ erro: 'Erro inesperado. Tente novamente.' });
}
