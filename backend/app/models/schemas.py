from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

RepoLabel = Literal["human", "mixed", "AI-coded"]
JobState = Literal["queued", "processing", "completed", "failed", "timeout"]

class AnalyzeRequest(BaseModel):
    owner: str = Field(..., max_length=120, pattern=r"^[A-Za-z0-9_-]+$")
    repo: str = Field(..., max_length=120, pattern=r"^[A-Za-z0-9_.-]*[A-Za-z0-9_-][A-Za-z0-9_.-]*$")
    branch: str | None = Field(default=None, max_length=180)  # None means the default branch
    force_rescan: bool = False
    client_id: str | None = None

class FileScore(BaseModel):
    path: str
    score: float = Field(..., ge=0, le=1)
    language: str
    size_bytes: int = Field(default=0, ge=0)
    ml_score: float | None = Field(default=None, ge=0, le=1)
    heuristic_score: float | None = Field(default=None, ge=0, le=1)
    confidence: float = Field(default=0, ge=0, le=1)
    ml_confidence: float | None = Field(default=None, ge=0, le=1)
    top_signals: list[str] = Field(default_factory=list)

class AnalysisResult(BaseModel):
    owner: str
    repo: str
    branch: str
    overall_score: float = Field(..., ge=0, le=1)
    label: RepoLabel
    files_analyzed: int
    file_scores: list[FileScore]
    scanned_at: datetime
    model_version: str
    model_type: str = "codebert"
    confidence: float = Field(default=0, ge=0, le=1)
    signal_breakdown: dict[str, float] = Field(default_factory=dict)
    explanation: list[str] = Field(default_factory=list)
    expires_at: datetime
    scanned_commit_sha: str | None = None

class AnalyzeResponse(BaseModel):
    job_id: str
    status: JobState
    result_url: str | None = None
    result: AnalysisResult | None = None

class JobStatus(BaseModel):
    job_id: str
    status: JobState
    progress: int = Field(default=0, ge=0, le=100)
    message: str = ""
    result_url: str | None = None
    result: AnalysisResult | None = None
    error: str | None = None

class HealthResponse(BaseModel):
    status: str
    service: str
    model_version: str
    inference_enabled: bool
