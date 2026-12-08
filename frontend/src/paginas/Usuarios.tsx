import { KeyRound, Pencil, Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { type FormEvent, useState } from 'react';

import { api } from '../api/cliente';
import type { Resposta, RespostaPaginada, Role, UsuarioResumo } from '../api/tipos';
import { useDados } from '../api/useDados';
import { Conteudo } from '../componentes/Conteudo';
import { Gaveta } from '../componentes/Gaveta';
import { LegendaObrigatorios, Rotulo } from '../componentes/Obrigatorio';
import { useSessao } from '../sessao';

const LIMITE = 25;
const PERFIS: Record<Role, string> = {
  admin: 'Administração',
  coordenador: 'Coordenação',
  professor: 'Professor',
  aluno: 'Aluno',
};

type Formulario = { tipo: 'novo' } | { tipo: 'editar'; usuario: UsuarioResumo } | { tipo: 'senha'; usuario: UsuarioResumo };

/** Gestão de usuários (só admin, D03): criar, mudar perfil, ativar/desativar e redefinir senha. */
export function Usuarios() {
  const { usuario: eu } = useSessao();
  const [role, setRole] = useState('');
  const [pagina, setPagina] = useState(1);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const consulta = new URLSearchParams({ pagina: String(pagina), limite: String(LIMITE) });
  if (role) consulta.set('role', role);
  const lista = useDados(
    () => api<RespostaPaginada<UsuarioResumo>>(`/auth/usuarios?${consulta}`),
    [consulta.toString()],
  );

  function salvo(mensagem: string) {
    setFormulario(null);
    setAviso(mensagem);
    lista.recarregar();
  }

  return (
    <section className="cartao">
      <div className="cartao-topo">
        <div>
          <h2>Usuários</h2>
          <p className="cartao-sub">
            Quem acessa o SIMPA e com qual perfil. As senhas são gravadas só como hash; ninguém, nem o
            administrador, consegue lê-las.
          </p>
        </div>
      </div>

      <div className="ferramentas">
        <label className="campo campo-linha">
          Perfil
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPagina(1);
            }}
          >
            <option value="">Todos</option>
            {Object.entries(PERFIS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="botao-primario botao-novo" onClick={() => setFormulario({ tipo: 'novo' })}>
          <Plus size={16} aria-hidden="true" /> Novo usuário
        </button>
      </div>
      {aviso && (
        <p className="aviso-sucesso" role="status">
          {aviso}
        </p>
      )}

      <Conteudo estado={lista}>
        {(r) => {
          const paginas = Math.max(1, Math.ceil(r.total_registros / r.limite));
          return (
            <>
              <div className="tabela-rolagem">
                <table className="tabela">
                  <thead>
                    <tr>
                      <th>Usuário</th>
                      <th>Perfil</th>
                      <th>Situação</th>
                      <th className="direita">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.dados.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.nome_usuario}</strong>
                          {u.id === eu?.id && <span className="cartao-sub"> (você)</span>}
                        </td>
                        <td>{PERFIS[u.role]}</td>
                        <td>
                          <span className={`selo ${u.ativo ? 'sem_risco' : 'indeterminado'}`}>
                            <span className="ponto" aria-hidden="true" />
                            {u.ativo ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        <td className="direita">
                          <button
                            type="button"
                            className="botao-icone"
                            aria-label={`Editar ${u.nome_usuario}`}
                            title="Editar"
                            onClick={() => setFormulario({ tipo: 'editar', usuario: u })}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="botao-icone"
                            aria-label={`Redefinir a senha de ${u.nome_usuario}`}
                            title="Redefinir senha"
                            onClick={() => setFormulario({ tipo: 'senha', usuario: u })}
                          >
                            <KeyRound size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="ferramentas" style={{ marginTop: 16, marginBottom: 0 }}>
                <p className="cartao-sub num">
                  {r.total_registros} usuário(s) · página {r.pagina} de {paginas}
                </p>
                <div className="segmentos">
                  <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
                    Anterior
                  </button>
                  <button type="button" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>
                    Próxima
                  </button>
                </div>
              </div>
            </>
          );
        }}
      </Conteudo>

      <AnimatePresence>
        {formulario?.tipo === 'novo' && (
          <FormularioNovo key="novo" aoFechar={() => setFormulario(null)} aoSalvar={salvo} />
        )}
        {formulario?.tipo === 'editar' && (
          <FormularioEdicao
            key={`editar-${formulario.usuario.id}`}
            usuario={formulario.usuario}
            aoFechar={() => setFormulario(null)}
            aoSalvar={salvo}
          />
        )}
        {formulario?.tipo === 'senha' && (
          <FormularioSenha
            key={`senha-${formulario.usuario.id}`}
            usuario={formulario.usuario}
            aoFechar={() => setFormulario(null)}
            aoSalvar={salvo}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

interface PropsFormulario {
  aoFechar: () => void;
  aoSalvar: (mensagem: string) => void;
}

/** Envia e trata o erro do mesmo jeito nos três formulários. */
function useEnvio(aoSalvar: (mensagem: string) => void) {
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(evento: FormEvent, acao: () => Promise<unknown>, mensagem: string) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await acao();
      aoSalvar(mensagem);
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  }
  return { erro, enviando, enviar };
}

function Erro({ erro }: { erro: string | null }) {
  return erro ? (
    <p className="erro-campo" role="alert">
      {erro}
    </p>
  ) : null;
}

function FormularioNovo({ aoFechar, aoSalvar }: PropsFormulario) {
  const [valores, setValores] = useState({ nome_usuario: '', email: '', senha: '', role: 'professor', aluno_id: '' });
  const { erro, enviando, enviar } = useEnvio(aoSalvar);
  const mudar = (chave: keyof typeof valores) => (e: { target: { value: string } }) =>
    setValores({ ...valores, [chave]: e.target.value });

  function criar(evento: FormEvent) {
    const corpo = {
      nome_usuario: valores.nome_usuario.trim().toLowerCase(),
      email: valores.email.trim(),
      senha: valores.senha,
      role: valores.role,
      ...(valores.role === 'aluno' ? { aluno_id: Number(valores.aluno_id) } : {}),
    };
    return enviar(
      evento,
      () => api<Resposta<UsuarioResumo>>('/auth/usuarios', { method: 'POST', body: JSON.stringify(corpo) }),
      `Usuário ${corpo.nome_usuario} criado.`,
    );
  }

  return (
    <Gaveta titulo="Novo usuário" aoFechar={aoFechar}>
      <form className="coluna" onSubmit={criar}>
        <LegendaObrigatorios />
        <label className="campo">
          <Rotulo texto="Nome de usuário" obrigatorio />
          <input value={valores.nome_usuario} required minLength={3} maxLength={60} pattern="[a-z0-9][a-z0-9._\-]*" onChange={mudar('nome_usuario')} />
          <small className="cartao-sub">Letras minúsculas, números, ponto, hífen ou sublinhado. Ex.: prof.daniel</small>
        </label>
        <label className="campo">
          <Rotulo texto="E-mail" obrigatorio />
          <input type="email" value={valores.email} required maxLength={254} onChange={mudar('email')} />
        </label>
        <label className="campo">
          <Rotulo texto="Senha inicial" obrigatorio />
          <input type="password" value={valores.senha} required minLength={8} maxLength={72} autoComplete="new-password" onChange={mudar('senha')} />
          <small className="cartao-sub">De 8 a 72 caracteres. Passe para a pessoa por um canal seguro.</small>
        </label>
        <label className="campo">
          <Rotulo texto="Perfil" obrigatorio />
          <select value={valores.role} required onChange={mudar('role')}>
            {Object.entries(PERFIS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
        {valores.role === 'aluno' && (
          <label className="campo">
            <Rotulo texto="Id do aluno no cadastro acadêmico" obrigatorio />
            <input type="number" min={1} value={valores.aluno_id} required onChange={mudar('aluno_id')} />
            <small className="cartao-sub">Liga o login ao cadastro do aluno, para ele ver só os próprios dados.</small>
          </label>
        )}
        <Erro erro={erro} />
        <button type="submit" className="botao-primario" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Criar usuário'}
        </button>
      </form>
    </Gaveta>
  );
}

function FormularioEdicao({ usuario, aoFechar, aoSalvar }: PropsFormulario & { usuario: UsuarioResumo }) {
  const [nome, setNome] = useState(usuario.nome_usuario);
  const [role, setRole] = useState<Role>(usuario.role);
  const [ativo, setAtivo] = useState(usuario.ativo);
  const { erro, enviando, enviar } = useEnvio(aoSalvar);

  function salvar(evento: FormEvent) {
    const corpo: Record<string, unknown> = {};
    if (nome.trim() !== usuario.nome_usuario) corpo.nome_usuario = nome.trim().toLowerCase();
    if (role !== usuario.role) corpo.role = role;
    if (ativo !== usuario.ativo) corpo.ativo = ativo;
    return enviar(
      evento,
      () => api(`/auth/usuarios/${usuario.id}`, { method: 'PATCH', body: JSON.stringify(corpo) }),
      'Alterações salvas.',
    );
  }

  return (
    <Gaveta titulo="Editar usuário" subtitulo={usuario.nome_usuario} aoFechar={aoFechar}>
      <form className="coluna" onSubmit={salvar}>
        <label className="campo">
          Nome de usuário
          <input value={nome} required minLength={3} maxLength={60} pattern="[a-z0-9][a-z0-9._\-]*" onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="campo">
          Perfil
          <select value={role} disabled={usuario.role === 'aluno'} onChange={(e) => setRole(e.target.value as Role)}>
            {(usuario.role === 'aluno' ? (['aluno'] as Role[]) : (['admin', 'coordenador', 'professor'] as Role[])).map((r) => (
              <option key={r} value={r}>
                {PERFIS[r]}
              </option>
            ))}
          </select>
          {usuario.role === 'aluno' && <small className="cartao-sub">O perfil de aluno não muda: ele depende do cadastro acadêmico.</small>}
        </label>
        <label className="campo">
          Situação
          <select value={ativo ? 'ativo' : 'inativo'} onChange={(e) => setAtivo(e.target.value === 'ativo')}>
            <option value="ativo">Ativo</option>
            <option value="inativo">Inativo (não consegue entrar)</option>
          </select>
        </label>
        <Erro erro={erro} />
        <button type="submit" className="botao-primario" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </form>
    </Gaveta>
  );
}

function FormularioSenha({ usuario, aoFechar, aoSalvar }: PropsFormulario & { usuario: UsuarioResumo }) {
  const [senha, setSenha] = useState('');
  const { erro, enviando, enviar } = useEnvio(aoSalvar);
  return (
    <Gaveta titulo="Redefinir senha" subtitulo={usuario.nome_usuario} aoFechar={aoFechar}>
      <form
        className="coluna"
        onSubmit={(e) =>
          enviar(
            e,
            () => api(`/auth/usuarios/${usuario.id}/senha`, { method: 'PUT', body: JSON.stringify({ senha }) }),
            `Senha de ${usuario.nome_usuario} redefinida.`,
          )
        }
      >
        <label className="campo">
          <Rotulo texto="Nova senha" obrigatorio />
          <input type="password" value={senha} required minLength={8} maxLength={72} autoComplete="new-password" onChange={(e) => setSenha(e.target.value)} />
          <small className="cartao-sub">A senha antiga deixa de valer na hora, e um login bloqueado por erros é liberado.</small>
        </label>
        <Erro erro={erro} />
        <button type="submit" className="botao-primario" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Redefinir senha'}
        </button>
      </form>
    </Gaveta>
  );
}
