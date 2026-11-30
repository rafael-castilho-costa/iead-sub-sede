import type { VercelRequest, VercelResponse } from '@vercel/node';
import { iniciarSessao, prepararRequisicao, responderErroInterno, senhaConfere } from '../_lib/auth';

const ATRASO_FALHA_MS = 600;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!prepararRequisicao(req, res, 'POST')) {
    return;
  }

  try {
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : '';

    if (!senha || senha.length > 256 || !senhaConfere(senha)) {
      // Atraso fixo para desencorajar tentativa e erro em sequência.
      await new Promise((resolve) => setTimeout(resolve, ATRASO_FALHA_MS));
      res.status(401).json({ erro: 'Senha incorreta.' });
      return;
    }

    iniciarSessao(res);
    res.status(200).json({ ok: true });
  } catch (erro) {
    responderErroInterno(res, erro);
  }
}
