"""Schemas de entrada e saída do serviço auth."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr
    senha: Annotated[str, StringConstraints(min_length=1, max_length=72)]


class UsuarioResumo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nome_usuario: str
    role: str
    ativo: bool
    aluno_id: int | None = None


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"  # noqa: S105 (tipo do token, não é senha)
    expira_em_minutos: int
    usuario: UsuarioResumo


class RegistroAuditoria(BaseModel):
    """Linha da trilha de auditoria (RF12). Sem corpo, token, senha ou CPF (RNF04)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    correlation_id: str
    usuario_id: int | None
    rota: str
    metodo_http: str
    status_http: int
    ip_origem: str
    tempo_resposta_ms: int
    timestamp: datetime


# ---------- Gestão de usuários (só admin, D03) ----------

Papel = Literal["admin", "coordenador", "professor", "aluno"]
NomeDeUsuario = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=3, max_length=60, pattern=r"^[a-z0-9][a-z0-9._-]*$"
    ),
]
# bcrypt só considera os primeiros 72 bytes; mais que isso daria uma falsa sensação de segurança.
SenhaNova = Annotated[str, StringConstraints(min_length=8, max_length=72)]


class UsuarioNovo(BaseModel):
    """Cadastro feito pelo administrador. O perfil aluno exige o id do aluno no acadêmico."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome_usuario: NomeDeUsuario
    email: EmailStr
    senha: SenhaNova
    role: Papel
    aluno_id: Annotated[int, Field(gt=0)] | None = None

    @model_validator(mode="after")
    def _aluno_com_cadastro(self) -> "UsuarioNovo":
        if (self.role == "aluno") != (self.aluno_id is not None):
            raise ValueError("Informe aluno_id somente (e sempre) para o perfil aluno.")
        return self


class UsuarioAlteracao(BaseModel):
    """Campos que o administrador pode mudar; os ausentes ficam como estão."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome_usuario: NomeDeUsuario | None = None
    role: Literal["admin", "coordenador", "professor"] | None = None
    ativo: bool | None = None


class NovaSenha(BaseModel):
    model_config = ConfigDict(extra="forbid")

    senha: SenhaNova
