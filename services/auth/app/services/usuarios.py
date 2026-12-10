"""Casos de uso de usuários e login (RF09, D03)."""

import logging

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.excecoes import Conflito, RecursoNaoEncontrado, RegraDeNegocioViolada
from app.core.paginacao import Paginacao
from app.core.seguranca import criar_token, gerar_hash_senha, senha_confere
from app.models import Usuario
from app.schemas import Token, UsuarioAlteracao, UsuarioResumo
from app.services import bloqueio

logger = logging.getLogger("auth.usuarios")

# Hash de uma senha qualquer: comparar contra ele quando o e-mail não existe deixa o tempo
# de resposta igual ao de uma senha errada, sem revelar quais e-mails estão cadastrados.
_HASH_FALSO = gerar_hash_senha("senha-que-nunca-confere")


def autenticar(db: Session, email: str, senha: str) -> Token | None:
    """Devolve o token, ou None sem dizer se o erro foi no e-mail ou na senha (RF09 CA01).

    Levanta MuitasTentativas (429) se o e-mail está bloqueado por erros seguidos.
    """
    bloqueio.garantir_liberado(db, email)
    usuario = db.scalar(select(Usuario).where(func.lower(Usuario.email) == email.lower()))
    if usuario is None:
        senha_confere(senha, _HASH_FALSO)
        valido = False
    else:
        valido = senha_confere(senha, usuario.senha_hash) and usuario.ativo
    if not valido:
        bloqueio.registrar_falha(db, email)
        db.commit()
        return None
    bloqueio.limpar(db, email)
    db.commit()
    return Token(
        access_token=criar_token(usuario.id, usuario.role, usuario.nome_usuario, usuario.aluno_id),
        expira_em_minutos=get_settings().jwt_expira_minutos,
        usuario=UsuarioResumo.model_validate(usuario),
    )


def criar_usuario(
    db: Session,
    nome_usuario: str,
    email: str,
    senha: str,
    role: str,
    aluno_id: int | None = None,
) -> Usuario:
    existe = db.scalar(
        select(Usuario.id).where(
            (Usuario.nome_usuario == nome_usuario) | (func.lower(Usuario.email) == email.lower())
        )
    )
    if existe is not None:
        raise Conflito("Nome de usuário ou e-mail já cadastrado.", codigo="USUARIO_DUPLICADO")
    if aluno_id is not None and db.scalar(select(Usuario.id).where(Usuario.aluno_id == aluno_id)):
        raise Conflito("Esse aluno já tem um login no SIMPA.", codigo="ALUNO_COM_LOGIN")
    usuario = Usuario(
        nome_usuario=nome_usuario,
        email=email.lower(),
        senha_hash=gerar_hash_senha(senha),
        role=role,
        aluno_id=aluno_id,
    )
    db.add(usuario)
    db.commit()
    return usuario


USUARIOS_DEMO = [
    ("admin", "admin@simpa.dev", "admin"),
    ("coordenacao", "coordenacao@simpa.dev", "coordenador"),
    ("prof.ana", "ana.prof@simpa.dev", "professor"),
    ("prof.bruno", "bruno.prof@simpa.dev", "professor"),
    ("prof.carla", "carla.prof@simpa.dev", "professor"),
]


def garantir_usuarios_demo(db: Session, senha: str, aluno_id: int | None = None) -> None:
    """Cria um usuário de cada perfil para a demonstração, se ainda não existirem.

    Com `aluno_id`, cria também o usuário `aluno.demo`, ligado a esse aluno do acadêmico.
    """
    for nome_usuario, email, role in USUARIOS_DEMO:
        if db.scalar(select(Usuario.id).where(Usuario.nome_usuario == nome_usuario)) is None:
            criar_usuario(db, nome_usuario, email, senha, role)
            logger.info(
                "usuario de demonstracao criado", extra={"dados": {"usuario": nome_usuario}}
            )
    if aluno_id is not None and (
        db.scalar(select(Usuario.id).where(Usuario.nome_usuario == "aluno.demo")) is None
    ):
        criar_usuario(db, "aluno.demo", "aluno.demo@simpa.dev", senha, "aluno", aluno_id)
        logger.info("usuario de demonstracao criado", extra={"dados": {"usuario": "aluno.demo"}})


