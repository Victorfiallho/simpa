import { CalendarCheck, LifeBuoy, Target } from 'lucide-react';
import { Link } from 'react-router-dom';

import { api } from '../api/cliente';
import type { InscricaoPainel, Painel, Recomendacao, Resposta, Situacao } from '../api/tipos';
import { useDados } from '../api/useDados';
import { Conteudo } from '../componentes/Conteudo';
import { Selo } from '../componentes/Selo';
import { formatarNota, formatarPercentual, numero } from '../dados/formato';

// Mesmas regras do servidor (D05, RF07): N1 vale 4, N2 vale 6; risco abaixo de 6,00 ou de 75%.
const PESO_N1 = 4;
const PESO_N2 = 6;
const MEDIA_MINIMA = 6;
const LIMITE_FALTAS = 0.25;

const ORDEM: Situacao[] = ['em_risco', 'atencao', 'indeterminado', 'sem_risco'];

/** Nota mínima na N2 para fechar com 6,00, a partir da N1. */
export function notaNecessariaNaN2(n1: number): number {
  return (MEDIA_MINIMA * (PESO_N1 + PESO_N2) - PESO_N1 * n1) / PESO_N2;
}

// As recomendações são escritas para a coordenação ("Lembrar o aluno…"). Aqui falam com o aluno.
const PARA_O_ALUNO: [RegExp, string][] = [
  [/^Encaminhar para monitoria ou aulas de reforço em (.+)$/, 'Procure a monitoria ou aulas de reforço de $1'],
  [/^Sugerir monitoria preventiva em (.+)$/, 'Vale fazer monitoria preventiva em $1'],
  [/^Contato da coordenação sobre as faltas em (.+), para entender o motivo$/, 'A coordenação pode procurar você sobre as faltas em $1'],
  [/^Lembrar o aluno do limite de 75% de presença em (.+)$/, 'Fique atento ao limite de 75% de presença em $1'],
  [/^Reunião com o aluno e plano de recuperação em (.+)$/, 'Combine com a coordenação um plano de recuperação em $1'],
  [/^Acompanhar de perto a próxima avaliação de (.+)$/, 'Prepare-se com atenção para a próxima avaliação de $1'],
  [/^Pedir ao professor o lançamento das notas e da frequência de (.+)$/, 'Suas notas ou faltas de $1 ainda não foram lançadas'],
  [/^Conversa com a coordenação sobre a carga do semestre$/, 'Converse com a coordenação sobre a carga deste semestre'],
];

function paraOAluno(acao: string): string {
  for (const [padrao, texto] of PARA_O_ALUNO) if (padrao.test(acao)) return acao.replace(padrao, texto);
  return acao;
}

/** Explica a situação em linguagem de aluno (a justificativa do servidor usa códigos). */
function explicacao(i: InscricaoPainel): string {
  const media = numero(i.media);
  const freq = numero(i.frequencia);
  if (i.situacao === 'indeterminado') return 'Ainda não há notas lançadas nesta disciplina.';
  const partes: string[] = [];
  if (media !== null && media < MEDIA_MINIMA) partes.push(`sua média está em ${formatarNota(media)}; o mínimo é 6,00`);
  if (freq !== null && freq < 75) partes.push(`sua frequência está em ${formatarPercentual(freq)}; o mínimo é 75%`);
  if (partes.length) return `Atenção: ${partes.join(' e ')}.`;
  if (i.situacao === 'atencao') return 'Você está acima do mínimo, mas perto do limite.';
  return 'Você está acima do mínimo em nota e frequência.';
}

function Notas({ i }: { i: InscricaoPainel }) {
  const n1 = numero(i.nota_n1);
  const n2 = numero(i.nota_n2);
  return (
    <div className="notas-aluno">
      <div>
        <span className="kpi-rotulo">N1 · peso 4</span>
        <strong className="num">{n1 === null ? '—' : formatarNota(n1)}</strong>
      </div>
      <div>
        <span className="kpi-rotulo">N2 · peso 6</span>
        <strong className="num">{n2 === null ? <span className="aguardando">aguardando</span> : formatarNota(n2)}</strong>
      </div>
      <div>
        <span className="kpi-rotulo">Média</span>
        <strong className="num">{formatarNota(i.media)}</strong>
      </div>
    </div>
  );
}

