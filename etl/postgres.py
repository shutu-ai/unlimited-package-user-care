"""PostgreSQL connection and bounded bulk-write helpers."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Iterable, Sequence


def connect(config: dict[str, Any]):
    import psycopg2

    connection = psycopg2.connect(
        host=config["host"],
        port=int(config.get("port", 5432)),
        user=config["user"],
        password=config.get("password", ""),
        dbname=config["database"],
        connect_timeout=int(config.get("connect_timeout_seconds", 10)),
        sslmode=config.get("sslmode", "prefer"),
        application_name=config.get("application_name", "unlimited-fup-carbon-sync"),
    )
    with connection.cursor() as cursor:
        cursor.execute("select set_config('statement_timeout', %s, false)", [str(int(config.get("statement_timeout_ms", 300000)))])
    return connection


def execute_values(cursor, statement: str, rows: Sequence[Sequence[Any]], page_size: int = 500) -> None:
    if not rows:
        return
    from psycopg2.extras import execute_values as _execute_values

    _execute_values(cursor, statement, rows, page_size=page_size)


def read_schema(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def ensure_schema(connection, path: Path) -> None:
    with connection:
        with connection.cursor() as cursor:
            cursor.execute(read_schema(path))



