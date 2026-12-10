import { type FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../api/cliente';
import type { Resposta, Solicitacao } from '../api/tipos';
import { useDados } from '../api/useDados';
import { Conteudo } from '../componentes/Conteudo';
import { LegendaObrigatorios, Rotulo } from '../componentes/Obrigatorio';
import { formatarDataHora } from '../dados/formato';
import { ROTULO_APOIO } from './Pendencias';
import { Selecao } from '../componentes/Selecao';

// Precisa ser igual a MOTIVOS_APOIO em services/analitico/app/models/apoio.py: o backend recusa
// qualquer outro texto. O teste test_motivos_do_front_sao_os_do_backend (analítico) confere.
const MOTIVOS = [
  'Dificuldade com o conteúdo',
  'Notas abaixo do esperado',
  'Muitas faltas ou frequência baixa',
  'Questão pessoal ou de saúde',
  'Outro motivo',
];

/** Pedido de apoio à coordenação e acompanhamento dos pedidos já enviados (RF07). */
export function MeuApoio() {
  const pedidos = useDados(
    () => api<Resposta<Solicitacao[]>>('/analitico/meu/apoio').then((r) => r.dados),
    [],
  );
  // Vindo do cartão de uma disciplina em Meu desempenho: disciplina e motivo já preenchidos.
  const [busca] = useSearchParams();
  const disciplinaId = Number(busca.get('disciplina')) || null;
  const disciplinaNome = busca.get('nome');
  const motivoSugerido = busca.get('motivo');
  const [motivo, setMotivo] = useState(
    motivoSugerido && MOTIVOS.includes(motivoSugerido) ? motivoSugerido : MOTIVOS[0],
  );
  const [texto, setTexto] = useState(disciplinaNome ? `Preciso de ajuda em ${disciplinaNome}. ` : '');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await api('/analitico/meu/apoio', {
        method: 'POST',
        body: JSON.stringify({ disciplina_id: disciplinaId, motivo, texto }),
      });
      setTexto('');
      pedidos.recarregar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="coluna">
      <section className="cartao">
        <div className="cartao-topo">
          <div>
            <h2>Pedir apoio</h2>
            <p className="cartao-sub">
              A coordenação recebe o pedido e acompanha até concluir.
              {disciplinaNome && <> Disciplina: <strong>{disciplinaNome}</strong>.</>}
            </p>
          </div>
        </div>
        <form className="coluna" onSubmit={enviar}>
          <LegendaObrigatorios />
          <label className="campo">
            Motivo
            <Selecao valor={motivo} opcoes={MOTIVOS.map((m) => ({ valor: m, rotulo: m }))} aoMudar={setMotivo} />
          </label>
          <label className="campo">
            <Rotulo texto="Conte o que está acontecendo" obrigatorio />
            <textarea
              value={texto}
              minLength={3}
              maxLength={200}
              rows={3}
              required
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          {erro && (
            <p className="erro-campo" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" className="botao-primario" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar pedido'}
          </button>
        </form>
      </section>

      <section className="cartao">
        <div className="cartao-topo">
          <h2>Meus pedidos</h2>
        </div>
        <Conteudo estado={pedidos}>
          {(lista) =>
            lista.length === 0 ? (
              <p className="vazio">Você ainda não enviou nenhum pedido.</p>
            ) : (
              <ul className="coluna">
                {lista.map((p) => (
                  <li key={p.id}>
                    <strong>{p.motivo}</strong> · {ROTULO_APOIO[p.estado]}
                    <br />
                    <small className="cartao-sub">
                      {p.texto} · enviado em {formatarDataHora(p.criada_em)}
                    </small>
                  </li>
                ))}
              </ul>
            )
          }
        </Conteudo>
      </section>
    </div>
  );
}
