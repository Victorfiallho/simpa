import { useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';

/** Tempo para a entrada dos cartões terminar antes de o gráfico (pesado) montar. */
const ESPERA_MS = 380;

/**
 * Monta o gráfico só depois da entrada da tela. Desenhar um gráfico do Recharts com milhares de
 * pontos ocupa o navegador por centenas de milissegundos; feito junto com a entrada dos cartões,
 * a animação engasga. O espaço fica reservado (mesma altura) para nada pular de lugar, e o gráfico
 * chega com um esmaecimento barato (só opacidade).
 */
export function GraficoAdiado({ altura, children }: { altura: number; children: ReactNode }) {
  const reduzido = useReducedMotion();
  const [pronto, setPronto] = useState(Boolean(reduzido));

  useEffect(() => {
    if (pronto) return;
    let quadro = 0;
    const espera = window.setTimeout(() => {
      quadro = requestAnimationFrame(() => setPronto(true));
    }, ESPERA_MS);
    return () => {
      window.clearTimeout(espera);
      cancelAnimationFrame(quadro);
    };
  }, [pronto]);

  return (
    <div className={pronto ? 'grafico-adiado pronto' : 'grafico-adiado'} style={{ height: altura }}>
      {pronto ? children : null}
    </div>
  );
}
