import { ChangeDetectionStrategy, Component } from '@angular/core';

interface Estrela {
  x: number; // % da largura
  y: number; // % da altura
  tam: number; // px
  dur: number; // s (cintilação)
  atraso: number; // s (negativo: cada estrela começa em um ponto diferente)
  brilho: number; // 0..1 (opacidade máxima)
}

/** Gerador pseudoaleatório com semente fixa: mesmas posições no servidor e no navegador (sem divergência na hidratação). */
function mulberry32(semente: number): () => number {
  let a = semente;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(2026);
const arred = (n: number, casas = 2): number => Number(n.toFixed(casas));

const ESTRELAS: Estrela[] = Array.from({ length: 90 }, () => ({
  x: arred(rnd() * 100),
  y: arred(rnd() * 100),
  tam: arred(1 + rnd() * 1.9),
  dur: arred(3 + rnd() * 5),
  atraso: arred(-rnd() * 8),
  brilho: arred(0.45 + rnd() * 0.55)
}));

@Component({
  selector: 'app-hero-ceu',
  standalone: true,
  templateUrl: './hero-ceu.component.html',
  styleUrl: './hero-ceu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroCeuComponent {
  readonly estrelas = ESTRELAS;
}
