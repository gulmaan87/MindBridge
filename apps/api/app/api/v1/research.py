"""Research De-identification & CSV Export API Routes."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.domains.research.service import ResearchExportService
from app.models.user import User
from app.schemas.research import (
    ResearchDatasetExportResponse,
    ResearchDatasetName,
    ResearchDatasetsResponse,
)

router = APIRouter(prefix="/research", tags=["research"])


@router.get("/datasets", response_model=ResearchDatasetsResponse)
async def list_research_datasets(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> ResearchDatasetsResponse:
    """List available de-identified datasets and live consented participant counts."""
    payload = await ResearchExportService.list_datasets(db, actor=current_user)
    return ResearchDatasetsResponse.model_validate(payload)


@router.get(
    "/export/{dataset}",
    response_model=ResearchDatasetExportResponse,
)
async def export_research_dataset(
    dataset: ResearchDatasetName,
    format: Literal["json", "csv"] = Query(default="json"),
    limit: int = Query(default=500, ge=1, le=5000),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> ResearchDatasetExportResponse | Response:
    """Export a pseudonymized dataset as JSON preview or downloadable CSV."""
    payload = await ResearchExportService.export_dataset(
        db,
        actor=current_user,
        dataset=dataset,
        limit=limit,
    )
    if format == "csv":
        csv_body = ResearchExportService.to_csv(payload["columns"], payload["rows"])
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="mindbridge-{dataset}-deidentified.csv"',
                "X-Content-Type-Options": "nosniff",
            },
        )
    return ResearchDatasetExportResponse.model_validate(payload)
