"""Identify a Gemini host from an Antigravity Desktop MCP tools/call.

An MCP server process may serve several chats. Only the *calling*
conversation ID in the per-call metadata can select a conversation. The
root ID alone would turn a subagent into its parent. Cross-check the same
Desktop index and typed step headers used by AntigravitySource.swift.
No transcript, prompt, tool arguments, or hook is needed.
"""

import contextlib
import json
from pathlib import Path
import sqlite3
import time
from urllib.parse import unquote, urlsplit
import uuid


ROOT = Path.home() / '.gemini' / 'antigravity'
PREFIX = 'antigravity.google/'
DENIED = '仅限已启用项目中正在工作的 Antigravity 主员工。子员工、受邀任务或身份不明时不能发起讨论。'


@contextlib.contextmanager
def _reader(path):
    # Match the native reader. Never follow database or sidecar symlinks,
    # recover journals, or create SQLite sidecars in a closed app profile.
    wal, shm, journal = [Path(str(path) + suffix) for suffix in ('-wal', '-shm', '-journal')]
    if (path.resolve(strict=True) != path or not path.is_file() or journal.exists()
            or any(side.is_symlink() for side in (wal, shm, journal))):
        raise RuntimeError(DENIED)
    live = wal.exists()
    if live and not (wal.is_file() and shm.is_file()):
        raise RuntimeError(DENIED)
    uri = path.as_uri() + ('?mode=ro' if live else '?mode=ro&immutable=1')
    with contextlib.closing(sqlite3.connect(uri, uri=True, timeout=0.2)) as db:
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        yield db
        if journal.exists() or (not live and wal.exists()):
            raise RuntimeError(DENIED)


def _in_project(raw, project):
    workspaces = json.loads(raw)
    if not isinstance(workspaces, list) or not workspaces or not isinstance(workspaces[0], str):
        return False
    uri = urlsplit(workspaces[0])
    if (uri.scheme != 'file' or uri.netloc not in ('', 'localhost') or uri.query
            or uri.fragment or not uri.path.startswith('/')):
        return False
    folder = Path(unquote(uri.path, errors='strict'))
    return project.is_absolute() and project.is_dir() and folder.samefile(project)


def _created(raw):
    # Only the Timestamp prefix, never the step's planner/tool payload.
    if not isinstance(raw, bytes) or len(raw) < 8 or raw[0] != 10 or raw[2] != 8:
        return None
    index = 3
    def number():
        nonlocal index
        value = 0
        for shift in range(0, 35, 7):
            if index >= len(raw):
                return None
            byte = raw[index]
            index += 1
            value |= (byte & 127) << shift
            if byte < 128:
                return value
        return None
    seconds = number()
    if seconds is None or not 1_500_000_000 < seconds < 5_000_000_000:
        return None
    value = float(seconds)
    if index < len(raw) and raw[index] == 16:
        index += 1
        nanos = number()
        if nanos is not None and nanos < 1_000_000_000:
            value += nanos / 1e9
    return value


def _active_turn(thread, project):
    with _reader(ROOT / 'conversation_summaries.db') as index:
        row = index.execute("""
            SELECT workspace_uris, last_user_input_step_index, status,
                   (julianday(last_modified_time)-2440587.5)*86400.0
              FROM conversation_summaries
             WHERE conversation_id=? AND source='' AND killed=0
               AND parent_conversation_id='' AND nesting_depth=0
               AND NOT EXISTS (
                  SELECT 1 FROM conversations_fts
                   WHERE conversation_id=? AND chunk_index=-1 AND archived=1
               )
        """, (thread, thread)).fetchone()
        if not row or not _in_project(row[0], project):
            raise RuntimeError(DENIED)
        _, indexed, state, modified = row
        with _reader(ROOT / 'conversations' / (thread + '.db')) as steps:
            # 14 is a user-input step. Use its exact index, not an MCP
            # request ID or the last tool call, as the floor's turn key.
            first = steps.execute('SELECT idx,substr(metadata,1,16) FROM steps WHERE step_type=14 ORDER BY idx DESC LIMIT 1').fetchone()
            tail = steps.execute('SELECT step_type,status,substr(metadata,1,16) FROM steps ORDER BY idx DESC LIMIT 1').fetchone()
        start = first[0] if first else None
        now = time.time()
        if type(start) is int and indexed not in (-1, start):
            began, latest = _created(first[1]), _created(tail[2]) if tail else None
            # A summary can lag behind a new user step. Admit only a fresh,
            # pending tool in that newer turn; never a completed/stale step,
            # an index ahead of the step database, or a guessed turn ID.
            if not (type(indexed) is int and 0 <= indexed < start and began is not None
                    and latest is not None and began > modified and began <= latest
                    and -60 <= now - began <= 120 and -60 <= now - latest <= 120
                    and tail[0] in (38, 132) and tail[1] in (1, 2, 8, 9, 11)):
                raise RuntimeError(DENIED)
        if (type(start) is not int or start < 0
                or not tail or tail[0] == 17 or tail[1] in (6, 7, 12)):
            raise RuntimeError(DENIED)
        running = state in ('CASCADE_RUN_STATUS_RUNNING', 'CASCADE_RUN_STATUS_BUSY')
        # A waiting tool can be visible before the summary catches up.
        pending = state == 'CASCADE_RUN_STATUS_IDLE' and tail[1] in (1, 2, 8, 9, 11)
        if not (running or pending) or not -60 <= now - modified <= (600 if running else 120):
            raise RuntimeError(DENIED)
        return str(start)


def identity(meta, project, name, args):
    """Return the verified (thread, turn). Never use an agent-supplied ID."""
    if not isinstance(meta, dict) or name not in ('discussion_status', 'ask_colleague', 'end_discussion'):
        raise RuntimeError(DENIED)
    thread = meta.get(PREFIX + 'conversation_id')
    try:
        # Some clients omit root metadata on a top-level call. The Desktop
        # index must independently prove parent == '' and depth == 0 either way.
        if (not isinstance(thread, str) or str(uuid.UUID(thread)) != thread.lower()
                or meta.get(PREFIX + 'root_conversation_id', thread) != thread
                or meta.get(PREFIX + 'parent_conversation_id', '') != ''):
            raise RuntimeError(DENIED)
        return thread, _active_turn(thread, Path(project))
    except (sqlite3.Error, OSError, ValueError, TypeError, RuntimeError, RecursionError):
        raise RuntimeError(DENIED) from None