function Faltas({ i }: { i: InscricaoPainel }) {
  if (!i.aulas) return <p className="cartao-sub">Frequência ainda não lançada.</p>;
  const limite = Math.floor(i.aulas * LIMITE_FALTAS);
  const sobra = limite - i.faltas;
  const uso = Math.min(1, i.faltas / Math.max(1, limite));
  const nivel = sobra < 0 ? 'em_risco' : uso >= 0.8 ? 'atencao' : 'sem_risco';
  return (
    <div className="faltas-aluno">
      <div className="faltas-topo">
        <span>
          <strong className="num">{i.faltas}</strong> faltas em {i.aulas} aulas · {formatarPercentual(i.frequencia)}
        </span>
        <span className={`faltas-resta ${nivel}`}>
          {sobra < 0
            ? `${-sobra} acima do limite de ${limite}`
            : sobra === 0
              ? 'no limite de faltas'
              : `pode faltar mais ${sobra} de ${limite}`}
        </span>
      </div>
      <div
        className={`faltas-trilho ${nivel}`}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={limite}
        aria-valuenow={Math.min(i.faltas, limite)}
        aria-label={`Faltas usadas: ${i.faltas} de ${limite} permitidas`}
      >
        <div style={{ transform: `scaleX(${uso})` }} />
      </div>
    </div>
  );
}

function QuantoPreciso({ i }: { i: InscricaoPainel }) {
  const n1 = numero(i.nota_n1);
  if (n1 === null || numero(i.nota_n2) !== null) return null;
  const precisa = Math.max(0, notaNecessariaNaN2(n1));
  const texto =
    precisa > 10
      ? 'Mesmo com 10 na N2 a média não chega a 6,00. Procure a coordenação para ver a recuperação.'
      : precisa <= 0
        ? 'Com a N1 que você tirou, qualquer nota na N2 já fecha a média em 6,00.'
        : `Para fechar com 6,00, você precisa de pelo menos ${formatarNota(Math.ceil(precisa * 100) / 100)} na N2.`;
  return (
    <p className={`quanto-preciso${precisa > 10 ? ' impossivel' : ''}`}>
      <Target size={15} aria-hidden="true" /> {texto}
    </p>
  );
}

function CartaoDisciplina({ i, recomendacoes }: { i: InscricaoPainel; recomendacoes: Recomendacao[] }) {
  const daqui = recomendacoes.filter((r) => r.disciplina === i.disciplina_nome);
  const motivo = i.criterios.includes('frequencia_baixa')
    ? 'Muitas faltas ou frequência baixa'
    : i.criterios.includes('media_baixa')
      ? 'Notas abaixo do esperado'
      : 'Dificuldade com o conteúdo';
  return (
    <article className={`cartao disciplina-aluno ${i.situacao}`}>
      <header>
        <h3>{i.disciplina_nome}</h3>
        <Selo situacao={i.situacao} />
      </header>
      <p className="explicacao">{explicacao(i)}</p>
      <Notas i={i} />
      <Faltas i={i} />
      <QuantoPreciso i={i} />
      {daqui.length > 0 && (
        <ul className="recomendacoes-aluno">
          {daqui.map((r) => (
            <li key={r.acao} className={`prioridade-${r.prioridade}`}>
              <strong>{paraOAluno(r.acao)}</strong>
              <span>{r.motivo}</span>
            </li>
          ))}
        </ul>
      )}
      {(i.situacao === 'em_risco' || i.situacao === 'atencao') && (
        <Link
          className="botao-texto pedir-apoio"
          to={`/apoio?${new URLSearchParams({ disciplina: String(i.disciplina_id), nome: i.disciplina_nome, motivo })}`}
        >
          <LifeBuoy size={14} aria-hidden="true" /> Pedir apoio nesta disciplina
        </Link>
      )}
    </article>
  );
}

