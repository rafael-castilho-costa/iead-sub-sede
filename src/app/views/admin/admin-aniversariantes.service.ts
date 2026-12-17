import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { AniversarianteImportado } from './aniversariantes-parser';

export interface ResultadoPublicacao {
  ok: boolean;
  total: number;
  alterado: boolean;
  commitUrl: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminAniversariantesService {
  private readonly http = inject(HttpClient);

  sessaoAtiva(): Observable<boolean> {
    return this.http.get<{ autenticado: boolean }>('/api/admin/session').pipe(map((r) => r.autenticado));
  }

  login(senha: string): Observable<unknown> {
    return this.http.post('/api/admin/login', { senha });
  }

  logout(): Observable<unknown> {
    return this.http.post('/api/admin/logout', {});
  }

  /** Lista atualmente publicada no site (mesmo arquivo lido pela home). */
  carregarAtual(): Observable<AniversarianteImportado[]> {
    return this.http.get<AniversarianteImportado[]>('assets/data/aniversariantes.json');
  }

  publicar(itens: AniversarianteImportado[]): Observable<ResultadoPublicacao> {
    return this.http.post<ResultadoPublicacao>('/api/admin/aniversariantes', itens);
  }
}