def listar(
    db: Session, pagina: Paginacao, *, role: str | None = None, ativo: bool | None = None
) -> tuple[list[Usuario], int]:
    """Usuários por nome de usuário, com filtro opcional de perfil e de situação."""
    condicoes = []
    if role is not None:
        condicoes.append(Usuario.role == role)
    if ativo is not None:
        condicoes.append(Usuario.ativo == ativo)
    total = db.scalar(select(func.count()).select_from(Usuario).where(*condicoes)) or 0
    itens = db.scalars(
        select(Usuario)
        .where(*condicoes)
        .order_by(Usuario.nome_usuario, Usuario.id)
        .limit(pagina.limite)
        .offset(pagina.deslocamento)
    ).all()
    return list(itens), total


# ---------- Gestão pelo administrador (D03) ----------


def obter(db: Session, usuario_id: int) -> Usuario:
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        raise RecursoNaoEncontrado(f"Usuário {usuario_id} não encontrado.")
    return usuario


def _admins_ativos(db: Session) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(Usuario)
            .where(Usuario.role == "admin", Usuario.ativo.is_(True))
        )
        or 0
    )


def alterar(db: Session, usuario_id: int, dados: UsuarioAlteracao, *, quem_altera: int) -> Usuario:
    """Muda nome de usuário, perfil ou situação. Regras que evitam trancar o sistema:

    * ninguém desativa a si mesmo nem tira o próprio perfil de admin;
    * o último admin ativo não pode ser desativado nem rebaixado;
    * o perfil aluno não muda (ele depende do cadastro no acadêmico).
    """
    usuario = obter(db, usuario_id)
    mudancas = dados.model_dump(exclude_unset=True)
    novo_role = mudancas.get("role")
    desativar = mudancas.get("ativo") is False

    if novo_role is not None and novo_role != usuario.role and usuario.role == "aluno":
        raise RegraDeNegocioViolada(
            "O perfil de um aluno não pode ser trocado.", codigo="PERFIL_ALUNO_FIXO"
        )
    deixa_de_ser_admin = usuario.role == "admin" and (
        desativar or (novo_role is not None and novo_role != "admin")
    )
    if deixa_de_ser_admin and usuario.id == quem_altera:
        raise RegraDeNegocioViolada(
            "Você não pode desativar nem rebaixar o próprio usuário.", codigo="ALTERA_A_SI_MESMO"
        )
    if deixa_de_ser_admin and usuario.ativo and _admins_ativos(db) <= 1:
        raise RegraDeNegocioViolada(
            "É preciso manter ao menos um administrador ativo.", codigo="ULTIMO_ADMIN"
        )
    if "nome_usuario" in mudancas and mudancas["nome_usuario"] != usuario.nome_usuario:
        ocupado = db.scalar(
            select(Usuario.id).where(
                Usuario.nome_usuario == mudancas["nome_usuario"], Usuario.id != usuario.id
            )
        )
        if ocupado is not None:
            raise Conflito("Nome de usuário já cadastrado.", codigo="USUARIO_DUPLICADO")

    for campo, valor in mudancas.items():
        if valor is not None:
            setattr(usuario, campo, valor)
    db.commit()
    logger.info(
        "usuario alterado",
        extra={"dados": {"usuario_id": usuario.id, "campos": sorted(mudancas), "por": quem_altera}},
    )
    return usuario


def redefinir_senha(db: Session, usuario_id: int, senha: str, *, quem_altera: int) -> None:
    """Troca a senha (só o hash é gravado) e libera o login se estava bloqueado por erros."""
    usuario = obter(db, usuario_id)
    usuario.senha_hash = gerar_hash_senha(senha)
    bloqueio.limpar(db, usuario.email)
    db.commit()
    logger.info("senha redefinida", extra={"dados": {"usuario_id": usuario.id, "por": quem_altera}})
