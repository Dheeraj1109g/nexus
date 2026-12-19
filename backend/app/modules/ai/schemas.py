import uuid
from typing import Literal

from pydantic import BaseModel, Field


class AskTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=2000)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    history: list[AskTurn] = Field(default_factory=list, max_length=10)


class Source(BaseModel):
    document_id: uuid.UUID
    title: str


class AskResponse(BaseModel):
    answer: str
    sources: list[Source]


class UniversalSource(BaseModel):
    kind: Literal["note", "project", "workspace"]
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    subtitle: str | None = None


class AskAllResponse(BaseModel):
    answer: str
    sources: list[UniversalSource]


class SemanticHit(BaseModel):
    document_id: uuid.UUID
    title: str
    snippet: str
    score: float


class SemanticSearchResponse(BaseModel):
    results: list[SemanticHit]


class ReindexResponse(BaseModel):
    indexed_documents: int
    total_chunks: int
    skipped_documents: int


class IndexStatusResponse(BaseModel):
    total_documents: int
    indexed_documents: int
    total_chunks: int
