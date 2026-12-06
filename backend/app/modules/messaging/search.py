from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.messaging.models import Channel, ChannelMember, Message


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def search_messages(
    session: AsyncSession, workspace_id, user_id, q: str, limit: int
):
    query = (
        select(Message)
        .join(Channel, Channel.id == Message.channel_id)
        .join(
            ChannelMember,
            and_(
                ChannelMember.channel_id == Message.channel_id,
                ChannelMember.user_id == user_id,
            ),
        )
        .where(
            Channel.workspace_id == workspace_id,
            Message.deleted_at.is_(None),
            Message.body.ilike(f"%{_escape(q)}%", escape="\\"),
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(limit)
    )
    return (await session.scalars(query)).all()