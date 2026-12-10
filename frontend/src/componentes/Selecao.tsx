import { Check, ChevronDown } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { CURVA_SAIDA, DURACAO } from '../movimento';

export interface OpcaoSelecao {
  valor: string;
  rotulo: string;
}

interface Props {
  valor: string;
  opcoes: OpcaoSelecao[];
  aoMudar: (valor: string) => void;
  /** Texto quando nada está escolhido (valor ''). */
  vazio?: string;
  /** Nome para leitores de tela quando não há <label> visível. */
  rotuloAcessivel?: string;
  /** Ícone à esquerda (filtros do cabeçalho). */
  icone?: ReactNode;
  /** `filtro`: pílula escura do cabeçalho. `campo`: campo claro dos formulários. */
  estilo?: 'filtro' | 'campo';
  obrigatorio?: boolean;
  desabilitado?: boolean;
  id?: string;
}

interface Posicao {
  top: number;
  left: number;
  minWidth: number;
  maxHeight: number;
  paraCima: boolean;
}

/**
 * Seleção do SIMPA no lugar do <select> nativo, cuja lista o sistema operacional desenha com cantos
 * retos e fonte própria. Mesmo comportamento de teclado de uma lista de opções (ARIA listbox):
 * setas, Home/End, Enter, Esc e digitar a primeira letra.
 */
