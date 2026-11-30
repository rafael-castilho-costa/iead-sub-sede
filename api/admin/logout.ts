import type { VercelRequest, VercelResponse } from '@vercel/node';
import { encerrarSessao, prepararRequisicao } from '../_lib/auth';

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (!prepararRequisicao(req, res, 'POST')) {
    return;
  }
  encerrarSessao(res);
  res.status(200).json({ ok: true });
}
