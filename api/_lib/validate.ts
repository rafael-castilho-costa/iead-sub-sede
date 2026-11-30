export interface Aniversariante {
  nome: string;
  data: string;
}

export const MAX_REGISTROS = 3000;
const MAX_NOME = 120;
const DIAS_POR_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function dataValida(valor: string): boolean {
  const match = /^(\d{2})-(\d{2})$/.exec(valor);
  if (!match) {
    return false;
  }
  const mes = Number(match[1]);
  const dia = Number(match[2]);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= DIAS_POR_MES[mes - 1];
}

/**
 * Valida e normaliza o payload recebido (lista de { nome, data: "MM-DD" }).
 * Retorna a lista ordenada e sem duplicados ou a mensagem do primeiro erro.
 */
export function validarAniversariantes(
  corpo: unknown
): { ok: true; itens: Aniversariante[] } | { ok: false; erro: string } {
  if (!Array.isArray(corpo)) {
    return { ok: false, erro: 'O corpo deve ser uma lista de aniversariantes.' };
  }
  if (corpo.length === 0) {
    return { ok: false, erro: 'A lista está vazia. Nada foi publicado.' };
  }
  if (corpo.length > MAX_REGISTROS) {
    return { ok: false, erro: `Lista excede o limite de ${MAX_REGISTROS} registros.` };
  }

  const vistos = new Set<string>();
  const itens: Aniversariante[] = [];

  for (let i = 0; i < corpo.length; i++) {
    const item = corpo[i] as Partial<Aniversariante> | null;
    const nome = typeof item?.nome === 'string' ? item.nome.replace(/\s+/g, ' ').trim() : '';
    const data = typeof item?.data === 'string' ? item.data : '';

    if (!nome || nome.length > MAX_NOME || /[\u0000-\u001f\u007f]/.test(nome)) {
      return { ok: false, erro: `Registro ${i + 1}: nome inválido.` };
    }
    if (!dataValida(data)) {
      return { ok: false, erro: `Registro ${i + 1}: data inválida (esperado MM-DD).` };
    }

    const chave = `${nome.toLocaleLowerCase('pt-BR')}|${data}`;
    if (vistos.has(chave)) {
      continue;
    }
    vistos.add(chave);
    itens.push({ nome, data });
  }

  itens.sort(
    (a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
  );

  return { ok: true, itens };
}
