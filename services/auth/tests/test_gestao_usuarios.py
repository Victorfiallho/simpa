"""Gestão de usuários pelo administrador (D03): criar, alterar, desativar e redefinir senha."""

import pytest

from app.core import seguranca
from app.models import Usuario
from tests.test_usuarios import SENHA, cliente, entrar, sessoes  # noqa: F401

NOVO = {
    "nome_usuario": "prof.daniel",
    "email": "Daniel.Prof@simpa.dev",
    "senha": "senha-forte-123",
    "role": "professor",
}


def id_de(sessoes, nome: str) -> int:  # noqa: F811
    with sessoes() as db:
        return db.query(Usuario).filter(Usuario.nome_usuario == nome).one().id


def como(role: str, usuario_id: int = 999) -> dict:
    token = seguranca.criar_token(usuario_id=usuario_id, role=role)
    return {"Authorization": f"Bearer {token}"}


def como_admin(sessoes) -> dict:  # noqa: F811
    return como("admin", id_de(sessoes, "admin"))


# ---------- Criar ----------


def test_admin_cria_usuario_que_consegue_entrar(cliente, sessoes):  # noqa: F811
    resposta = cliente.post("/usuarios", json=NOVO, headers=como_admin(sessoes))

    assert resposta.status_code == 201
    dados = resposta.json()["dados"]
    assert dados["nome_usuario"] == "prof.daniel" and dados["role"] == "professor"
    assert set(dados) == {"id", "nome_usuario", "role", "ativo", "aluno_id"}
    assert entrar(cliente, "daniel.prof@simpa.dev", NOVO["senha"]).status_code == 200


def test_senha_gravada_so_como_hash(cliente, sessoes):  # noqa: F811
    cliente.post("/usuarios", json=NOVO, headers=como_admin(sessoes))
    with sessoes() as db:
        usuario = db.query(Usuario).filter(Usuario.nome_usuario == "prof.daniel").one()
        assert NOVO["senha"] not in usuario.senha_hash
        assert usuario.senha_hash.startswith("$2")


@pytest.mark.parametrize("role", ["coordenador", "professor", "aluno"])
def test_so_admin_cria_usuario(cliente, role):  # noqa: F811
    assert cliente.post("/usuarios", json=NOVO, headers=como(role)).status_code == 403


def test_sem_token_nao_cria(cliente):  # noqa: F811
    assert cliente.post("/usuarios", json=NOVO).status_code == 401


def test_email_duplicado_responde_409(cliente, sessoes):  # noqa: F811
    corpo = {**NOVO, "email": "ANA.prof@simpa.dev"}
    resposta = cliente.post("/usuarios", json=corpo, headers=como_admin(sessoes))
    assert resposta.status_code == 409
    assert resposta.json()["erro"]["codigo"] == "USUARIO_DUPLICADO"


@pytest.mark.parametrize(
    "mudanca",
    [
        {"senha": "curta"},
        {"senha": "x" * 73},
        {"nome_usuario": "<script>"},
        {"nome_usuario": "Com Espaco"},
        {"email": "nao-e-email"},
        {"role": "hacker"},
        {"role": "aluno"},  # aluno sem aluno_id
        {"aluno_id": 5},  # aluno_id em perfil que não é aluno
        {"extra": "campo"},
    ],
)
def test_entradas_invalidas_sao_recusadas(cliente, sessoes, mudanca):  # noqa: F811
    resposta = cliente.post("/usuarios", json={**NOVO, **mudanca}, headers=como_admin(sessoes))
    assert resposta.status_code == 422


def test_cria_aluno_ligado_ao_cadastro(cliente, sessoes):  # noqa: F811
    corpo = {
        **NOVO,
        "nome_usuario": "aluno.x",
        "email": "x@simpa.dev",
        "role": "aluno",
        "aluno_id": 7,
    }
    resposta = cliente.post("/usuarios", json=corpo, headers=como_admin(sessoes))
    assert resposta.status_code == 201
    assert resposta.json()["dados"]["aluno_id"] == 7


# ---------- Alterar ----------


def test_admin_desativa_e_usuario_nao_entra_mais(cliente, sessoes):  # noqa: F811
    alvo = id_de(sessoes, "prof.bruno")
    resposta = cliente.patch(
        f"/usuarios/{alvo}", json={"ativo": False}, headers=como_admin(sessoes)
    )
    assert resposta.status_code == 200 and resposta.json()["dados"]["ativo"] is False
    assert entrar(cliente, "bruno.prof@simpa.dev", SENHA).status_code == 401


