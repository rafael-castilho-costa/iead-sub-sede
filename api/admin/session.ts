import type { VercelRequest, VercelResponse } from '@vercel/node';
import { prepararRequisicao, responderErroInterno, sessaoValida } from '../_lib/auth';

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (!prepararRequisicao(req, res, 'GET')) {
    return;
  }

  try {
    res.status(200).json({ autenticado: sessaoValida(req) });
  } catch (erro) {
    responderErroInterno(res, erro);
  }
}
