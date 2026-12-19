import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai.indexer import reindex_in_background
from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.docs import service
from app.modules.docs.schemas import (
    DocumentCreate,
    DocumentResponse,
    DocumentSummary,
    DocumentUpdate,
)
from app.modules.tasks.router import require_member
from app.modules.messaging.realtime import manager
router = APIRouter(
    prefix="/workspaces/{workspace_id}/docs",
    tags=["docs"],
    dependencies=[Depends(require_member)],
)

_ERRORS = (service.NotMember, service.DocNotFound, service.NotAllowed)


def _http_error(exc: Exception) -> HTTPException:
    if isinstance(exc, service.DocNotFound):
        return HTTPException(404, "Document not found")
    if isinstance(exc, service.NotAllowed):
        return HTTPException(403, "Only the author or an admin can delete this")
    return HTTPException(403, "Not a member of this workspace")


@router.post("", response_model=DocumentResponse, status_code=201)
async def create(
    workspace_id: uuid.UUID,
    data: DocumentCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        doc = await service.create_document(
            session, workspace_id, user.id, data.title, data.content
        )
    except _ERRORS as exc:
        raise _http_error(exc)
    if doc.content:
        background_tasks.add_task(reindex_in_background, doc.id)
    return doc


@router.get("", response_model=list[DocumentSummary])
async def list_all(
    workspace_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await service.list_documents(session, workspace_id, user.id)
    except _ERRORS as exc:
        raise _http_error(exc)


@router.get("/{doc_id}", response_model=DocumentResponse)
async def get_one(
    workspace_id: uuid.UUID,
    doc_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await service.get_document(session, workspace_id, user.id, doc_id)
    except _ERRORS as exc:
        raise _http_error(exc)


@router.patch("/{doc_id}", response_model=DocumentResponse)
async def update_one(
    workspace_id: uuid.UUID,
    doc_id: uuid.UUID,
    data: DocumentUpdate,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        doc = await service.update_document(
            session,
            workspace_id,
            user.id,
            doc_id,
            data.model_dump(exclude_unset=True, exclude={"base_version"}),
            data.base_version,
        )
    except service.VersionConflict:
        raise HTTPException(409, "Someone else changed this document. Reload it.")
    except _ERRORS as exc:
        raise _http_error(exc)
    await manager.publish(
        doc_id,
        {
            "event": "doc.updated",
            "by": str(user.id),
            "doc": DocumentResponse.model_validate(doc).model_dump(mode="json"),
        },
    )
    if "content" in data.model_fields_set:
        background_tasks.add_task(reindex_in_background, doc.id)
    return doc

@router.delete("/{doc_id}", status_code=204)
async def delete_one(
    workspace_id: uuid.UUID,
    doc_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        await service.delete_document(session, workspace_id, user.id, doc_id)
        await manager.publish(doc_id, {"event": "doc.deleted", "doc_id": str(doc_id)})
    except _ERRORS as exc:
        raise _http_error(exc)
    return Response(status_code=204)