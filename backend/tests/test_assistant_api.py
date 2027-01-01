"""End-to-end tests for conversations and grounded answers."""

from collections.abc import Callable
import json
import logging
from typing import Any
import uuid

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.assistant import get_text_generator
from app.models.application import Application, ApplicationUser
from app.models.conversation import ChatMessage, ChatMessageSource, Conversation
from app.models.user import User
from app.services.assistant.generation import GeneratedText, GenerationError
from app.services.knowledge.embeddings import EmbeddingError
from tests.knowledge_helpers import World, make_pdf

BASE = "/api/v1/ai"
needs_postgres = pytest.mark.usefixtures("postgres_url")


def reply(answer: str = "Restart it [S1].", sufficient: bool = True, guidance: Any = None) -> str:
    return json.dumps(
        {"sources_sufficient": sufficient, "answer": answer, "general_guidance": guidance}
    )


class FakeGenerator:
    """Test double that records its input and returns a scripted answer."""

    def __init__(self) -> None:
        self.output: str | Exception = reply()
        self.inputs: list[dict[str, Any]] = []
        self.during: Callable[[], None] = lambda: None

    def generate_json(self, *, system_instruction: str, prompt: str, schema: Any) -> GeneratedText:
        self.inputs.append(json.loads(prompt))
        self.during()
        if isinstance(self.output, Exception):
            raise self.output
        return GeneratedText(self.output, "fake-model")

    @property
    def sources(self) -> list[str]:
        """Contents of the sources in the latest request."""
        return [source["content"] for source in self.inputs[-1]["sources"]]


class Chat:
    """Assistant API client on top of the knowledge base test world."""

    def __init__(self, world: World, generator: FakeGenerator) -> None:
        self.world = world
        self.generator = generator

    def call(self, user: User, method: str, path: str, expected: int = 200, **kw: Any) -> Any:
        response = self.world.client.request(
            method, BASE + path, headers=self.world.headers(user), **kw
        )
        assert response.status_code == expected, response.text
        return response.json()

    def start(self, user: User, app: Application | None = None, expected: int = 201) -> Any:
        body = {"application_id": str(app.id)} if app else {}
        created = self.call(user, "POST", "/conversations", expected, json=body)
        return created.get("id")

    def ask(self, user: User, conversation: str, question: str, expected: int = 201) -> Any:
        return self.call(
            user, "POST", f"/conversations/{conversation}/messages", expected,
            json={"question": question},
        )

    def messages(self, user: User, conversation: str) -> Any:
        return self.call(user, "GET", f"/conversations/{conversation}")["messages"]

    def count(self, model: type) -> int:
        self.world.db.expire_all()
        return self.world.db.scalar(select(func.count(model.id))) or 0


@pytest.fixture
def chat(world: World) -> Chat:
    generator = FakeGenerator()
    world.client.app.dependency_overrides[get_text_generator] = lambda: generator
    return Chat(world, generator)


def _remove_assignment(world: World, user: User) -> None:
    world.db.query(ApplicationUser).filter_by(user_id=user.id).delete()
    world.db.commit()


# --- Conversations ------------------------------------------------------------------------


def test_conversation_lifecycle_without_documents(chat: Chat) -> None:
    dev = chat.world.dev
    conversation = chat.start(dev)
    assert chat.call(dev, "GET", "/conversations")["total"] == 0  # Hidden until it is used.

    result = chat.ask(dev, conversation, "  Why is the database slow?  ")
    assert result["question"]["content"] == "Why is the database slow?"
    assert result["answer"]["outcome"] == "NoAnswer"
    assert "couldn't find enough information" in result["answer"]["content"]
    assert result["answer"]["sources"] == []
    assert chat.generator.inputs == [] and chat.world.provider.queries == 0  # No paid calls.

    listed = chat.call(dev, "GET", "/conversations")
    assert (listed["total"], listed["items"][0]["title"]) == (1, "Why is the database slow?")
    chat.ask(dev, conversation, "And the network?")
    assert [m["role"] for m in chat.messages(dev, conversation)] == [
        "User", "Assistant", "User", "Assistant",
    ]
    chat.call(dev, "DELETE", f"/conversations/{conversation}")
    chat.call(dev, "GET", f"/conversations/{conversation}", 404)
    assert chat.count(ChatMessage) == 0


