import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminAniversariantesService, ResultadoPublicacao } from './admin-aniversariantes.service';
import { AniversarianteImportado, lerPlanilha } from './aniversariantes-parser';

type Estado = 'verificando' | 'login' | 'painel';

const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;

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

  estado: Estado = 'verificando';

  senha = '';
  entrando = false;
  erroLogin = '';

  forcarMesDaAba = true;
  arquivoNome = '';
  lendo = false;
  erroArquivo = '';
  itens: AniversarianteImportado[] = [];
  avisos: string[] = [];

  publicando = false;
  erroPublicacao = '';
  resultado: ResultadoPublicacao | null = null;

  private arquivoBuffer: ArrayBuffer | null = null;

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.service.sessaoAtiva().subscribe({
      next: (ativa) => (this.estado = ativa ? 'painel' : 'login'),
      error: () => (this.estado = 'login')
    });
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

  publicar(): void {
    if (!this.itens.length || this.publicando) {
      return;
    }

    this.publicando = true;
    this.erroPublicacao = '';
    this.resultado = null;

    this.service.publicar(this.itens).subscribe({
      next: (resultado) => {
        this.publicando = false;
        this.resultado = resultado;
      },
      error: (erro: HttpErrorResponse) => {
        this.publicando = false;
        if (erro.status === 401) {
          this.estado = 'login';
          this.erroLogin = 'Sessão expirada. Entre novamente para publicar.';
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

  private async processar(): Promise<void> {
    if (!this.arquivoBuffer) {
      return;
    }

    this.lendo = true;
    this.erroArquivo = '';
    this.resultado = null;

    try {
      const { itens, avisos } = await lerPlanilha(this.arquivoBuffer, { forcarMesDaAba: this.forcarMesDaAba });
      this.itens = itens;
      this.avisos = avisos;
      if (!itens.length) {
        this.erroArquivo = 'Nenhum aniversariante encontrado. Confira se nome está na coluna B e data na coluna D, a partir da linha 4.';
      }
    } catch {
      this.itens = [];
      this.avisos = [];
      this.erroArquivo = 'Não foi possível ler a planilha. Verifique se o arquivo é um .xlsx válido.';
    } finally {
      this.lendo = false;
    }
  }

  private limparPlanilha(): void {
    this.arquivoNome = '';
    this.arquivoBuffer = null;
    this.itens = [];
    this.avisos = [];
    this.erroArquivo = '';
    this.erroPublicacao = '';
    this.resultado = null;
  }

  private mensagemDeErro(erro: HttpErrorResponse, padrao: string): string {
    const mensagem = (erro.error as { erro?: unknown } | null)?.erro;
    return typeof mensagem === 'string' ? mensagem : padrao;
  }
}
