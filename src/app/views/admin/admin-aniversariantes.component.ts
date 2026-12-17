import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminAniversariantesService, ResultadoPublicacao } from './admin-aniversariantes.service';
import { AniversarianteImportado, lerPlanilha } from './aniversariantes-parser';

type Estado = 'verificando' | 'login' | 'painel';

const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;
const MAX_NOME = 120;
const MAX_REGISTROS = 3000;
const DIAS_POR_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

function normalizarNome(nome: string): string {
  return nome.replace(/\s+/g, ' ').trim();
}

function chaveDe(item: AniversarianteImportado): string {
  return `${item.nome.toLocaleLowerCase('pt-BR')}|${item.data}`;
}

function ordenar(itens: AniversarianteImportado[]): AniversarianteImportado[] {
  return [...itens].sort(
    (a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
  );
}

@Component({
  selector: 'app-admin-aniversariantes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-aniversariantes.component.html',
  styleUrl: './admin-aniversariantes.component.scss'
})
export class AdminAniversariantesComponent implements OnInit {
  private readonly service = inject(AdminAniversariantesService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly meses = MESES;

  estado: Estado = 'verificando';

  senha = '';
  entrando = false;
  erroLogin = '';

  // Lista de trabalho (o que será publicado) e o último estado publicado/carregado.
  lista: AniversarianteImportado[] = [];
  carregandoLista = false;
  erroLista = '';
  filtro = '';
  private listaOriginalJson = '[]';

  // Cadastro manual
  novoNome = '';
  novoDia: number | null = null;
  novoMes = 1;
  erroManual = '';
  okManual = '';

  // Importação de planilha
  forcarMesDaAba = true;
  arquivoNome = '';
  lendo = false;
  erroArquivo = '';
  importados: AniversarianteImportado[] = [];
  avisos: string[] = [];
  private arquivoBuffer: ArrayBuffer | null = null;

  publicando = false;
  erroPublicacao = '';
  resultado: ResultadoPublicacao | null = null;

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.service.sessaoAtiva().subscribe({
      next: (ativa) => {
        this.estado = ativa ? 'painel' : 'login';
        if (ativa) {
          this.carregarLista();
        }
      },
      error: () => (this.estado = 'login')
    });
  }

  get listaFiltrada(): AniversarianteImportado[] {
    const termo = this.filtro.trim().toLocaleLowerCase('pt-BR');
    return termo ? this.lista.filter((i) => i.nome.toLocaleLowerCase('pt-BR').includes(termo)) : this.lista;
  }

  get alterada(): boolean {
    return JSON.stringify(this.lista) !== this.listaOriginalJson;
  }

  get diasDoMes(): number {
    return DIAS_POR_MES[this.novoMes - 1];
  }

  entrar(): void {
    if (!this.senha || this.entrando) {
      return;
    }

    this.entrando = true;
    this.erroLogin = '';

    this.service.login(this.senha).subscribe({
      next: () => {
        this.senha = '';
        this.entrando = false;
        this.estado = 'painel';
        this.carregarLista();
      },
      error: (erro: HttpErrorResponse) => {
        this.entrando = false;
        this.erroLogin = this.mensagemDeErro(erro, 'Não foi possível entrar agora.');
      }
    });
  }

  sair(): void {
    this.service.logout().subscribe({
      complete: () => {
        this.limparPlanilha();
        this.estado = 'login';
      }
    });
  }

  carregarLista(): void {
    this.carregandoLista = true;
    this.erroLista = '';

    this.service.carregarAtual().subscribe({
      next: (itens) => {
        this.definirLista(Array.isArray(itens) ? itens : []);
        this.carregandoLista = false;
      },
      error: () => {
        this.carregandoLista = false;
        this.erroLista =
          'Não foi possível carregar a lista atual do site. Você pode importar uma planilha, mas cadastros manuais só devem ser feitos com a lista carregada.';
      }
    });
  }

  // ---------- Cadastro manual ----------

  adicionarManual(): void {
    this.erroManual = '';
    this.okManual = '';

    const nome = normalizarNome(this.novoNome);
    const dia = Number(this.novoDia);

    if (!nome) {
      this.erroManual = 'Informe o nome.';
      return;
    }
    if (nome.length > MAX_NOME || /[\u0000-\u001f\u007f]/.test(nome)) {
      this.erroManual = `Nome inválido (máximo de ${MAX_NOME} caracteres).`;
      return;
    }
    if (!Number.isInteger(dia) || dia < 1 || dia > this.diasDoMes) {
      this.erroManual = `Dia inválido para ${MESES[this.novoMes - 1]} (1 a ${this.diasDoMes}).`;
      return;
    }
    if (this.lista.length >= MAX_REGISTROS) {
      this.erroManual = `Limite de ${MAX_REGISTROS} registros atingido.`;
      return;
    }

    const item: AniversarianteImportado = {
      nome,
      data: `${String(this.novoMes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    };

    if (this.lista.some((i) => chaveDe(i) === chaveDe(item))) {
      this.erroManual = 'Esse aniversariante já está na lista.';
      return;
    }

    this.lista = ordenar([...this.lista, item]);
    this.resultado = null;
    this.okManual = `${nome} adicionado(a) em ${this.formatarData(item.data)}.`;
    this.novoNome = '';
    this.novoDia = null;
  }

  remover(item: AniversarianteImportado): void {
    this.lista = this.lista.filter((i) => i !== item);
    this.resultado = null;
    if (this.editando === item) {
      this.cancelarEdicao();
    }
  }

  // ---------- Edição inline ----------

  editando: AniversarianteImportado | null = null;
  editNome = '';
  editDia: number | null = null;
  editMes = 1;
  erroEdicao = '';

  get diasDoMesEdicao(): number {
    return DIAS_POR_MES[this.editMes - 1];
  }

  editar(item: AniversarianteImportado): void {
    const [mes, dia] = item.data.split('-').map(Number);
    this.editando = item;
    this.editNome = item.nome;
    this.editMes = mes;
    this.editDia = dia;
    this.erroEdicao = '';
  }

  aoMudarMesEdicao(): void {
    if (this.editDia !== null && this.editDia > this.diasDoMesEdicao) {
      this.editDia = this.diasDoMesEdicao;
    }
  }

  cancelarEdicao(): void {
    this.editando = null;
    this.erroEdicao = '';
  }

  salvarEdicao(): void {
    if (!this.editando) {
      return;
    }

    const nome = normalizarNome(this.editNome);
    const dia = Number(this.editDia);

    if (!nome) {
      this.erroEdicao = 'Informe o nome.';
      return;
    }
    if (nome.length > MAX_NOME || /[\u0000-\u001f\u007f]/.test(nome)) {
      this.erroEdicao = `Nome inválido (máximo de ${MAX_NOME} caracteres).`;
      return;
    }
    if (!Number.isInteger(dia) || dia < 1 || dia > this.diasDoMesEdicao) {
      this.erroEdicao = `Dia inválido para ${MESES[this.editMes - 1]} (1 a ${this.diasDoMesEdicao}).`;
      return;
    }

    const atualizado: AniversarianteImportado = {
      nome,
      data: `${String(this.editMes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    };

    const alvo = this.editando;
    if (this.lista.some((i) => i !== alvo && chaveDe(i) === chaveDe(atualizado))) {
      this.erroEdicao = 'Já existe um aniversariante com esse nome e data.';
      return;
    }

    this.lista = ordenar(this.lista.map((i) => (i === alvo ? atualizado : i)));
    this.resultado = null;
    this.cancelarEdicao();
  }

  aoMudarMes(): void {
    if (this.novoDia !== null && this.novoDia > this.diasDoMes) {
      this.novoDia = this.diasDoMes;
    }
  }

  descartarAlteracoes(): void {
    this.lista = JSON.parse(this.listaOriginalJson) as AniversarianteImportado[];
    this.resultado = null;
    this.erroPublicacao = '';
  }

  // ---------- Planilha ----------

  async aoSelecionarArquivo(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';

    if (!arquivo) {
      return;
    }

    this.limparPlanilha();

    if (!/\.xlsx$/i.test(arquivo.name)) {
      this.erroArquivo = 'Envie um arquivo no formato .xlsx.';
      return;
    }
    if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
      this.erroArquivo = 'Arquivo maior que 5 MB.';
      return;
    }

    this.arquivoNome = arquivo.name;
    this.arquivoBuffer = await arquivo.arrayBuffer();
    await this.processar();
  }

  async alterarOpcao(): Promise<void> {
    if (this.arquivoBuffer) {
      await this.processar();
    }
  }

  /** Acrescenta à lista os importados que ainda não existem nela. */
  mesclarImportados(): void {
    const existentes = new Set(this.lista.map(chaveDe));
    const novos = this.importados.filter((i) => !existentes.has(chaveDe(i)));
    this.lista = ordenar([...this.lista, ...novos]).slice(0, MAX_REGISTROS);
    this.finalizarImportacao();
  }

  /** Descarta a lista atual e usa somente o conteúdo da planilha. */
  substituirPorImportados(): void {
    this.lista = ordenar(this.importados);
    this.finalizarImportacao();
  }

  get novosNaImportacao(): number {
    const existentes = new Set(this.lista.map(chaveDe));
    return this.importados.filter((i) => !existentes.has(chaveDe(i))).length;
  }

  // ---------- Publicação ----------

  publicar(): void {
    if (!this.lista.length || !this.alterada || this.publicando) {
      return;
    }

    this.publicando = true;
    this.erroPublicacao = '';
    this.resultado = null;

    this.service.publicar(this.lista).subscribe({
      next: (resultado) => {
        this.publicando = false;
        this.resultado = resultado;
        this.listaOriginalJson = JSON.stringify(this.lista);
      },
      error: (erro: HttpErrorResponse) => {
        this.publicando = false;
        if (erro.status === 401) {
          this.estado = 'login';
          this.erroLogin = 'Sessão expirada. Entre novamente para publicar (sua lista de trabalho foi mantida).';
          return;
        }
        this.erroPublicacao = this.mensagemDeErro(erro, 'Não foi possível publicar agora.');
      }
    });
  }

  formatarData(mmdd: string): string {
    const [mes, dia] = mmdd.split('-');
    return `${dia}/${mes}`;
  }

  private definirLista(itens: AniversarianteImportado[]): void {
    this.lista = ordenar(itens);
    this.listaOriginalJson = JSON.stringify(this.lista);
  }

  private finalizarImportacao(): void {
    this.resultado = null;
    this.limparPlanilha();
  }

  private async processar(): Promise<void> {
    if (!this.arquivoBuffer) {
      return;
    }

    this.lendo = true;
    this.erroArquivo = '';

    try {
      const { itens, avisos } = await lerPlanilha(this.arquivoBuffer, { forcarMesDaAba: this.forcarMesDaAba });
      this.importados = itens;
      this.avisos = avisos;
      if (!itens.length) {
        this.erroArquivo = 'Nenhum aniversariante encontrado. Confira se nome está na coluna B e data na coluna D, a partir da linha 4.';
      }
    } catch {
      this.importados = [];
      this.avisos = [];
      this.erroArquivo = 'Não foi possível ler a planilha. Verifique se o arquivo é um .xlsx válido.';
    } finally {
      this.lendo = false;
    }
  }

  private limparPlanilha(): void {
    this.arquivoNome = '';
    this.arquivoBuffer = null;
    this.importados = [];
    this.avisos = [];
    this.erroArquivo = '';
  }

  private mensagemDeErro(erro: HttpErrorResponse, padrao: string): string {
    const mensagem = (erro.error as { erro?: unknown } | null)?.erro;
    return typeof mensagem === 'string' ? mensagem : padrao;
  }
}
