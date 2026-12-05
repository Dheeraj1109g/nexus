import asyncio
import json
import uuid
from collections import defaultdict

import redis.asyncio as redis
from fastapi import WebSocket

PATTERN = "channel:*"


class ConnectionManager:
    def __init__(self) -> None:
        self.rooms: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)
        self.owners: dict[WebSocket, uuid.UUID] = {}
        self._client: redis.Redis | None = None
        self._task: asyncio.Task | None = None

    async def connect(
        self, channel_id: uuid.UUID, websocket: WebSocket, user_id: uuid.UUID | None = None
    ) -> None:
        self.rooms[channel_id].add(websocket)
        if user_id is not None:
            self.owners[websocket] = user_id

    def disconnect(self, channel_id: uuid.UUID, websocket: WebSocket) -> None:
        self.owners.pop(websocket, None)
        sockets = self.rooms.get(channel_id)
        if sockets is None:
            return
        sockets.discard(websocket)
        if not sockets:
            del self.rooms[channel_id]

    async def broadcast(self, channel_id: uuid.UUID, data: dict) -> None:
        """Deliver to sockets held by THIS process only."""
        if data.get("event") == "access.revoked":
            await self._close_user(channel_id, uuid.UUID(data["user_id"]))
            return
        for websocket in list(self.rooms.get(channel_id, ())):
            try:
                await websocket.send_json(data)
            except Exception:
                self.disconnect(channel_id, websocket)

    async def _close_user(self, channel_id: uuid.UUID, user_id: uuid.UUID) -> None:
        for websocket in list(self.rooms.get(channel_id, ())):
            if self.owners.get(websocket) != user_id:
                continue
            try:
                await websocket.close(code=4403)
            except Exception:
                pass
            self.disconnect(channel_id, websocket)

    async def publish(self, channel_id: uuid.UUID, data: dict) -> None:
        """Send through Redis so every worker delivers. Falls back to local."""
        if self._client is None:
            await self.broadcast(channel_id, data)
            return
        try:
            await self._client.publish(f"channel:{channel_id}", json.dumps(data))
        except Exception:
            await self.broadcast(channel_id, data)

    async def revoke(self, channel_id: uuid.UUID, user_id: uuid.UUID) -> None:
        await self.publish(
            channel_id, {"event": "access.revoked", "user_id": str(user_id)}
        )

    async def start(self, redis_url: str) -> None:
        self._client = redis.from_url(redis_url)
        self._task = asyncio.create_task(self._listen(redis_url))

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _listen(self, redis_url: str) -> None:
        while True:
            client = redis.from_url(redis_url)
            pubsub = client.pubsub()
            try:
                await pubsub.psubscribe(PATTERN)
                async for item in pubsub.listen():
                    if item["type"] != "pmessage":
                        continue
                    name = item["channel"].decode()
                    channel_id = uuid.UUID(name.split(":", 1)[1])
                    await self.broadcast(channel_id, json.loads(item["data"]))
            except asyncio.CancelledError:
                raise
            except Exception:
                await asyncio.sleep(1)  # Redis hiccup: reconnect
            finally:
                try:
                    await pubsub.aclose()
                    await client.aclose()
                except Exception:
                    pass


manager = ConnectionManager()