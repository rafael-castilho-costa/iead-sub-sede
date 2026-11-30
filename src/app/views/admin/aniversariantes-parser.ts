/**
 * Extrai aniversariantes de uma planilha com uma aba por mês.
 * Port da lógica de scripts/import-aniversariantes.py:
 * - nome na coluna B, data na coluna D, dados a partir da linha 4.
 */

export interface AniversarianteImportado {
  nome: string;
  /** Formato MM-DD (o ano é ignorado: aniversário é recorrente). */
  data: string;
}

export interface LinhaPlanilha {
  /** Número da linha na planilha (1-based), usado nos avisos. */
  linha: number;
  nome: unknown;
  data: unknown;
}

export interface AbaPlanilha {
  titulo: string;
  linhas: LinhaPlanilha[];
}

export interface ResultadoImportacao {
  itens: AniversarianteImportado[];
  avisos: string[];
}

export interface OpcoesImportacao {
  /** Se o mês da data divergir do nome da aba, usa o mês da aba (e avisa). */
  forcarMesDaAba: boolean;
}

export const PRIMEIRA_LINHA_DADOS = 4;

const MES_POR_ABA: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12
};

const DIAS_POR_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function normalizarTitulo(titulo: string): string {
  return titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

function mesEDiaValidos(mes: number, dia: number): boolean {
  return Number.isInteger(mes) && Number.isInteger(dia) && mes >= 1 && mes <= 12 && dia >= 1 && dia <= DIAS_POR_MES[mes - 1];
}

/** Converte o valor de uma célula em { mes, dia }; null se não for uma data reconhecível. */
export function lerMesEDia(valor: unknown): { mes: number; dia: number } | null {
  let resultado: { mes: number; dia: number } | null = null;

  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    // exceljs devolve datas em UTC à meia-noite; getters UTC evitam deslocar o dia.
    resultado = { mes: valor.getUTCMonth() + 1, dia: valor.getUTCDate() };
  } else if (typeof valor === 'number' && Number.isFinite(valor)) {
    const data = new Date(Date.UTC(1899, 11, 30) + Math.round(valor) * 86_400_000);
    resultado = { mes: data.getUTCMonth() + 1, dia: data.getUTCDate() };
  } else if (typeof valor === 'string') {
    const texto = valor.trim();
    let m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(texto);
    if (m) {
      resultado = { dia: Number(m[1]), mes: Number(m[2]) };
    } else {
      m = /^\d{4}-(\d{2})-(\d{2})$/.exec(texto);
      if (m) {
        resultado = { mes: Number(m[1]), dia: Number(m[2]) };
      }
    }
  }

  return resultado && mesEDiaValidos(resultado.mes, resultado.dia) ? resultado : null;
}

function formatar(mes: number, dia: number): string {
  return `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function extrairAniversariantes(abas: AbaPlanilha[], opcoes: OpcoesImportacao): ResultadoImportacao {
  const avisos: string[] = [];
  const vistos = new Set<string>();
  const itens: AniversarianteImportado[] = [];

  for (const aba of abas) {
    const mesEsperado = MES_POR_ABA[normalizarTitulo(aba.titulo)];
    if (!mesEsperado) {
      avisos.push(`Aba "${aba.titulo}" não é um mês; as linhas dela foram lidas mesmo assim.`);
    }

    for (const linha of aba.linhas) {
      const nome = linha.nome == null ? '' : String(linha.nome).replace(/\s+/g, ' ').trim();
      if (!nome) {
        continue;
      }

      const lida = lerMesEDia(linha.data);
      if (!lida) {
        avisos.push(`${aba.titulo}, linha ${linha.linha}: data inválida para "${nome}".`);
        continue;
      }

      let { mes } = lida;
      const { dia } = lida;

      if (mesEsperado && mes !== mesEsperado) {
        avisos.push(
          `${aba.titulo}, linha ${linha.linha}: mês da data (${formatar(mes, dia)}) difere da aba para "${nome}"` +
            (opcoes.forcarMesDaAba ? '; ajustado para o mês da aba.' : '.')
        );
        if (opcoes.forcarMesDaAba) {
          mes = mesEsperado;
          if (!mesEDiaValidos(mes, dia)) {
            avisos.push(`${aba.titulo}, linha ${linha.linha}: dia ${dia} não existe no mês da aba; "${nome}" ignorado.`);
            continue;
          }
        }
      }

      const data = formatar(mes, dia);
      const chave = `${nome.toLocaleLowerCase('pt-BR')}|${data}`;
      if (vistos.has(chave)) {
        continue;
      }
      vistos.add(chave);
      itens.push({ nome, data });
    }
  }

  itens.sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
  return { itens, avisos };
}

/** Converte o valor bruto de uma célula do exceljs em algo que o parser entende. */
export function valorDeCelula(valor: unknown): unknown {
  if (valor && typeof valor === 'object' && !(valor instanceof Date)) {
    const v = valor as { result?: unknown; richText?: Array<{ text: string }>; text?: unknown };
    if ('result' in v) {
      return v.result;
    }
    if (Array.isArray(v.richText)) {
      return v.richText.map((parte) => parte.text).join('');
    }
    if ('text' in v) {
      return v.text;
    }
    return null;
  }
  return valor;
}

/** Lê um .xlsx (ArrayBuffer) via exceljs, carregado sob demanda para não pesar o bundle inicial. */
export async function lerPlanilha(arquivo: ArrayBuffer, opcoes: OpcoesImportacao): Promise<ResultadoImportacao> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arquivo);

  const abas: AbaPlanilha[] = workbook.worksheets.map((ws) => {
    const linhas: LinhaPlanilha[] = [];
    for (let n = PRIMEIRA_LINHA_DADOS; n <= ws.rowCount; n++) {
      const row = ws.getRow(n);
      linhas.push({
        linha: n,
        nome: valorDeCelula(row.getCell(2).value),
        data: valorDeCelula(row.getCell(4).value)
      });
    }
    return { titulo: ws.name, linhas };
  });

  return extrairAniversariantes(abas, opcoes);
}
