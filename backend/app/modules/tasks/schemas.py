import uuid

from pydantic import BaseModel, ConfigDict, Field
from datetime import datetime

from pydantic import AwareDatetime

from app.modules.tasks.models import Priority, Status


class ProjectCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=100)


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    
class TaskCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=200)
    assignee_id: uuid.UUID | None = None
    priority: Priority = Priority.MEDIUM
    due_at: AwareDatetime | None = None


class TaskUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    # may be omitted, but an explicit null is rejected
    title: str = Field(None, min_length=1, max_length=200)
    status: Status = None
    priority: Priority = None
    # null clears these
    assignee_id: uuid.UUID | None = None
    due_at: AwareDatetime | None = None


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    creator_id: uuid.UUID
    assignee_id: uuid.UUID | None
    title: str
    status: Status
    priority: Priority
    due_at: datetime | None
    created_at: datetime    
    
class CommentCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    body: str = Field(min_length=1, max_length=5000)


class CommentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    author_id: uuid.UUID
    body: str
    created_at: datetime    