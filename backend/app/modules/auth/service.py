import asyncio

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.core.security import DUMMY_HASH, password_hasher
from app.modules.auth.models import User
from app.modules.auth.schemas import LoginRequest, RegisterRequest

class EmailAlreadyRegistered(Exception):
    pass


async def register_user(session: AsyncSession, data: RegisterRequest) -> User:
    password_hash = await asyncio.to_thread(password_hasher.hash, data.password)
    user = User(
        email=data.email.lower(),
        password_hash=password_hash,
        display_name=data.display_name,
    )
    session.add(user)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise EmailAlreadyRegistered
    return user

class InvalidCredentials(Exception):
    pass


async def authenticate_user(session: AsyncSession, data: LoginRequest) -> User:
    user = await session.scalar(select(User).where(User.email == data.email.lower()))
    # verify even for unknown emails, so response time doesn't reveal them
    stored = user.password_hash if user else DUMMY_HASH
    valid = await asyncio.to_thread(password_hasher.verify, data.password, stored)
    if user is None or not valid:
        raise InvalidCredentials
    return user