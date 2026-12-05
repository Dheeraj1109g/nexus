import pytest
from pydantic import ValidationError

from app.modules.messaging.schemas import ClientEvent


def test_typing_events():
    assert ClientEvent(typing=True).typing is True
    assert ClientEvent(typing=False).typing is False
    assert ClientEvent(typing=True).body is None


def test_message_event_is_trimmed():
    event = ClientEvent(body="  hello  ")
    assert event.body == "hello"
    assert event.typing is None


def test_blank_or_oversized_body_rejected():
    with pytest.raises(ValidationError):
        ClientEvent(body="   ")
    with pytest.raises(ValidationError):
        ClientEvent(body="x" * 4001)


def test_empty_event_has_nothing_to_do():
    event = ClientEvent()
    assert event.body is None and event.typing is None