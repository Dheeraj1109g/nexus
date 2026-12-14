import secrets

from google.auth.transport import requests as g_requests
from google.oauth2 import id_token
from pydantic import BaseModel
from sqlalchemy import select
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession



from app.core.config import get_settings
from app.core.database import get_session
from app.core.security import create_access_token
from app.modules.auth import service, tokens
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.auth.rate_limit import limit_login
from app.modules.auth.schemas import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE_PATH = "/api/v1/auth"


def set_refresh_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        "refresh_token", token,
        max_age=settings.refresh_token_days * 86400,
        path=COOKIE_PATH, httponly=True,
        secure=settings.cookie_secure, samesite="strict",
    )


@router.post("/register", response_model=UserResponse, status_code=201)
async def register(data: RegisterRequest, session: AsyncSession = Depends(get_session)):
    try:
        return await service.register_user(session, data)
    except service.EmailAlreadyRegistered:
        raise HTTPException(409, "Email already registered")


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(limit_login)])
async def login(
    data: LoginRequest,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    try:
        user = await service.authenticate_user(session, data)
    except service.InvalidCredentials:
        raise HTTPException(401, "Invalid email or password")
    refresh_token = tokens.add_refresh_token(session, user.id)
    await session.commit()
    set_refresh_cookie(response, refresh_token)
    return TokenResponse(access_token=create_access_token(user.id))


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    session: AsyncSession = Depends(get_session),
):
    user_id = None
    if refresh_token:
        user_id = await tokens.revoke_token(session, refresh_token)
    if user_id is None:
        raise HTTPException(401, "Invalid refresh token")
    new_token = tokens.add_refresh_token(session, user_id)
    await session.commit()  # revoke and replace together
    set_refresh_cookie(response, new_token)
    return TokenResponse(access_token=create_access_token(user_id))


@router.post("/logout", status_code=204)
async def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    session: AsyncSession = Depends(get_session),
):
    if refresh_token:
        await tokens.revoke_token(session, refresh_token)
        await session.commit()
    response.delete_cookie("refresh_token", path=COOKIE_PATH)


@router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(get_current_user)):
    return user



class GoogleLoginRequest(BaseModel):
    credential: str


@router.post("/google", response_model=TokenResponse)
async def google_login(
    data: GoogleLoginRequest,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    try:
        info = id_token.verify_oauth2_token(
            data.credential, g_requests.Request(), settings.google_client_id
        )
    except ValueError:
        raise HTTPException(401, "Invalid Google token")
    if not info.get("email_verified"):
        raise HTTPException(401, "Google email not verified")

    email = info["email"].lower()
    user = (
        await session.execute(select(User).where(User.email == email))
    ).scalar_one_or_none()
    if user is None:
        user = await service.register_user(
            session,
            RegisterRequest(
                email=email,
                password=secrets.token_urlsafe(32),
                display_name=info.get("name") or email.split("@")[0],
            ),
        )

    refresh_token = tokens.add_refresh_token(session, user.id)
    await session.commit()
    set_refresh_cookie(response, refresh_token)
    return TokenResponse(access_token=create_access_token(user.id))