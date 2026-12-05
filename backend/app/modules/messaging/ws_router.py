import time
import uuid

import jwt
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.core.security import decode_access_token
from app.modules.auth.models import User
from app.modules.messaging import service
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import ClientEvent, MessageResponse

router = APIRouter(tags=["realtime"])

TYPING_INTERVAL = 2.0  # seconds between "typing: true" events per socket


async def authenticate(session: AsyncSession, token: str):
    try:
        user_id = decode_access_token(token)
    except (jwt.InvalidTokenError, ValueError):
        return None
    return await session.get(User, user_id)


@router.websocket("/workspaces/{workspace_id}/channels/{channel_id}/ws")
async def channel_socket(
    websocket: WebSocket,
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    token: str = "",
):
    async with AsyncSession(get_engine()) as session:
        user = await authenticate(session, token)
        if user is None:
            await websocket.close(code=4401)
            return
        user_id = user.id
        try:
            await service._require_member(session, workspace_id, user_id, channel_id)
        except service.ChannelNotFound:
            await websocket.close(code=4404)
            return
        except service.NotMember:
            await websocket.close(code=4403)
            return

    await websocket.accept()
    await manager.connect(channel_id, websocket, user_id)
    last_typing = 0.0
    try:
        while True:
            try:
                event = ClientEvent(**await websocket.receive_json())
            except (ValueError, TypeError, ValidationError):
                await websocket.send_json(
                    {"error": 'Send {"body": "text"} or {"typing": true}'}
                )
                continue

            if event.typing is not None:
                now = time.monotonic()
                if event.typing:
                    if now - last_typing < TYPING_INTERVAL:
                        continue
                    last_typing = now
                await manager.publish(
                    channel_id,
                    {
                        "event": "user.typing",
                        "channel_id": str(channel_id),
                        "user_id": str(user_id),
                        "typing": event.typing,
                    },
                )
                continue

            if event.body is None:
                await websocket.send_json(
                    {"error": 'Send {"body": "text"} or {"typing": true}'}
                )
                continue

            async with AsyncSession(get_engine(), expire_on_commit=False) as session:
                try:
                    message = await service.create_message(
                        session, workspace_id, user_id, channel_id, event.body
                    )
                except (service.ChannelNotFound, service.NotMember):
                    await websocket.close(code=4403)
                    return

            await manager.publish(
                channel_id,
                {
                    "event": "message.created",
                    "message": MessageResponse.model_validate(message).model_dump(
                        mode="json"
                    ),
                },
            )
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        manager.disconnect(channel_id, websocket)