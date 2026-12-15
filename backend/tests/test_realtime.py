import uuid

from app.modules.messaging.realtime import ConnectionManager
from app.modules.messaging.realtime import manager

class FakeSocket:
    def __init__(self, fail=False):
        self.fail = fail
        self.received = []
        self.closed_with = None

    async def send_json(self, data):
        if self.fail:
            raise RuntimeError("closed")
        self.received.append(data)

    async def close(self, code=1000):
        self.closed_with = code


async def test_broadcast_isolated_and_resilient():
    manager = ConnectionManager()
    room_a, room_b = uuid.uuid4(), uuid.uuid4()
    ok1, ok2, other, dead = FakeSocket(), FakeSocket(), FakeSocket(), FakeSocket(fail=True)
    for ws in (ok1, ok2, dead):
        await manager.connect(room_a, ws)
    await manager.connect(room_b, other)

    await manager.broadcast(room_a, {"body": "hi"})

    assert ok1.received == [{"body": "hi"}]
    assert ok2.received == [{"body": "hi"}]
    assert other.received == []
    assert dead not in manager.rooms[room_a]

    manager.disconnect(room_b, other)
    assert room_b not in manager.rooms


async def test_publish_falls_back_to_local_when_not_started():
    manager = ConnectionManager()
    room = uuid.uuid4()
    ws = FakeSocket()
    await manager.connect(room, ws)

    await manager.publish(room, {"body": "local"})

    assert ws.received == [{"body": "local"}]


async def test_revoke_closes_only_that_users_sockets():
    manager = ConnectionManager()
    room, other_room = uuid.uuid4(), uuid.uuid4()
    alice, bob = uuid.uuid4(), uuid.uuid4()
    alice_ws, bob_ws, alice_elsewhere = FakeSocket(), FakeSocket(), FakeSocket()
    await manager.connect(room, alice_ws, alice)
    await manager.connect(room, bob_ws, bob)
    await manager.connect(other_room, alice_elsewhere, alice)

    await manager.revoke(room, alice)
    await manager.publish(room, {"body": "after"})

    assert alice_ws.closed_with == 4403
    assert alice_ws not in manager.rooms[room]
    assert alice_ws.received == []
    assert bob_ws.closed_with is None
    assert bob_ws.received == [{"body": "after"}]
    assert alice_elsewhere.closed_with is None
    
    
    
import uuid

from app.modules.messaging.realtime import ConnectionManager


class FakeSocket:
    def __init__(self, fail=False):
        self.fail = fail
        self.received = []
        self.closed_with = None

    async def send_json(self, data):
        if self.fail:
            raise RuntimeError("closed")
        self.received.append(data)

    async def close(self, code=1000):
        self.closed_with = code


async def test_broadcast_isolated_and_resilient():
    manager = ConnectionManager()
    room_a, room_b = uuid.uuid4(), uuid.uuid4()
    ok1, ok2, other, dead = FakeSocket(), FakeSocket(), FakeSocket(), FakeSocket(fail=True)
    for ws in (ok1, ok2, dead):
        await manager.connect(room_a, ws)
    await manager.connect(room_b, other)

    await manager.broadcast(room_a, {"body": "hi"})

    assert ok1.received == [{"body": "hi"}]
    assert ok2.received == [{"body": "hi"}]
    assert other.received == []
    assert dead not in manager.rooms[room_a]

    manager.disconnect(room_b, other)
    assert room_b not in manager.rooms


async def test_publish_falls_back_to_local_when_not_started():
    manager = ConnectionManager()
    room = uuid.uuid4()
    ws = FakeSocket()
    await manager.connect(room, ws)

    await manager.publish(room, {"body": "local"})

    assert ws.received == [{"body": "local"}]


async def test_revoke_closes_only_that_users_sockets():
    manager = ConnectionManager()
    room, other_room = uuid.uuid4(), uuid.uuid4()
    alice, bob = uuid.uuid4(), uuid.uuid4()
    alice_ws, bob_ws, alice_elsewhere = FakeSocket(), FakeSocket(), FakeSocket()
    await manager.connect(room, alice_ws, alice)
    await manager.connect(room, bob_ws, bob)
    await manager.connect(other_room, alice_elsewhere, alice)

    await manager.revoke(room, alice)
    await manager.publish(room, {"body": "after"})

    assert alice_ws.closed_with == 4403
    assert alice_ws not in manager.rooms[room]
    assert alice_ws.received == []
    assert bob_ws.closed_with is None
    assert bob_ws.received == [{"body": "after"}]
    assert alice_elsewhere.closed_with is None
  