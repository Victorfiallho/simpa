import {
  BellRing,
  Bot,
  ChartColumn,
  ClipboardList,
  FileText,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  NotebookPen,
  ScrollText,
  SlidersHorizontal,
  UserCog,
  UserRound,
  Users,
} from 'lucide-react';
import { m } from 'motion/react';
import { NavLink } from 'react-router-dom';

import { iniciais } from '../dados/formato';
import { MOLA } from '../movimento';
import { useSessao } from '../sessao';

const ITENS = [
  { para: '/', rotulo: 'Visão geral', Icone: LayoutDashboard },
  { para: '/alunos', rotulo: 'Alunos', Icone: Users },
  { para: '/analises', rotulo: 'Análises', Icone: ChartColumn },
  { para: '/relatorios', rotulo: 'Relatórios', Icone: FileText },
];

// Só para admin e coordenador (D03): alertas, simulações, copiloto e trilha de auditoria.
const ITENS_DA_GESTAO = [
  { para: '/alertas', rotulo: 'Alertas', Icone: BellRing },
  { para: '/cenarios', rotulo: 'Cenários', Icone: SlidersHorizontal },
  { para: '/copiloto', rotulo: 'Copiloto', Icone: Bot },
  { para: '/pendencias', rotulo: 'Pendências', Icone: Inbox },
  { para: '/auditoria', rotulo: 'Auditoria', Icone: ScrollText },
];

// Cadastros: admin e coordenação. Lançamentos: admin e professor (D03).
const ITEM_CADASTROS = { para: '/cadastros', rotulo: 'Cadastros', Icone: ClipboardList };
const ITEM_LANCAMENTOS = { para: '/lancamentos', rotulo: 'Lançamentos', Icone: NotebookPen };

// Gestão de usuários: só admin (D03).
const ITEM_USUARIOS = { para: '/usuarios', rotulo: 'Usuários', Icone: UserCog };

const ITEM_PERFIL = { para: '/perfil', rotulo: 'Meu perfil', Icone: UserRound };

// O aluno só tem as telas dele.
const ITENS_DO_ALUNO = [
  { para: '/', rotulo: 'Meu desempenho', Icone: LayoutDashboard },
  { para: '/apoio', rotulo: 'Pedir apoio', Icone: LifeBuoy },
  ITEM_PERFIL,
];

const PERFIL = {
  admin: 'Administração',
  coordenador: 'Coordenação',
  professor: 'Professor',
  aluno: 'Aluno',
};

/** Símbolo da logo (as três faixas), para fundos escuros e espaços pequenos. */
function Simbolo() {
  return <img src="/simbolo.png" alt="" width={40} height={34} />;
}

export function BarraLateral() {
  const { usuario, sair } = useSessao();
  const gestao = usuario?.role === 'admin' || usuario?.role === 'coordenador';
  const lanca = usuario?.role === 'admin' || usuario?.role === 'professor';
  const itens =
    usuario?.role === 'aluno'
      ? ITENS_DO_ALUNO
      : [
          ...ITENS,
          ...(gestao ? [ITEM_CADASTROS] : []),
          ...(lanca ? [ITEM_LANCAMENTOS] : []),
          ...(gestao ? ITENS_DA_GESTAO : []),
          ...(usuario?.role === 'admin' ? [ITEM_USUARIOS] : []),
          ITEM_PERFIL,
        ];

  return (
    <aside className="barra">
      <NavLink to="/" className="marca" aria-label="SIMPA, ir para a visão geral">
        <Simbolo />
        <span>SIMPA</span>
      </NavLink>

      <nav aria-label="Menu principal">
        {itens.map(({ para, rotulo, Icone }) => (
          <NavLink key={para} to={para} end={para === '/'}>
            {({ isActive }) => (
              <>
                <span className="icone">
                  {isActive && (
                    <m.span layoutId="menu-ativo" className="icone-ativo" transition={MOLA} aria-hidden="true" />
                  )}
                  <Icone size={19} strokeWidth={1.8} />
                </span>
                {rotulo}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {usuario && (
        <div className="perfil">
          <span className="avatar" title={usuario.nome_usuario}>
            {iniciais(usuario.nome_usuario.replace('.', ' '))}
          </span>
          {PERFIL[usuario.role]}
          <button type="button" className="sair" onClick={sair}>
            <LogOut size={14} aria-hidden="true" /> Sair
          </button>
        </div>
      )}
    </aside>
  );
}