def test_admin_muda_perfil_e_nome(cliente, sessoes):  # noqa: F811
    alvo = id_de(sessoes, "prof.carla")
    resposta = cliente.patch(
        f"/usuarios/{alvo}",
        json={"role": "coordenador", "nome_usuario": "carla.coord"},
        headers=como_admin(sessoes),
    )
    dados = resposta.json()["dados"]
    assert resposta.status_code == 200
    assert dados["role"] == "coordenador" and dados["nome_usuario"] == "carla.coord"


def test_nome_ja_usado_responde_409(cliente, sessoes):  # noqa: F811
    alvo = id_de(sessoes, "prof.carla")
    resposta = cliente.patch(
        f"/usuarios/{alvo}", json={"nome_usuario": "prof.ana"}, headers=como_admin(sessoes)
    )
    assert resposta.status_code == 409


def test_admin_nao_desativa_a_si_mesmo(cliente, sessoes):  # noqa: F811
    eu = id_de(sessoes, "admin")
    resposta = cliente.patch(f"/usuarios/{eu}", json={"ativo": False}, headers=como("admin", eu))
    assert resposta.status_code == 422
    assert resposta.json()["erro"]["codigo"] == "ALTERA_A_SI_MESMO"


def test_ultimo_admin_ativo_e_preservado(cliente, sessoes):  # noqa: F811
    unico_admin = id_de(sessoes, "admin")
    # Outro usuário com token de admin (ex.: perfil trocado depois do login) tenta rebaixá-lo.
    resposta = cliente.patch(
        f"/usuarios/{unico_admin}", json={"role": "professor"}, headers=como("admin", 12345)
    )
    assert resposta.status_code == 422
    assert resposta.json()["erro"]["codigo"] == "ULTIMO_ADMIN"


def test_perfil_de_aluno_nao_muda(cliente, sessoes):  # noqa: F811
    corpo = {
        **NOVO,
        "nome_usuario": "aluno.y",
        "email": "y@simpa.dev",
        "role": "aluno",
        "aluno_id": 8,
    }
    criado = cliente.post("/usuarios", json=corpo, headers=como_admin(sessoes)).json()["dados"]
    resposta = cliente.patch(
        f"/usuarios/{criado['id']}", json={"role": "professor"}, headers=como_admin(sessoes)
    )
    assert resposta.status_code == 422
    assert resposta.json()["erro"]["codigo"] == "PERFIL_ALUNO_FIXO"


def test_alterar_inexistente_responde_404(cliente, sessoes):  # noqa: F811
    resposta = cliente.patch("/usuarios/99999", json={"ativo": False}, headers=como_admin(sessoes))
    assert resposta.status_code == 404


@pytest.mark.parametrize("role", ["coordenador", "professor", "aluno"])
def test_so_admin_altera(cliente, sessoes, role):  # noqa: F811
    alvo = id_de(sessoes, "prof.ana")
    assert (
        cliente.patch(f"/usuarios/{alvo}", json={"ativo": False}, headers=como(role)).status_code
        == 403
    )


# ---------- Senha ----------


def test_admin_redefine_senha(cliente, sessoes):  # noqa: F811
    alvo = id_de(sessoes, "prof.ana")
    resposta = cliente.put(
        f"/usuarios/{alvo}/senha", json={"senha": "nova-senha-456"}, headers=como_admin(sessoes)
    )
    assert resposta.status_code == 200
    assert entrar(cliente, "ana.prof@simpa.dev", SENHA).status_code == 401
    assert entrar(cliente, "ana.prof@simpa.dev", "nova-senha-456").status_code == 200


def test_senha_curta_na_redefinicao_e_recusada(cliente, sessoes):  # noqa: F811
    alvo = id_de(sessoes, "prof.ana")
    resposta = cliente.put(
        f"/usuarios/{alvo}/senha", json={"senha": "123"}, headers=como_admin(sessoes)
    )
    assert resposta.status_code == 422


def test_so_admin_redefine_senha(cliente, sessoes):  # noqa: F811
    alvo = id_de(sessoes, "prof.ana")
    resposta = cliente.put(
        f"/usuarios/{alvo}/senha", json={"senha": "nova-senha-456"}, headers=como("coordenador")
    )
    assert resposta.status_code == 403


def test_segundo_login_para_o_mesmo_aluno_responde_409(cliente, sessoes):  # noqa: F811
    base = {**NOVO, "role": "aluno", "aluno_id": 21}
    primeiro = {**base, "nome_usuario": "aluno.a", "email": "a@simpa.dev"}
    segundo = {**base, "nome_usuario": "aluno.b", "email": "b@simpa.dev"}
    assert cliente.post("/usuarios", json=primeiro, headers=como_admin(sessoes)).status_code == 201
    resposta = cliente.post("/usuarios", json=segundo, headers=como_admin(sessoes))
    assert resposta.status_code == 409
    assert resposta.json()["erro"]["codigo"] == "ALUNO_COM_LOGIN"