export function Selecao({
  valor,
  opcoes,
  aoMudar,
  vazio,
  rotuloAcessivel,
  icone,
  estilo = 'campo',
  obrigatorio,
  desabilitado,
  id,
}: Props) {
  const reduzido = useReducedMotion();
  const idLista = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const [aberta, setAberta] = useState(false);
  const [ativa, setAtiva] = useState(0);
  const [posicao, setPosicao] = useState<Posicao | null>(null);
  // Nome acessível vindo do <label> em volta, sem o texto do próprio botão (que mudaria a cada
  // escolha), sem dicas (.cartao-sub) e sem o asterisco decorativo.
  const [nomeDoRotulo, setNomeDoRotulo] = useState<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (rotuloAcessivel || !botao.current) return;
    const rotulo = botao.current.closest('label');
    if (!rotulo) return;
    const copia = rotulo.cloneNode(true) as HTMLElement;
    copia.querySelectorAll('button, input, small, [aria-hidden="true"]').forEach((n) => n.remove());
    const texto = copia.textContent?.replace(/\s+/g, ' ').trim();
    if (texto) setNomeDoRotulo(texto);
  }, [rotuloAcessivel]);

  const todas: OpcaoSelecao[] = vazio !== undefined ? [{ valor: '', rotulo: vazio }, ...opcoes] : opcoes;
  const escolhida = todas.find((o) => o.valor === valor);
  const texto = escolhida?.rotulo ?? vazio ?? 'Selecione…';

  function abrir() {
    if (desabilitado) return;
    setAtiva(Math.max(0, todas.findIndex((o) => o.valor === valor)));
    setAberta(true);
  }

  function fechar(devolverFoco = true) {
    setAberta(false);
    if (devolverFoco) botao.current?.focus();
  }

  function escolher(indice: number) {
    const opcao = todas.at(indice);
    if (opcao && opcao.valor !== valor) aoMudar(opcao.valor);
    fechar();
  }

  // Posiciona a lista junto do botão; abre para cima se não couber embaixo.
  useLayoutEffect(() => {
    if (!aberta || !botao.current) return;
    const medir = () => {
      const r = botao.current!.getBoundingClientRect();
      const abaixo = window.innerHeight - r.bottom - 12;
      const acima = r.top - 12;
      const paraCima = abaixo < 220 && acima > abaixo;
      setPosicao({
        top: paraCima ? r.top - 6 : r.bottom + 6,
        left: r.left,
        minWidth: r.width,
        maxHeight: Math.min(320, paraCima ? acima : abaixo),
        paraCima,
      });
    };
    medir();
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [aberta]);

  // Clique fora fecha.
  useEffect(() => {
    if (!aberta) return;
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!botao.current?.contains(alvo) && !lista.current?.contains(alvo)) fechar(false);
    };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberta]);

  // A opção ativa fica sempre visível na lista.
  useEffect(() => {
    if (aberta) lista.current?.querySelector(`[data-indice="${ativa}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [aberta, ativa]);

  function teclado(e: KeyboardEvent) {
    if (!aberta) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        abrir();
      }
      return;
    }
    const ultimo = todas.length - 1;
    const acoes: Record<string, () => void> = {
      ArrowDown: () => setAtiva((i) => Math.min(ultimo, i + 1)),
      ArrowUp: () => setAtiva((i) => Math.max(0, i - 1)),
      Home: () => setAtiva(0),
      End: () => setAtiva(ultimo),
      Enter: () => escolher(ativa),
      ' ': () => escolher(ativa),
      Escape: () => fechar(),
      Tab: () => fechar(false),
    };
    const acao = acoes[e.key];
    if (acao) {
      if (e.key !== 'Tab') e.preventDefault();
      acao();
      return;
    }
    if (e.key.length === 1) {
      const letra = e.key.toLowerCase();
      const proxima = todas.findIndex((o, i) => i > ativa && o.rotulo.toLowerCase().startsWith(letra));
      const primeira = todas.findIndex((o) => o.rotulo.toLowerCase().startsWith(letra));
      const alvo = proxima >= 0 ? proxima : primeira;
      if (alvo >= 0) setAtiva(alvo);
    }
  }

  const movimento = reduzido
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0 } }
    : {
        initial: { opacity: 0, scale: 0.96, y: posicao?.paraCima ? 6 : -6 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.98, y: posicao?.paraCima ? 4 : -4 },
        transition: { duration: DURACAO.media, ease: CURVA_SAIDA },
      };

  return (
    <>
      <button
        ref={botao}
        id={id}
        type="button"
        className={`selecao selecao-${estilo}${aberta ? ' aberta' : ''}${valor === '' ? ' vazia' : ''}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={aberta}
        aria-controls={aberta ? idLista : undefined}
        aria-activedescendant={aberta ? `${idLista}-${ativa}` : undefined}
        aria-label={rotuloAcessivel ?? nomeDoRotulo}
        aria-required={obrigatorio || undefined}
        disabled={desabilitado}
        onClick={() => (aberta ? fechar() : abrir())}
        onKeyDown={teclado}
      >
        {icone}
        <span className="selecao-texto">{texto}</span>
        <ChevronDown size={14} className="selecao-seta" aria-hidden="true" />
      </button>
      {/* Campo invisível só para a validação nativa do formulário (obrigatório). */}
      {obrigatorio && (
        <input
          className="selecao-validacao"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={valor}
          onChange={() => undefined}
          onFocus={() => botao.current?.focus()}
        />
      )}
      {createPortal(
        <AnimatePresence>
          {aberta && posicao && (
            <m.ul
              ref={lista}
              id={idLista}
              role="listbox"
              aria-label={rotuloAcessivel ?? nomeDoRotulo}
              className={`selecao-lista selecao-lista-${estilo}`}
              style={{
                top: posicao.top,
                left: posicao.left,
                minWidth: posicao.minWidth,
                maxHeight: posicao.maxHeight,
                transformOrigin: posicao.paraCima ? 'bottom left' : 'top left',
                translate: posicao.paraCima ? '0 -100%' : undefined,
              }}
              {...movimento}
            >
              {todas.map((opcao, i) => {
                const marcada = opcao.valor === valor;
                return (
                  <li
                    key={opcao.valor || '__vazio'}
                    id={`${idLista}-${i}`}
                    data-indice={i}
                    role="option"
                    aria-selected={marcada}
                    className={`selecao-opcao${i === ativa ? ' ativa' : ''}${marcada ? ' marcada' : ''}`}
                    onPointerEnter={() => setAtiva(i)}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => escolher(i)}
                  >
                    {i === ativa && !reduzido && (
                      <m.span
                        layoutId={`${idLista}-destaque`}
                        className="selecao-destaque"
                        transition={{ type: 'spring', stiffness: 520, damping: 42 }}
                      />
                    )}
                    <span className="selecao-rotulo">{opcao.rotulo}</span>
                    {marcada && <Check size={14} className="selecao-check" aria-hidden="true" />}
                  </li>
                );
              })}
            </m.ul>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
