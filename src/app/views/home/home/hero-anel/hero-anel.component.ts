import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal
} from '@angular/core';

/** Duração do ciclo completo em segundos. */
const LOOP = 16;
const PERSP = 1100;
/** Quadro estático usado quando o usuário prefere menos movimento (anel formado). */
const QUADRO_ESTATICO = 8;

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeIn = (x: number): number => x * x;

type Ponto = [number, number, number];

/**
 * Animação em loop: uma foto (semente) se multiplica, forma um anel 3D que gira e,
 * por fim, todas deslizam juntas para fora da tela.
 */
@Component({
  selector: 'app-hero-anel',
  standalone: true,
  templateUrl: './hero-anel.component.html',
  styleUrl: './hero-anel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroAnelComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly platformId = inject(PLATFORM_ID);

  readonly fotos = Array.from({ length: 20 }, (_, i) => `assets/hero/hero-${String(i + 1).padStart(2, '0')}.webp`);

  readonly pausado = signal(false);
  readonly reduzido = signal(false);

  private cards: HTMLElement[] = [];
  private ativos = 0;
  private t = 0;
  private anterior = 0;
  private rafId = 0;
  private visivel = true;
  private observer?: IntersectionObserver;
  private mediaReduzido?: MediaQueryList;
  private pontos: Ponto[] = [];
  private geo = { R: 300, cardW: 120, rowW: 200, gap: 218, W: 1000, tilt: 0.22, offY: 0, offRow: 0 };

  private readonly aoRedimensionar = (): void => this.montar();
  private readonly aoMudarVisibilidadeAba = (): void => this.sincronizar();
  private readonly aoMudarPreferencia = (): void => {
    this.reduzido.set(!!this.mediaReduzido?.matches);
    this.sincronizar();
  };

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const palco = this.palco();
    this.cards = Array.from(palco.querySelectorAll<HTMLElement>('.card'));

    this.mediaReduzido = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduzido.set(this.mediaReduzido.matches);
    this.mediaReduzido.addEventListener('change', this.aoMudarPreferencia);

    this.montar();

    this.zone.runOutsideAngular(() => {
      window.addEventListener('resize', this.aoRedimensionar, { passive: true });
      document.addEventListener('visibilitychange', this.aoMudarVisibilidadeAba);

      // Só anima enquanto o anel está na tela (economiza bateria e CPU).
      this.observer = new IntersectionObserver((entradas) => {
        this.visivel = entradas.some((e) => e.isIntersecting);
        this.sincronizar();
      });
      this.observer.observe(palco);
    });

    this.sincronizar();
  }

  ngOnDestroy(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    cancelAnimationFrame(this.rafId);
    this.observer?.disconnect();
    this.mediaReduzido?.removeEventListener('change', this.aoMudarPreferencia);
    window.removeEventListener('resize', this.aoRedimensionar);
    document.removeEventListener('visibilitychange', this.aoMudarVisibilidadeAba);
  }

  alternarPausa(): void {
    this.pausado.update((v) => !v);
    this.sincronizar();
  }

  private palco(): HTMLElement {
    return this.host.nativeElement.querySelector('.palco') as HTMLElement;
  }

  /** Recalcula tamanhos e posições do anel (no carregamento e ao redimensionar). */
  private montar(): void {
    const W = this.palco().clientWidth || window.innerWidth;
    const mobile = W < 640;
    const N = mobile ? 12 : this.cards.length;
    const R = Math.min(W * 0.36, 460);
    const cardW = clamp(((2 * Math.PI * R) / N) * 0.9, 70, 190);
    const rowW = Math.min(220, Math.max(130, W * 0.2));

    // Extensão vertical do anel inclinado: fotos da frente sobem e crescem; as de trás descem e encolhem.
    const tilt = 0.22;
    const zFrente = R * Math.cos(tilt);
    const pf = PERSP / (PERSP - zFrente);
    const pb = PERSP / (PERSP + zFrente);
    const acima = R * Math.sin(tilt) * pf + (cardW * 0.75 * pf) / 2;
    const abaixo = R * Math.sin(tilt) * pb + (cardW * 0.75 * pb) / 2;
    const alturaRow = rowW * 0.75;
    const alturaSemente = cardW * 0.75 * 1.7;
    const altura = Math.max(acima + abaixo, alturaRow, alturaSemente) + 12;
    this.palco().style.height = `${Math.ceil(altura)}px`;

    this.geo = { R, cardW, rowW, gap: rowW + 18, W, tilt, offY: (acima - abaixo) / 2, offRow: -altura / 2 + alturaRow / 2 + 4 };
    this.ativos = N;
    this.pontos = Array.from({ length: N }, (_, i) => {
      const a = (i / N) * 2 * Math.PI;
      return [R * Math.sin(a), 0, R * Math.cos(a)] as Ponto;
    });

    this.cards.forEach((el, i) => {
      el.style.display = i < N ? '' : 'none';
      el.style.width = `${cardW}px`;
      el.style.height = `${cardW * 0.75}px`;
    });

    this.desenhar(this.reduzido() ? QUADRO_ESTATICO : this.t);
  }

  /** Liga ou desliga o loop conforme visibilidade, pausa e preferência de movimento. */
  private sincronizar(): void {
    cancelAnimationFrame(this.rafId);

    if (this.reduzido()) {
      this.desenhar(QUADRO_ESTATICO);
      return;
    }

    if (this.pausado() || !this.visivel || document.hidden) {
      return;
    }

    this.anterior = performance.now();
    this.zone.runOutsideAngular(() => {
      this.rafId = requestAnimationFrame((agora) => this.passo(agora));
    });
  }

  private passo(agora: number): void {
    const dt = Math.min((agora - this.anterior) / 1000, 0.1);
    this.anterior = agora;
    this.t = (this.t + dt) % LOOP;
    this.desenhar(this.t);
    this.rafId = requestAnimationFrame((a) => this.passo(a));
  }

  private girar([x, y, z]: Ponto, yaw: number, tilt: number): Ponto {
    const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
    const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
    return [x1, y * Math.cos(tilt) - z1 * Math.sin(tilt), y * Math.sin(tilt) + z1 * Math.cos(tilt)];
  }

  private desenhar(t: number): void {
    const { R, cardW, rowW, gap, W, tilt, offY, offRow } = this.geo;
    const N = this.ativos;

    const seedU = clamp(t / 2);
    const spreadU = clamp((t - 2) / 3);
    const formU = clamp((t - 11) / 1.8);
    const slideU = clamp((t - 12.6) / 2.6);
    const yaw = t < 2 ? 0 : 0.55 * (t - 2);
    const distancia = (N * gap) / 2 + W / 2 + rowW;
    const slideX = -easeIn(slideU) * distancia;

    for (let i = 0; i < N; i++) {
      const si = i / N;
      const spreadE = ease(clamp(spreadU * 1.5 - si * 0.5));
      const rowE = ease(clamp(formU * 1.5 - si * 0.5));
      const aparece = i === 0 ? ease(seedU) : 1;

      const g = this.girar(this.pontos[i], yaw, tilt);
      const linhaX = (i - (N - 1) / 2) * gap + slideX;
      const px = lerp(g[0] * spreadE, linhaX, rowE);
      const py = lerp(g[1] * spreadE, 0, rowE);
      const pz = lerp(g[2] * spreadE, 0, rowE);

      const sombra = lerp(1, 0.35 + 0.65 * ((g[2] + R) / (2 * R)), spreadE);
      const persp = PERSP / (PERSP - pz);
      const tamanho = lerp(lerp(1.7, 1, spreadE), rowW / cardW, rowE);
      const escala = persp * tamanho * aparece;
      const opac = (i === 0 ? aparece : clamp(spreadE * 3)) * lerp(sombra, 1, rowE);

      const el = this.cards[i];
      el.style.transform = `translate3d(${px * persp}px, ${py * persp + lerp(offY, offRow, rowE)}px, 0) translate(-50%, -50%) scale(${escala})`;
      el.style.opacity = String(opac);
      el.style.setProperty('--b', `${(1.5 / Math.max(escala, 0.2)).toFixed(2)}px`);
      el.style.zIndex = String(Math.round(10 + pz / 10));
    }
  }
}
