"""Pydantic schemas for de-identified Research Dataset Export endpoints (ADR-016)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel

ResearchDatasetName = Literal["trials", "sessions", "adaptive_decisions", "ai_safety"]


class ResearchDatasetDescriptor(BaseModel):
    """Metadata describing an available de-identified research dataset."""

    dataset: ResearchDatasetName
    description: str
    columns: list[str]
    record_count: int


class ResearchDatasetsResponse(BaseModel):
    """Catalog of exportable datasets with live consented participant counts."""

    consented_participant_count: int
    anonymization_scheme: str = "HMAC-SHA256-v1"
    datasets: list[ResearchDatasetDescriptor]


class ResearchDatasetExportResponse(BaseModel):
    """De-identified JSON export payload for researcher preview or analysis."""

    dataset: ResearchDatasetName
    consented_participant_count: int
    record_count: int
    anonymization_scheme: str = "HMAC-SHA256-v1"
    columns: list[str]
    rows: list[dict[str, Any]]
