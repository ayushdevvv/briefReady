from contextvars import ContextVar
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from .config import settings

_current_guest_id: ContextVar[str | None] = ContextVar("briefready_guest_id", default=None)
_current_account_id: ContextVar[str | None] = ContextVar("briefready_account_id", default=None)


def set_current_guest_id(value: str):
    return _current_guest_id.set(value)


def reset_current_guest_id(token):
    _current_guest_id.reset(token)


def set_current_account_id(value: str):
    return _current_account_id.set(value)


def reset_current_account_id(token):
    _current_account_id.reset(token)


def get_current_guest_id() -> str:
    value = _current_guest_id.get()
    if not value:
        raise RuntimeError("Guest workspace context is missing")
    return value


def get_current_account_id() -> str | None:
    return _current_account_id.get()


def get_current_owner() -> tuple[str, str]:
    account_id = _current_account_id.get()
    if account_id:
        return "account", account_id
    guest_id = _current_guest_id.get()
    if guest_id:
        return "guest", guest_id
    raise RuntimeError("Workspace owner context is missing")

connect_args = {"check_same_thread": False} if settings.sqlalchemy_database_url.startswith("sqlite") else {}
engine = create_engine(settings.sqlalchemy_database_url, connect_args=connect_args, pool_pre_ping=True, pool_recycle=300)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
