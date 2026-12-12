import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.modules.docs import service
from app.modules.messaging.realtime import manager
from app.modules.messaging.ws_router import authenticate

router = APIRouter(tags=["docs-realtime"])


@router.websocket("/workspaces/{workspace_id}/docs/{doc_id}/ws")
async def doc_socket(
    websocket: WebSocket,
    workspace_id: uuid.UUID,
    doc_id: uuid.UUID,
    token: str = "",
):
    await websocket.accept()  # accept first, so the browser receives our close codes
    async with AsyncSession(get_engine()) as session:
        user = await authenticate(session, token)
        if user is None:
            await websocket.close(code=4401)
            return
        user_id = user.id
        try:
            await service.get_document(session, workspace_id, user_id, doc_id)
        except service.NotMember:
            await websocket.close(code=4403)
            return
        except service.DocNotFound:
            await websocket.close(code=4404)
            return

    await manager.connect(doc_id, websocket, user_id)
    try:
        while True:
            await websocket.receive_text()  # read-only socket: edits go through PATCH
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        manager.disconnect(doc_id, websocket)