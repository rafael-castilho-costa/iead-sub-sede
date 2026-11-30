import { extrairAniversariantes, lerMesEDia, valorDeCelula } from './aniversariantes-parser';

describe('aniversariantes-parser', () => {
  describe('lerMesEDia', () => {
    it('lê Date em UTC sem deslocar o dia', () => {
      expect(lerMesEDia(new Date(Date.UTC(2026, 1, 14)))).toEqual({ mes: 2, dia: 14 });
    });

    it('lê textos dd/mm/aaaa, dd/mm e aaaa-mm-dd', () => {
      expect(lerMesEDia('09/01/2026')).toEqual({ mes: 1, dia: 9 });
      expect(lerMesEDia('9/1')).toEqual({ mes: 1, dia: 9 });
      expect(lerMesEDia('2026-03-05')).toEqual({ mes: 3, dia: 5 });
    });

    it('lê número serial do Excel', () => {
      // 46067 = 14/02/2026
      expect(lerMesEDia(46067)).toEqual({ mes: 2, dia: 14 });
    });

    it('rejeita datas impossíveis e valores vazios', () => {
      expect(lerMesEDia('31/02/2026')).toBeNull();
      expect(lerMesEDia('abc')).toBeNull();
      expect(lerMesEDia(null)).toBeNull();
    });

    it('aceita 29/02 (aniversário recorrente)', () => {
      expect(lerMesEDia('29/02/2000')).toEqual({ mes: 2, dia: 29 });
    });
  });

  describe('extrairAniversariantes', () => {
    const aba = (titulo: string, linhas: Array<[unknown, unknown]>) => ({
      titulo,
      linhas: linhas.map(([nome, data], i) => ({ linha: i + 4, nome, data }))
    });

    it('ordena, remove duplicados e ignora linhas sem nome', () => {
      const r = extrairAniversariantes(
        [
          aba('Fevereiro', [
            ['Maria', '10/02/1990'],
            [null, '11/02/1990'],
            ['  ana  ', '03/02/1990'],
            ['MARIA', '10/02/1990']
          ])
        ],
        { forcarMesDaAba: true }
      );
      expect(r.itens).toEqual([
        { nome: 'ana', data: '02-03' },
        { nome: 'Maria', data: '02-10' }
      ]);
      expect(r.avisos).toEqual([]);
    });

    it('avisa data inválida e ignora o registro', () => {
      const r = extrairAniversariantes([aba('Janeiro', [['João', 'xx']])], { forcarMesDaAba: true });
      expect(r.itens).toEqual([]);
      expect(r.avisos.length).toBe(1);
    });

    it('força o mês da aba quando solicitado, com aviso', () => {
      const r = extrairAniversariantes([aba('Março', [['Paulo', '05/04/1990']])], { forcarMesDaAba: true });
      expect(r.itens).toEqual([{ nome: 'Paulo', data: '03-05' }]);
      expect(r.avisos.length).toBe(1);
    });

    it('mantém o mês da data quando não forçado, com aviso', () => {
      const r = extrairAniversariantes([aba('Março', [['Paulo', '05/04/1990']])], { forcarMesDaAba: false });
      expect(r.itens).toEqual([{ nome: 'Paulo', data: '04-05' }]);
      expect(r.avisos.length).toBe(1);
    });

    it('ignora registro cujo dia não existe no mês forçado', () => {
      const r = extrairAniversariantes([aba('Abril', [['Lia', '31/05/1990']])], { forcarMesDaAba: true });
      expect(r.itens).toEqual([]);
      expect(r.avisos.length).toBe(2);
    });

    it('avisa sobre abas que não são meses', () => {
      const r = extrairAniversariantes([aba('Capa', [['X', '01/01/2000']])], { forcarMesDaAba: true });
      expect(r.avisos[0]).toContain('Capa');
    });
  });

  describe('valorDeCelula', () => {
    it('extrai resultado de fórmula, rich text e texto', () => {
      expect(valorDeCelula({ formula: 'A1', result: 'x' })).toBe('x');
      expect(valorDeCelula({ richText: [{ text: 'a' }, { text: 'b' }] })).toBe('ab');
      expect(valorDeCelula({ text: 'link', hyperlink: 'http://x' })).toBe('link');
      expect(valorDeCelula('puro')).toBe('puro');
    });
  });
});