/** O aluno vê só as próprias notas e faltas: o servidor filtra pelo token. */
export function MeuDesempenho() {
  const painel = useDados(() => api<Resposta<Painel>>('/analitico/meu/painel').then((r) => r.dados), []);
  return (
    <Conteudo estado={painel}>
      {(p) => {
        const aluno = p.alunos.at(0);
        const inscricoes = aluno?.inscricoes ?? [];
        const atuais = inscricoes
          .filter((i) => i.inscricao_status === 'ativa')
          .sort((a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao));
        const concluidas = inscricoes
          .filter((i) => i.inscricao_status !== 'ativa')
          .sort((a, b) => b.periodo_letivo.localeCompare(a.periodo_letivo) || a.disciplina_nome.localeCompare(b.disciplina_nome));
        const emRisco = atuais.filter((i) => i.situacao === 'em_risco').length;
        const recomendacoesGerais = (aluno?.recomendacoes ?? []).filter((r) => r.disciplina === null);

        return (
          <div className="coluna">
            <section className="cartao resumo-aluno-topo">
              <div>
                <h2>{aluno ? `Olá, ${aluno.nome}` : 'Meu desempenho'}</h2>
                <p className={`resumo-frase ${emRisco ? 'em_risco' : 'sem_risco'}`}>
                  {atuais.length === 0
                    ? 'Você não tem disciplinas em andamento.'
                    : emRisco
                      ? `Você está em risco em ${emRisco} de ${atuais.length} disciplinas deste semestre. Veja abaixo o que fazer em cada uma.`
                      : `Nenhuma disciplina em risco neste semestre (${atuais.length} em andamento).`}
                </p>
              </div>
              <div className="kpis">
                <div className="kpi">
                  <span className="kpi-rotulo">Média no curso</span>
                  <div className="kpi-valor num">{formatarNota(aluno?.media ?? p.media_geral)}</div>
                </div>
                <div className="kpi">
                  <span className="kpi-rotulo">Frequência no curso</span>
                  <div className="kpi-valor num">{formatarPercentual(aluno?.frequencia ?? p.frequencia_geral)}</div>
                </div>
                <div className="kpi">
                  <span className="kpi-rotulo">Em andamento</span>
                  <div className="kpi-valor num">{atuais.length}</div>
                </div>
              </div>
              {recomendacoesGerais.length > 0 && (
                <ul className="recomendacoes-aluno">
                  {recomendacoesGerais.map((r) => (
                    <li key={r.acao} className={`prioridade-${r.prioridade}`}>
                      <strong>{paraOAluno(r.acao)}</strong>
                      <span>{r.motivo}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {atuais.length > 0 && (
              <div className="grade-disciplinas">
                {atuais.map((i) => (
                  <CartaoDisciplina key={i.inscricao_id} i={i} recomendacoes={aluno?.recomendacoes ?? []} />
                ))}
              </div>
            )}

            {concluidas.length > 0 && (
              <details className="cartao concluidas">
                <summary>
                  <CalendarCheck size={16} aria-hidden="true" /> Disciplinas concluídas ({concluidas.length})
                </summary>
                <div className="tabela-rolagem">
                  <table className="tabela">
                    <thead>
                      <tr>
                        <th>Semestre</th>
                        <th>Disciplina</th>
                        <th>N1</th>
                        <th>N2</th>
                        <th>Média</th>
                        <th>Frequência</th>
                        <th>Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {concluidas.map((i) => (
                        <tr key={i.inscricao_id}>
                          <td className="num">{i.periodo_letivo}</td>
                          <td>{i.disciplina_nome}</td>
                          <td className="num">{formatarNota(i.nota_n1)}</td>
                          <td className="num">{formatarNota(i.nota_n2)}</td>
                          <td className="num">{formatarNota(i.media)}</td>
                          <td className="num">{formatarPercentual(i.frequencia)}</td>
                          <td>
                            <Selo situacao={i.situacao} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </div>
        );
      }}
    </Conteudo>
  );
}
