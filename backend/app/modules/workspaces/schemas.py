import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.modules.workspaces.models import Role


class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=100)


class WorkspaceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    role: Role


class InviteResponse(BaseModel):
    token: str
    expires_at: datetime


class JoinRequest(BaseModel):
    token: str = Field(min_length=1, max_length=100)


class RoleUpdate(BaseModel):
    role: Literal["admin", "member"]


class MemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: uuid.UUID
    display_name: str
    role: Role