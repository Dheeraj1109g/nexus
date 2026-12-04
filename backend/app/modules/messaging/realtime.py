import uuid
from collections import defaultdict

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self.rooms: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

    async def connect(self, channel_id: uuid.UUID, websocket: WebSocket) -> None:
        self.rooms[channel_id].add(websocket)

    def disconnect(self, channel_id: uuid.UUID, websocket: WebSocket) -> None:
        sockets = self.rooms.get(channel_id)
        if sockets is None:
            return
        sockets.discard(websocket)
        if not sockets:
            del self.rooms[channel_id]

    async def broadcast(self, channel_id: uuid.UUID, data: dict) -> None:
        for websocket in list(self.rooms.get(channel_id, ())):
            try:
                await websocket.send_json(data)
            except Exception:
                self.disconnect(channel_id, websocket)


manager = ConnectionManager()