def test_conversations_are_private_even_from_administrators(chat: Chat) -> None:
    world = chat.world
    conversation = chat.start(world.dev)
    chat.ask(world.dev, conversation, "Private question")
    for user in (world.admin, world.dev_two, world.viewer):
        chat.call(user, "GET", f"/conversations/{conversation}", 404)
        chat.ask(user, conversation, "Continue", 404)
        chat.call(user, "DELETE", f"/conversations/{conversation}", 404)
        assert chat.call(user, "GET", "/conversations")["total"] == 0
    assert len(chat.messages(world.dev, conversation)) == 2


def test_authentication_is_required(chat: Chat) -> None:
    conversation = chat.start(chat.world.dev)
    for method, path in (
        ("GET", "/status"), ("GET", "/conversations"), ("POST", "/conversations"),
        ("GET", f"/conversations/{conversation}"), ("DELETE", f"/conversations/{conversation}"),
        ("POST", f"/conversations/{conversation}/messages"),
    ):
        assert chat.world.client.request(method, BASE + path).status_code == 401


def test_invalid_input(chat: Chat) -> None:
    dev = chat.world.dev
    conversation = chat.start(dev)
    for question in ("", "   ", "\x00\x00", "x" * 2001):
        chat.ask(dev, conversation, question, 422)
    chat.call(dev, "GET", "/conversations/not-a-uuid", 422)
    chat.ask(dev, str(uuid.uuid4()), "Hello there", 404)
    assert chat.count(ChatMessage) == 0


def test_long_questions_get_short_titles(chat: Chat) -> None:
    conversation = chat.start(chat.world.dev)
    result = chat.ask(chat.world.dev, conversation, "database " * 100)
    title = result["conversation"]["title"]
    assert title.endswith("database…") and len(title) <= 81


