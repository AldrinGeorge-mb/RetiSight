"""Pydantic schemas and input validation matching the RetiSight frontend contract."""

import re

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

VALID_ROLES = (
    "Healthcare Worker",
    "Ophthalmologist",
    "Administrator",
)

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    email: str
    password: str = ""
    isDemoQuickLogin: bool = False

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not cleaned:
            raise ValueError("Email is required.")
        return cleaned


class UserOut(BaseModel):
    id: str
    name: str
    full_name: str
    email: str
    role: str
    facility: str
    active: bool
    created_at: str | None = None
    last_login: str | None = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    session_timeout_minutes: int
    user: UserOut


class MeResponse(BaseModel):
    user: UserOut
    remaining_seconds: int
    session_timeout_minutes: int
    settings: dict[str, object]


class CreateUserRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    name: str = Field(validation_alias=AliasChoices("name", "full_name"))
    email: str
    password: str = Field(validation_alias=AliasChoices("password", "temp_password"))
    role: str
    facility: str = ""

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name is required (minimum 2 characters).")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_REGEX.match(cleaned):
            raise ValueError("A valid email address is required.")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value) < 8:
            raise ValueError("Temporary password must be at least 8 characters.")
        return value

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        if value not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(VALID_ROLES)}.")
        return value

    @field_validator("facility")
    @classmethod
    def normalize_facility(cls, value: str) -> str:
        return value.strip()


class UpdateUserRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    name: str | None = Field(default=None, validation_alias=AliasChoices("name", "full_name"))
    role: str | None = None
    facility: str | None = None
    active: bool | None = Field(default=None, validation_alias=AliasChoices("active", "is_active"))

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(VALID_ROLES)}.")
        return value

    @field_validator("facility")
    @classmethod
    def normalize_facility(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip()


class AuditLogOut(BaseModel):
    id: str
    timestamp: str
    user_id: str | None = None
    user_email: str
    user_name: str
    role: str
    action: str
    record_type: str
    record_id: str
    target_id: str
    ip: str
    status: str
    details: str

