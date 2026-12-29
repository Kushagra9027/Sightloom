
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class DatasetResponse(BaseModel):
    id: int
    name: str
    original_filename: str
    file_type: str
    size_bytes: int
    row_count: int | None
    column_count: int | None
    columns: list | None
    workspace_id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