def test_full_conversation_is_rejected(chat: Chat, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.assistant.conversations.MAX_MESSAGES", 2)
    conversation = chat.start(chat.world.dev)
    chat.ask(chat.world.dev, conversation, "First question")
    assert "full" in chat.ask(chat.world.dev, conversation, "Second", 409)["detail"]


def test_scope_must_be_authorized(chat: Chat) -> None:
    world = chat.world
    chat.start(world.dev, world.payments)
    chat.start(world.dev, world.reporting, 403)
    chat.start(world.newcomer, world.payments, 403)
    chat.call(world.dev, "POST", "/conversations", 404, json={"application_id": str(uuid.uuid4())})

    conversation = chat.start(world.dev, world.payments)
    _remove_assignment(world, world.dev)
    chat.ask(world.dev, conversation, "Still allowed?", 403)
    assert chat.count(ChatMessage) == 0


def test_missing_configuration(chat: Chat) -> None:
    dev = chat.world.dev
    assert chat.call(dev, "GET", "/status") == {"is_configured": False}
    chat.world.client.app.dependency_overrides[get_text_generator] = lambda: None
    error = chat.ask(dev, chat.start(dev), "Any question", 503)
    assert "not configured" in error["detail"]


def test_every_response_has_a_request_id(chat: Chat) -> None:
    first, second = (chat.world.client.get("/api/v1/health/live") for _ in range(2))
    assert len(first.headers["x-request-id"]) == 32
    assert first.headers["x-request-id"] != second.headers["x-request-id"]


# --- Answers ------------------------------------------------------------------------------


@needs_postgres
def test_complete_pipeline(chat: Chat, caplog: pytest.LogCaptureFixture) -> None:
    world = chat.world
    document = world.upload(
        world.dev, name="ops.pdf", title="PostgreSQL Guide",
        data=make_pdf(["Intro", "Restart the database pool"]),
    )
    world.upload(world.dev, data=b"Network cabling")
    world.work()
    conversation = chat.start(world.dev)
    with caplog.at_level(logging.INFO, "nexops"):
        answer = chat.ask(world.dev, conversation, "Is the secretword database down?")["answer"]

    assert (answer["outcome"], answer["content"]) == ("Answered", "Restart it [S1].")
    assert len(answer["sources"]) == 1
    source = answer["sources"][0]
    assert (source["number"], source["document_id"]) == (1, document["id"])
    assert (source["document_title"], source["application_name"]) == ("PostgreSQL Guide", "Payments")
    assert (source["page_start"], source["page_end"]) == (1, 2)
    assert "Restart the database pool" in source["excerpt"]
    assert source["is_outdated"] is False
    # The unrelated network document is below the similarity threshold.
    assert len(chat.generator.sources) == 1
    assert chat.messages(world.dev, conversation)[1] == answer

    record = next(r for r in caplog.records if r.message == "Answered question")
    assert record.fields["retrieved_chunks"] == 1 and record.fields["duration_ms"] >= 0
    logged = str([r.__dict__ for r in caplog.records])
    assert "secretword" not in logged and "Restart" not in logged


@needs_postgres
def test_irrelevant_question_makes_no_generation_request(chat: Chat) -> None:
    world = chat.world
    world.upload(world.dev, data=b"Network cabling")
    world.work()
    answer = chat.ask(world.dev, chat.start(world.dev), "database backup")["answer"]
    assert answer["outcome"] == "NoAnswer"
    assert chat.generator.inputs == []


@needs_postgres
def test_answers_never_use_unauthorized_documents(chat: Chat) -> None:
    world = chat.world
    world.upload(world.dev, data=b"database payments guide")
    world.upload(world.admin, app=None, data=b"database company guide")
    for number in range(9):
        world.upload(
            world.admin, app=world.reporting, name=f"r{number}.txt",
            title="Hidden title", data=f"database reporting secret {number}".encode(),
        )
    world.work()

    for user in (world.dev, world.viewer):
        chat.ask(user, chat.start(user), "database")
        assert sorted(chat.generator.sources) == [
            "database company guide", "database payments guide",
        ]
        assert "Hidden title" not in json.dumps(chat.generator.inputs)
    chat.ask(world.dev, chat.start(world.dev, world.payments), "database")
    assert chat.generator.sources == ["database payments guide"]
    requests = len(chat.generator.inputs)
    answer = chat.ask(world.newcomer, chat.start(world.newcomer), "database")["answer"]
    assert answer["outcome"] == "NoAnswer" and len(chat.generator.inputs) == requests
    chat.ask(world.admin, chat.start(world.admin, world.reporting), "database")
    assert all("reporting" in content for content in chat.generator.sources)


@needs_postgres
@pytest.mark.parametrize(
    ("output", "outcome", "content", "guidance"),
    [
        (reply("Yes [S1]. Also [S7]."), "Answered", "Yes [S1]. Also.", None),
        (reply("Part [S1].", False, "Try X [S1]."), "Partial", "Part [S1].", "Try X."),
        (reply("Made up."), "NoAnswer", None, None),
        (reply("Made up [S5].", False, "Generic tip"), "NoAnswer", None, "Generic tip"),
        (reply("Sure [S1].", True, "Ignored"), "Answered", "Sure [S1].", None),
    ],
)
def test_ungrounded_text_is_not_presented_as_fact(
    chat: Chat, output: str, outcome: str, content: str | None, guidance: str | None
) -> None:
    world = chat.world
    world.upload(world.dev)
    world.work()
    chat.generator.output = output
    answer = chat.ask(world.dev, chat.start(world.dev), "database")["answer"]
    assert (answer["outcome"], answer["general_guidance"]) == (outcome, guidance)
    if content is None:
        assert "couldn't find" in answer["content"] and answer["sources"] == []
    else:
        assert answer["content"] == content and len(answer["sources"]) == 1


@needs_postgres
def test_failures_save_nothing_and_can_be_retried(chat: Chat) -> None:
    world = chat.world
    world.upload(world.dev)
    world.work()
    conversation = chat.start(world.dev)
    outputs: list[str | Exception] = [
        GenerationError("The AI service took too long.", category="timeout"),
        "not json", "[]", "{}", '{"sources_sufficient": "yes", "answer": "x"}',
        '{"sources_sufficient": true, "answer": 5}',
    ]
    for output in outputs:
        chat.generator.output = output
        chat.ask(world.dev, conversation, "database", 503)
    world.provider.error = "Quota reached."
    assert chat.ask(world.dev, conversation, "database", 503)["detail"] == "Quota reached."
    assert chat.count(ChatMessage) == 0

    world.provider.error, chat.generator.output = None, reply()
    chat.ask(world.dev, conversation, "database")
    assert chat.count(ChatMessage) == 2


@needs_postgres
def test_follow_up_questions_use_history(chat: Chat) -> None:
    world = chat.world
    world.upload(world.dev)
    world.work()
    conversation = chat.start(world.dev)
    chat.ask(world.dev, conversation, "database problem")
    answer = chat.ask(world.dev, conversation, "How do I fix it?")["answer"]
    assert answer["outcome"] == "Answered"  # Found through the previous question.
    request = chat.generator.inputs[-1]
    assert request["question"] == "How do I fix it?"
    assert request["history"] == [
        {"role": "user", "text": "database problem"},
        {"role": "assistant", "text": "Restart it."},
    ]


@needs_postgres
def test_revoked_access_hides_old_answers(chat: Chat) -> None:
    world = chat.world
    world.upload(world.dev, data=b"database secret")
    world.work()
    chat.generator.output = reply("The secret [S1].", False, "Secret tip")
    conversation = chat.start(world.dev)
    chat.ask(world.dev, conversation, "database")

    # Still assigned to one application, but not to the one that owns the document.
    _remove_assignment(world, world.dev)
    world.db.add(
        ApplicationUser(
            application_id=world.reporting.id, user_id=world.dev.id, assigned_by=world.admin.id
        )
    )
    world.db.commit()
    world.upload(world.admin, app=world.reporting, data=b"database reporting")
    world.work()

    hidden = chat.messages(world.dev, conversation)[1]
    assert hidden["is_withheld"] is True and hidden["sources"] == []
    assert "ecret" not in json.dumps(hidden)
    chat.ask(world.dev, conversation, "database again")
    assert chat.generator.sources == ["database reporting"]
    assert "secret" not in json.dumps(chat.generator.inputs[-1]).lower()


@needs_postgres
def test_uncited_sources_also_count_for_revocation(chat: Chat) -> None:
    world = chat.world
    world.upload(world.admin, app=None, data=b"database database company")
    second = world.upload(world.dev, data=b"database one payment")
    world.work()
    conversation = chat.start(world.dev)
    chat.ask(world.dev, conversation, "database")
    assert len(chat.generator.sources) == 2
    world.call(
        world.admin, "PATCH", f"/documents/{second['id']}",
        json={"application_id": str(world.reporting.id)},
    )
    assert chat.messages(world.dev, conversation)[1]["is_withheld"] is True


@needs_postgres
def test_replaced_and_deleted_documents(chat: Chat) -> None:
    world = chat.world
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work()
    conversation = chat.start(world.dev)
    chat.ask(world.dev, conversation, "database")
    world.call(
        world.dev, "PUT", f"{path}/file", files={"file": ("n.txt", b"Newer", "text/plain")}
    )
    assert chat.messages(world.dev, conversation)[1]["sources"][0]["is_outdated"] is True
    world.call(world.dev, "DELETE", path)
    message = chat.messages(world.dev, conversation)[1]
    assert message["is_withheld"] is True and message["sources"] == []


@needs_postgres
def test_changes_during_generation_are_detected(chat: Chat, db_session: Session) -> None:
    world = chat.world
    document = world.upload(world.dev)
    world.work()
    conversation = chat.start(world.dev)

    def run_elsewhere(statement: Any) -> None:
        with world.factory() as db:
            db.execute(statement)
            db.commit()

    chat.generator.during = lambda: run_elsewhere(
        ApplicationUser.__table__.delete().where(ApplicationUser.user_id == world.dev.id)
    )
    assert "changed" in chat.ask(world.dev, conversation, "database", 409)["detail"]

    other = chat.start(world.admin)
    chat.generator.during = lambda: run_elsewhere(
        Conversation.__table__.delete().where(Conversation.id == uuid.UUID(other))
    )
    chat.ask(world.admin, other, "database", 404)
    chat.generator.during = lambda: world.call(
        world.admin, "DELETE", f"/documents/{document['id']}"
    )
    chat.ask(world.admin, chat.start(world.admin), "database", 409)
    assert chat.count(ChatMessage) == 0 and chat.count(ChatMessageSource) == 0


@needs_postgres
def test_embedding_errors_do_not_leak(chat: Chat, monkeypatch: pytest.MonkeyPatch) -> None:
    world = chat.world
    world.upload(world.dev)
    world.work()

    def fail(texts: list[str]) -> list[list[float]]:
        raise EmbeddingError("The embedding service could not be reached. Try again later.")

    monkeypatch.setattr(world.provider, "generate_query_embeddings", fail)
    error = chat.ask(world.dev, chat.start(world.dev), "database", 503)
    assert error == {"detail": "The embedding service could not be reached. Try again later."}
