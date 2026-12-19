"""Authentication routes: register, login, current user, and isolated demo workspace."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import User
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UserOut
from app.security import create_access_token, get_current_user, hash_password, verify_password
from app.services.samples import seed_demo_projects_for_user

router = APIRouter(prefix="/api/auth", tags=["auth"])

DEMO_EMAIL = "demo@scopepilot.app"
DEMO_PASSWORD = "ScopePilotDemo2026!"


def _to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        is_demo=user.is_demo,
        created_at=user.created_at,
    )


def _get_or_create_demo_user(db: Session) -> User:
    user = db.query(User).filter(User.email == DEMO_EMAIL).first()
    if not user:
        user = User(
            email=DEMO_EMAIL,
            name="Judge Demo Workspace",
            password_hash=hash_password(DEMO_PASSWORD),
            is_demo=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    seed_demo_projects_for_user(db, user)
    return user


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in.",
        )

    user = User(
        email=payload.email,
        name=payload.name,
        password_hash=hash_password(payload.password),
        is_demo=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email, settings)
    return AuthResponse(access_token=token, user=_to_user_out(user))


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    # Support fixed demo credentials when demo mode is enabled
    if settings.enable_demo_account and payload.email == DEMO_EMAIL and payload.password == DEMO_PASSWORD:
        user = _get_or_create_demo_user(db)
        token = create_access_token(user.id, user.email, settings)
        return AuthResponse(access_token=token, user=_to_user_out(user))

    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    token = create_access_token(user.id, user.email, settings)
    return AuthResponse(access_token=token, user=_to_user_out(user))


@router.post("/demo-session", response_model=AuthResponse)
def demo_session(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    """Create or resume an isolated judge demo account with preloaded sample projects."""
    if not settings.enable_demo_account:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo workspace login is disabled in this environment.",
        )

    user = _get_or_create_demo_user(db)
    token = create_access_token(user.id, user.email, settings)
    return AuthResponse(access_token=token, user=_to_user_out(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return _to_user_out(current_user)
