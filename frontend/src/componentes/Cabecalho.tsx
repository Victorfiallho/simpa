import { CalendarDays, UsersRound } from 'lucide-react';

import type { Turma } from '../api/tipos';
import { Selecao } from './Selecao';

export interface Filtros {
  periodo: string | null;
  turmaId: number | null;
}

interface Props {
  titulo: string;
  turmas: Turma[];
  /** Turmas que não couberam na lista (acima do limite de páginas). Zero na prática. */
  turmasOmitidas?: number;
  filtros: Filtros;
  aoMudar: (filtros: Filtros) => void;
}

export function Cabecalho({ titulo, turmas, turmasOmitidas = 0, filtros, aoMudar }: Props) {
  const periodos = [...new Set(turmas.map((t) => t.periodo_letivo))].sort().reverse();
  const turmasDoPeriodo = turmas.filter((t) => !filtros.periodo || t.periodo_letivo === filtros.periodo);

  return (
    <header className="cabecalho">
      <h1>{titulo}</h1>
      <div className="filtros">
        <Selecao
          estilo="filtro"
          rotuloAcessivel="Período letivo"
          icone={<CalendarDays size={15} aria-hidden="true" />}
          valor={filtros.periodo ?? ''}
          vazio="Todos os períodos"
          opcoes={periodos.map((p) => ({ valor: p, rotulo: p }))}
          aoMudar={(v) => aoMudar({ periodo: v || null, turmaId: null })}
        />
        <Selecao
          estilo="filtro"
          rotuloAcessivel="Turma"
          icone={<UsersRound size={15} aria-hidden="true" />}
          valor={filtros.turmaId ? String(filtros.turmaId) : ''}
          vazio="Todas as turmas"
          opcoes={turmasDoPeriodo.map((t) => ({ valor: String(t.id), rotulo: t.nome }))}
          aoMudar={(v) => aoMudar({ ...filtros, turmaId: v ? Number(v) : null })}
        />
      </div>
      {turmasOmitidas > 0 && (
        <p role="status" className="aviso-filtro">
          A lista mostra {turmas.length} turmas; outras {turmasOmitidas} não aparecem. Filtre pelo
          período ou use a tela de Cadastros.
        </p>
      )}
    </header>
  );
}
