"""Staff analytics endpoints: results, CSV export, statistics."""

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from pymongo.database import Database

from app.api.deps import get_client_ip, get_db, require_roles
from app.models.user import UserPublic, UserRole
from app.services import analytics_service
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/api/v1/admin/competitions/{competition_id}", tags=["analytics"])
staff_only = require_roles(UserRole.ADMIN, UserRole.ORGANIZER)


@router.get("/results")
def read_results(competition_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    return analytics_service.results(db, competition_id=competition_id)


@router.get("/results.csv")
def export_results(competition_id: str, request: Request, staff: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    body = analytics_service.results_csv(db, competition_id=competition_id)
    record_audit_event(
        db, action="RESULTS_EXPORTED", actor_id=staff.id, actor_role=staff.role.value,
        target_type="competition", target_id=competition_id, ip_address=get_client_ip(request),
    )
    return Response(
        content=body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="nexcode-results-{competition_id}.csv"'},
    )


@router.get("/stats")
def read_stats(competition_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    return analytics_service.statistics(db, competition_id=competition_id)
