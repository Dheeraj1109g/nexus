from fastapi import FastAPI

from app.modules.health.router import router as health_router


def create_app() -> FastAPI:
    app = FastAPI(title="Nexus API")
    app.include_router(health_router, prefix="/api/v1")
    return app


app = create_app()