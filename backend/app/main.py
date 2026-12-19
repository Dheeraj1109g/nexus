from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.modules.auth.router import router as auth_router
from app.modules.health.router import router as health_router
from app.modules.messaging.files_router import router as files_router
from app.modules.messaging.messages_router import router as messages_router
from app.modules.messaging.pins_router import router as pins_router
from app.modules.messaging.reactions_router import router as reactions_router
from app.modules.messaging.realtime import manager
from app.modules.messaging.router import router as channels_router
from app.modules.messaging.search_router import router as search_router
from app.modules.messaging.ws_router import router as ws_router
from app.modules.tasks.comments_router import router as comments_router
from app.modules.tasks.router import router as projects_router
from app.modules.tasks.tasks_router import router as tasks_router
from app.modules.workspaces.members_router import router as members_router
from app.modules.workspaces.router import router as workspaces_router
from app.modules.docs.router import router as docs_router
from app.modules.docs.ws_router import router as docs_ws_router
from app.modules.ai.router import global_router as ai_global_router, router as ai_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    await manager.start(get_settings().redis_url)
    yield
    await manager.stop()


def create_app() -> FastAPI:
    app = FastAPI(title="Nexus API", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "https://nexus-1-i4ab.onrender.com"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for router in (
        health_router,
        auth_router,
        workspaces_router,
        members_router,
        projects_router,
        tasks_router,
        comments_router,
        channels_router,
        messages_router,
        files_router,
        ws_router,
        reactions_router,
        search_router,
        pins_router,
        docs_router,
        docs_ws_router,
        ai_router,
        ai_global_router
    ):
        app.include_router(router, prefix="/api/v1")
    return app


app = create_app()