import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.tasks.models import Priority, Project, Status, Task
from app.modules.tasks.router import require_member
from app.modules.tasks.schemas import TaskCreate, TaskResponse, TaskUpdate
from app.modules.workspaces.models import WorkspaceMember


async def require_project(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> None:
    project = await session.get(Project, project_id)
    if project is None or project.workspace_id != workspace_id:
        raise HTTPException(404, "Project not found")


async def check_assignee(session: AsyncSession, workspace_id: uuid.UUID, user_id: uuid.UUID):
    member = await session.get(
        WorkspaceMember, (workspace_id, user_id), with_for_update={"read": True}
    )
    if member is None:
        raise HTTPException(422, "Assignee must be a workspace member")


router = APIRouter(
    prefix="/workspaces/{workspace_id}/projects/{project_id}/tasks",
    tags=["tasks"],
    dependencies=[Depends(require_member), Depends(require_project)],
)


@router.post("", response_model=TaskResponse, status_code=201)
async def create(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    data: TaskCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    if data.assignee_id:
        await check_assignee(session, workspace_id, data.assignee_id)
    task = Task(project_id=project_id, creator_id=user.id, **data.model_dump())
    session.add(task)
    await session.commit()
    return task


@router.get("", response_model=list[TaskResponse])
async def list_all(
    project_id: uuid.UUID,
    status: Status | None = None,
    priority: Priority | None = None,
    assignee_id: uuid.UUID | None = None,
    q: str | None = Query(None, max_length=100),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    query = select(Task).where(Task.project_id == project_id)
    if status:
        query = query.where(Task.status == status)
    if priority:
        query = query.where(Task.priority == priority)
    if assignee_id:
        query = query.where(Task.assignee_id == assignee_id)
    if q:
        query = query.where(Task.title.icontains(q, autoescape=True))
    query = query.order_by(Task.created_at, Task.id).limit(limit).offset(offset)
    return (await session.scalars(query)).all()


@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    data: TaskUpdate,
    session: AsyncSession = Depends(get_session),
):
    task = await session.get(Task, task_id)
    if task is None or task.project_id != project_id:
        raise HTTPException(404, "Task not found")
    changes = data.model_dump(exclude_unset=True)
    if changes.get("assignee_id"):
        await check_assignee(session, workspace_id, changes["assignee_id"])
    for field, value in changes.items():
        setattr(task, field, value)
    await session.commit()
    return task