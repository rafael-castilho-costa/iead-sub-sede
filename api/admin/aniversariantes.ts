import type { VercelRequest, VercelResponse } from '@vercel/node';
import { prepararRequisicao, responderErroInterno, sessaoValida } from '../_lib/auth';
import { GitHubError, publicarArquivo } from '../_lib/github';
import { validarAniversariantes } from '../_lib/validate';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!prepararRequisicao(req, res, 'POST')) {
    return;
  }

  try {
    if (!sessaoValida(req)) {
      res.status(401).json({ erro: 'Sessão expirada. Faça login novamente.' });
      return;
    }

    const validacao = validarAniversariantes(req.body);
    if ('erro' in validacao) {
      res.status(400).json({ erro: validacao.erro });
      return;
    }

    const conteudo = JSON.stringify(validacao.itens, null, 2) + '\n';
    const resultado = await publicarArquivo(
      conteudo,
      `chore(aniversariantes): atualiza lista pelo painel admin (${validacao.itens.length} registros)`
    );

    res.status(200).json({
      ok: true,
      total: validacao.itens.length,
      alterado: resultado.alterado,
      commitUrl: resultado.commitUrl ?? null
    });
  } catch (erro) {
    if (erro instanceof GitHubError) {
      console.error('[admin] GitHub:', erro.message);
      const conflito = erro.status === 409 || erro.status === 422;
      res.status(conflito ? 409 : 502).json({
        erro: conflito
          ? 'Houve uma alteração simultânea no arquivo. Tente publicar novamente.'
          : 'Não foi possível gravar no repositório. Avise o responsável técnico.'
      });
      return;
    }
    responderErroInterno(res, erro);
  }
}
