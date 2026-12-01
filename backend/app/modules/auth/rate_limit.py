import hashlib

from fastapi import HTTPException, Request
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.redis import get_redis
from app.modules.auth.schemas import LoginRequest


async def limit_login(data: LoginRequest, request: Request) -> None:
    settings = get_settings()
    ip = request.client.host if request.client else "unknown"
    digest = hashlib.sha256(data.email.lower().encode()).hexdigest()
    key = f"login:{ip}:{digest}"
    try:
        async with get_redis().pipeline(transaction=True) as pipe:
            pipe.incr(key)
            pipe.expire(key, settings.login_window_seconds, nx=True)
            pipe.ttl(key)
            count, _, ttl = await pipe.execute()
    except RedisError:
        raise HTTPException(503, "Login temporarily unavailable")
    if count > settings.login_limit:
        raise HTTPException(429, "Too many login attempts", {"Retry-After": str(ttl)})