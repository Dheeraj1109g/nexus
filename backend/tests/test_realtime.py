import uuid

from app.modules.messaging.realtime import ConnectionManager


class FakeSocket:
    def __init__(self, fail=False):
        self.fail = fail
        self.received = []

    async def send_json(self, data):
        if self.fail:
            raise RuntimeError("closed")
        self.received.append(data)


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
    
    