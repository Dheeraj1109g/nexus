import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.docs.models import Document
from app.modules.workspaces.models import Role, WorkspaceMember


class NotMember(Exception):
    pass


class DocNotFound(Exception):
    pass


class NotAllowed(Exception):
    pass


async def _member_role(session: AsyncSession, workspace_id: uuid.UUID, user_id: uuid.UUID) -> str:
    role = await session.scalar(
        select(WorkspaceMember.role).where(
            WorkspaceMember.workspace_id == workspace_id,
            WorkspaceMember.user_id == user_id,
        )
    )
    if role is None:
        raise NotMember
    return role


async def _get(
    session: AsyncSession, workspace_id: uuid.UUID, doc_id: uuid.UUID, lock: bool = False
) -> Document:
    query = select(Document).where(
        Document.id == doc_id, Document.workspace_id == workspace_id
    )
    if lock:
        query = query.with_for_update()
    doc = await session.scalar(query)
    if doc is None:
        raise DocNotFound
    return doc


async def create_document(session, workspace_id, user_id, title, content):
    await _member_role(session, workspace_id, user_id)
    doc = Document(
        workspace_id=workspace_id, created_by=user_id, title=title, content=content
    )
    session.add(doc)
    await session.commit()
    await session.refresh(doc)
    return doc


async def list_documents(session, workspace_id, user_id):
    await _member_role(session, workspace_id, user_id)
    result = await session.scalars(
        select(Document)
        .where(Document.workspace_id == workspace_id)
        .order_by(Document.updated_at.desc())
    )
    return list(result)


async def get_document(session, workspace_id, user_id, doc_id):
    await _member_role(session, workspace_id, user_id)
    return await _get(session, workspace_id, doc_id)


async def update_document(
    session, workspace_id, user_id, doc_id, fields: dict, base_version: int | None = None
):
    await _member_role(session, workspace_id, user_id)
    doc = await _get(session, workspace_id, doc_id, lock=True)
    if base_version is not None and doc.version != base_version:
        raise VersionConflict
    if not fields:
        return doc
    for key, value in fields.items():
        setattr(doc, key, value)
    doc.version += 1
    await session.commit()
    await session.refresh(doc)
    return doc

async def delete_document(session, workspace_id, user_id, doc_id):
    role = await _member_role(session, workspace_id, user_id)
    doc = await _get(session, workspace_id, doc_id)
    if doc.created_by != user_id and role not in (Role.OWNER, Role.ADMIN):
        raise NotAllowed
    await session.delete(doc)
    await session.commit()
    
    
class VersionConflict(Exception):
    pass