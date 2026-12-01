import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.tasks.models import Task, TaskComment
from app.modules.tasks.router import require_member
from app.modules.tasks.schemas import CommentCreate, CommentResponse
from app.modules.tasks.tasks_router import require_project


async def require_task(
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> None:
    task = await session.get(Task, task_id)
    if task is None or task.project_id != project_id:
        raise HTTPException(404, "Task not found")


router = APIRouter(
    prefix="/workspaces/{workspace_id}/projects/{project_id}/tasks/{task_id}/comments",
    tags=["comments"],
    dependencies=[Depends(require_member), Depends(require_project), Depends(require_task)],
)


@router.post("", response_model=CommentResponse, status_code=201)
async def create(
    task_id: uuid.UUID,
    data: CommentCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    comment = TaskComment(task_id=task_id, author_id=user.id, body=data.body)
    session.add(comment)
    await session.commit()
    return comment


@router.get("", response_model=list[CommentResponse])
async def list_all(
    task_id: uuid.UUID,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    query = (
        select(TaskComment)
        .where(TaskComment.task_id == task_id)
        .order_by(TaskComment.created_at, TaskComment.id)
        .limit(limit)
        .offset(offset)
    )
    return (await session.scalars(query)).all()