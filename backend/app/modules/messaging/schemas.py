import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ChannelCreate(BaseModel):
    name: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,49}$")
    is_private: bool = False


class ChannelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    is_private: bool
    topic: str | None = None
    is_member: bool


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)

    model_config = ConfigDict(str_strip_whitespace=True)


class FileInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    filename: str
    size: int


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    channel_id: uuid.UUID
    user_id: uuid.UUID
    body: str
    created_at: datetime
    edited_at: datetime | None = None
    file: FileInfo | None = None


class MemberAdd(BaseModel):
    user_id: uuid.UUID


class MemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    display_name: str
    role: str


class RoleChange(BaseModel):
    role: Literal["admin", "member"]


class ClientEvent(BaseModel):
    body: str | None = Field(default=None, min_length=1, max_length=4000)
    typing: bool | None = None

    model_config = ConfigDict(str_strip_whitespace=True)


class ReadResponse(BaseModel):
    last_read_at: datetime


class UnreadResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    channel_id: uuid.UUID
    unread: int
    
    
class ReactionAdd(BaseModel):
    emoji: str = Field(min_length=1, max_length=32)

    model_config = ConfigDict(str_strip_whitespace=True)


class ReactionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    emoji: str
    count: int
    mine: bool    
    
class MessageWithReactions(MessageResponse):
    reactions: list[ReactionSummary] = []  
    
class ChannelUpdate(BaseModel):
    name: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9-]{0,49}$")
    topic: str | None = Field(default=None, max_length=250)

    model_config = ConfigDict(str_strip_whitespace=True)     