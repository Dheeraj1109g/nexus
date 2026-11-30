from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.database import get_engine
from app.modules.health.router import router as health_router
from app.modules.auth.router import router as auth_router
from app.modules.workspaces.router import router as workspaces_router
from app.modules.workspaces.members_router import router as members_router
@asynccontextmanager
async def lifespan(app: FastAPI):
    yield  # the app serves requests here
    await get_engine().dispose()
    await get_redis().aclose()

def create_app() -> FastAPI:
    app = FastAPI(title="Nexus API", lifespan=lifespan)
    app.include_router(health_router, prefix="/api/v1")
    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(workspaces_router, prefix="/api/v1")
    app.include_router(members_router, prefix="/api/v1")
    return app

    

app = create_app() 