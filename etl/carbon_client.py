"""Small wrapper around the existing Java 8 Carbon JDBC bridge.

The bridge JAR is built from the reference implementation in
Data_temp/dataplatform-v4.1.1-linux-x64 and is supplied in the offline release.
The target server supplies the vendor Fiber client, fiber.xml and authentication
environment; no Carbon credentials are embedded in this module.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import tempfile
from typing import Any


MARKER = "@@CARBON_JDBC@@"
SAFE_IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_.]*$")
READ_ONLY_START = re.compile(r"^\s*(SELECT|SHOW|DESCRIBE|DESC|EXPLAIN|USE|WITH)\b", re.I)
WRITE_KEYWORD = re.compile(
    r"\b(INSERT|UPDATE|DELETE|MERGE|UPSERT|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|CALL|EXEC|EXECUTE)\b",
    re.I,
)
SQL_LITERAL = re.compile(r"'(?:''|[^'])*'|\"(?:\"\"|[^\"])*\"|`(?:``|[^`])*`", re.S)
SQL_BLOCK_COMMENT = re.compile(r"/\*.*?\*/", re.S)
SQL_LINE_COMMENT = re.compile(r"--[^\r\n]*")


class CarbonQueryError(RuntimeError):
    pass


def validate_identifier(value: str) -> str:
    if not SAFE_IDENTIFIER.fullmatch(value):
        raise ValueError(f"非法 Carbon 表名: {value!r}")
    return value


def validate_read_only_sql(sql: str) -> None:
    """Allow one read-only Carbon statement, including a SELECT CTE."""

    cleaned = SQL_LITERAL.sub(" ", sql)
    cleaned = SQL_BLOCK_COMMENT.sub(" ", cleaned)
    cleaned = SQL_LINE_COMMENT.sub(" ", cleaned)
    statement = cleaned.strip()
    if not READ_ONLY_START.match(statement):
        raise ValueError("ETL Carbon 查询只允许只读 SELECT/SHOW/DESCRIBE/EXPLAIN/USE/WITH")
    if statement.endswith(";"):
        statement = statement[:-1].rstrip()
    if ";" in statement or WRITE_KEYWORD.search(statement):
        raise ValueError("ETL Carbon 查询只允许单条只读语句")
    if re.match(r"^\s*WITH\b", statement, re.I) and not re.search(r"\bSELECT\b", statement, re.I):
        raise ValueError("ETL Carbon WITH 查询必须以 SELECT 读取数据")


class CarbonJdbcClient:
    def __init__(self, config: dict[str, Any], state_dir: Path):
        self.config = config
        self.state_dir = state_dir
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.fiber_config = Path(config.get("fiber_config", "/opt/client/Fiber/conf/fiber.xml"))
        self.fiber_home = Path(config.get("fiber_home", str(self.fiber_config.parent.parent)))
        self.bridge_jar = Path(config["bridge_jar"])
        self.java_bin = Path(config.get("java_bin", "java"))
        self.connection_name = str(config.get("connection_name", "QueueXDRShare"))
        self.env_script = Path(config.get("env_script", "/opt/client/bigdata_env"))
        self.timeout = int(config.get("query_timeout_seconds", 600))
        self.max_rows = int(config.get("max_rows", 100000))

    def validate_local_client(self) -> None:
        for path, label in (
            (self.fiber_config, "fiber.xml"),
            (self.bridge_jar, "Carbon JDBC bridge"),
        ):
            if not path.is_file():
                raise CarbonQueryError(f"缺少 {label}: {path}")
        if os.path.isabs(str(self.java_bin)):
            if not self.java_bin.is_file():
                raise CarbonQueryError(f"找不到 Java: {self.java_bin}")
        elif not shutil_which(str(self.java_bin)):
            raise CarbonQueryError(f"找不到 Java: {self.java_bin}")
        if not self.fiber_home.joinpath("lib").is_dir():
            raise CarbonQueryError(f"缺少 Fiber lib: {self.fiber_home / 'lib'}")

    def query_rows(self, sql: str, max_rows: int | None = None) -> list[dict[str, str | None]]:
        validate_read_only_sql(sql)
        self.validate_local_client()
        limit = int(max_rows or self.max_rows)
        if limit < 1:
            raise ValueError("Carbon max_rows 必须大于 0")
        with tempfile.TemporaryDirectory(prefix="carbon-query-", dir=str(self.state_dir)) as work:
            sql_file = Path(work) / "query.sql"
            sql_file.write_text(sql, encoding="utf-8")
            command = [
                str(self.java_bin),
                "-Xms16m",
                "-Xmx256m",
                "-Dfile.encoding=UTF-8",
                "-cp",
                self._classpath(),
                "CarbonJdbcRunner",
                str(self.fiber_config),
                self.connection_name,
                "rows",
                str(self.timeout),
                str(limit + 1),
                str(sql_file),
            ]
            if self.env_script.is_file():
                shell_command = f"source {shlex.quote(str(self.env_script))} >/dev/null 2>&1; exec {shlex.join(command)}"
                command = ["bash", "-c", shell_command]
            try:
                result = subprocess.run(
                    command,
                    cwd=str(self.state_dir),
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=self.timeout + 30,
                    check=False,
                )
            except subprocess.TimeoutExpired as exc:
                raise CarbonQueryError(f"Carbon 查询超时（{self.timeout}s）") from exc
        rows, error_message, complete_count = self._parse(result.stdout)
        if result.returncode != 0 or error_message:
            detail = error_message or self._redact(result.stderr.strip()) or f"exit={result.returncode}"
            raise CarbonQueryError(detail)
        if complete_count is not None and complete_count > limit:
            raise CarbonQueryError(f"Carbon 查询结果超过上限 {limit}")
        return rows

    def _classpath(self) -> str:
        jars = sorted(self.fiber_home.joinpath("lib").glob("*.jar"))
        return os.pathsep.join([str(self.bridge_jar), str(self.fiber_config.parent), *(str(path) for path in jars)])

    @staticmethod
    def _parse(stdout: str) -> tuple[list[dict[str, str | None]], str | None, int | None]:
        columns: list[str] = []
        rows: list[dict[str, str | None]] = []
        error: str | None = None
        complete_count: int | None = None
        for line in stdout.splitlines():
            if not line.startswith(MARKER):
                continue
            try:
                event = json.loads(line[len(MARKER):])
            except json.JSONDecodeError:
                continue
            kind = event.get("event")
            if kind == "columns":
                columns = [str(value) for value in event.get("values", [])]
            elif kind == "row":
                values = event.get("values", [])
                rows.append({name: (None if value is None else str(value)) for name, value in zip(columns, values)})
            elif kind == "error":
                error = str(event.get("message") or "Carbon JDBC error")
            elif kind == "complete":
                complete_count = int(event["row_count"])
        return rows, error, complete_count

    @staticmethod
    def _redact(value: str) -> str:
        sensitive_keys = ("password", "passwd", "pwd", "secret", "token", "keytab", "principal")
        redacted_lines: list[str] = []
        for line in value.splitlines():
            lowered = line.casefold()
            for key in sensitive_keys:
                key_index = lowered.find(key)
                if key_index < 0:
                    continue
                separator_index = -1
                for index in range(key_index + len(key), len(line)):
                    if line[index] in "=:":
                        separator_index = index
                        break
                    if not line[index].isspace():
                        break
                if separator_index >= 0:
                    line = line[:separator_index + 1] + "<redacted>"
                    break
            redacted_lines.append(line)
        return "\n".join(redacted_lines)


def shutil_which(command: str) -> str | None:
    """Small local which helper to keep the module importable on old systems."""

    for directory in os.environ.get("PATH", "").split(os.pathsep):
        candidate = Path(directory) / command
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return None
