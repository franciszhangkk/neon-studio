"""Read-only identity, idleness and exact turn checks for Cindy Desktop 0.1.192.

Only the SDK may deliver a request. No transcript content leaves SQLite. The
input comparison is scoped to one user row in the acknowledged session.
"""
import contextlib
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import time

import discuss


ID = re.compile('[A-Za-z0-9_-]{1,128}')
PLUGIN = '_ns__local__studio-discussion'
INVALID = '无法确认 Cindy 项目、账号或任务身份，请核对原对话。'
BUSY = 'Cindy 对话已换轮、仍在运行或有待处理的输入，请核对原对话。'


@contextlib.contextmanager
def _snapshot(folder):
    # Never search a different signed-in user's history for a matching ID.
    owner = folder.parent.parent.name
    if (folder != discuss.CINDY/owner/'ghost-fs'/PLUGIN or folder.resolve() != folder
            or not folder.is_dir() or not re.fullmatch('[a-f0-9]{20}', owner)):
        raise ValueError(INVALID)
    files = [p for p in discuss.CINDY.parent.glob('cindy-*.db')
             if re.fullmatch(r'cindy-[A-Za-z0-9_-]{1,128}\.db', p.name)
             and hashlib.sha256(p.stem[6:].encode()).hexdigest()[:20] == owner]
    if len(files) != 1:
        raise ValueError(INVALID)
    db = files[0]
    wal, shm, journal = (Path(str(db)+suffix) for suffix in ('-wal', '-shm', '-journal'))
    if (not db.is_file() or any(p.is_symlink() for p in (db, wal, shm, journal))
            or journal.exists() or wal.exists() and not (wal.is_file() and shm.is_file())):
        raise ValueError(INVALID)
    dormant = not wal.exists()
    uri = db.as_uri() + '?mode=ro' + ('&immutable=1' if dormant else '')
    with contextlib.closing(sqlite3.connect(uri, uri=True, timeout=0.5)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute('BEGIN')
        yield conn
        if journal.exists() or dormant and wal.exists():
            raise ValueError(INVALID)


def _metadata(folder, file, key):
    path = folder/file
    if path.is_symlink():
        raise ValueError(INVALID)
    if not path.exists():
        return []
    if not path.is_file() or path.stat().st_size > 1_048_576:
        raise ValueError(INVALID)
    value = json.loads(path.read_bytes())
    if (not isinstance(value, dict) or value.get('version') != 1
            or not isinstance(value.get(key), list) or not all(isinstance(t, dict) for t in value[key])):
        raise ValueError(INVALID)
    return value[key]


def _session(conn, folder, session, project, new):
    row = conn.execute("""
        SELECT s.source, s.created_at, s.active_turn_started_at AS started, s.last_turn_ended_at AS ended,
               s.user_send_at, s.permission_mode,
               coalesce(nullif(s.project_dir,''),nullif(s.working_dir,''),s.worktree_path) AS project,
               EXISTS(SELECT 1 FROM agent_input_queue_snapshots q WHERE q.session_id=s.id AND
                   CASE WHEN json_valid(q.payload) THEN json_type(q.payload)!='array'
                   OR json_array_length(q.payload)>0 ELSE 1 END) AS queued,
               EXISTS(SELECT 1 FROM subagent_runs r WHERE r.session_id=s.id
                   AND r.ended_at IS NULL AND r.rewind_at IS NULL AND r.deleted_at IS NULL
                   AND coalesce(r.status,'') NOT IN ('completed','succeeded','cancelled','canceled',
                      'aborted','interrupted','error','failed')) AS child
          FROM sessions s
         WHERE s.id=? AND s.status='active' AND s.hidden_at IS NULL AND s.archived_at IS NULL
           AND s.workspace_kind='project' AND s.remote_host_id IS NULL
           AND coalesce(s.parent_session_id,'')='' AND coalesce(s.created_by_session,'')=''
           AND coalesce(s.orca_role,'')!='worker'
           AND NOT EXISTS(SELECT 1 FROM bot_session_links WHERE session_id=s.id)
           AND NOT EXISTS(SELECT 1 FROM session_imports WHERE session_id=s.id)
           AND s.source IN ('desktop','plugin')
        """, (session,)).fetchone()
    if row is None and new and not conn.execute('SELECT 1 FROM sessions WHERE id=?', (session,)).fetchone():
        return None
    if (row is None or not row['project'] or not Path(row['project']).is_absolute()
            or Path(row['project']).resolve(strict=True) != project
            or row['permission_mode'] not in (('ask',) if new else ('ask', 'auto'))
            or any(t.get('id') == session for t in _metadata(folder, 'meeting-tasks.json', 'tasks'))):
        raise ValueError(INVALID)
    return row


def _users(conn, session):
    return conn.execute("""
        SELECT u.id, u.client_id, u.created_at, json_extract(u.agent_meta,'$.sourcePlugin.pluginId') AS plugin,
               json_extract(u.agent_meta,'$.sessionImport') IS NULL
               AND NOT coalesce(json_extract(u.agent_meta,'$.botTaskCoordination'),0)
               AND NOT coalesce(json_extract(u.agent_meta,'$.botPrivateReply'),0) AS ordinary
          FROM messages u JOIN sessions s ON s.id=u.session_id
         WHERE u.session_id=? AND u.role='user' AND u.rewind_at IS NULL
           AND (s.cleared_at IS NULL OR u.created_at>s.cleared_at)
           AND CASE WHEN json_valid(u.agent_meta) THEN json_extract(u.agent_meta,'$.delivery')='turn' ELSE 0 END
         ORDER BY u.created_at DESC,u.rowid DESC LIMIT 2
        """, (session,)).fetchall()


def _matches(conn, session, turn, text):
    # Desktop messages may use a JSON envelope. Plugin input is usually plain text.
    return conn.execute("""
        SELECT 1 FROM messages WHERE session_id=? AND id=? AND role='user' AND
               CASE WHEN json_valid(content) THEN
                 CASE WHEN json_type(content,'$.text')='text' THEN json_extract(content,'$.text')
                      WHEN json_type(content)='text' THEN json_extract(content,'$') END
                 ELSE content END = ? COLLATE BINARY
        """, (session, turn, text)).fetchone() is not None


def _state(conn, folder, session, task, user, now):
    start = user['created_at']
    started, ended = task['started'] or 0, task['ended'] or 0
    if not 0 < start <= now+10000 or max(started, ended) > now+10000:
        raise ValueError(INVALID)
    signal = next((s for s in _metadata(folder, 'status.json', 'sessions') if s.get('id') == session), {})
    linked = conn.execute("""
        SELECT m.role, m.created_at, json_extract(m.agent_meta,'$.turnCompleted') AS completed,
               json_extract(m.agent_meta,'$.stopReason') AS reason,
               CASE WHEN m.role='ask_user' AND json_valid(m.content)
                    THEN json_extract(m.content,'$.status') END AS ask
          FROM messages m
         WHERE m.session_id=? AND m.created_at>=? AND m.rewind_at IS NULL
           AND m.role IN ('assistant','error','ask_user')
           AND CASE WHEN json_valid(m.agent_meta) THEN json_extract(m.agent_meta,'$.replyToClientId')=?
               AND json_extract(m.agent_meta,'$.sessionImport') IS NULL
               AND NOT coalesce(json_extract(m.agent_meta,'$.botTaskCoordination'),0)
               AND NOT coalesce(json_extract(m.agent_meta,'$.botPrivateReply'),0) ELSE 0 END
         ORDER BY m.created_at DESC,m.rowid DESC
        """, (session, start, user['client_id'])).fetchall()
    # A persisted user row or a queue ACK alone does not mean Cindy started.
    if not linked and ended < start and (started <= ended or started < start-1000):
        return None
    if (task['child'] or started > ended or ended < start
            or signal.get('startedAt', 0) > ended
            or (signal.get('approvals') or signal.get('inputs')) and signal.get('askedAt', 0) >= start
            or any(m['ask'] in ('pending','waiting','open') for m in linked)):
        return 'started'
    if signal.get('endedAt', 0) >= start:
        if signal.get('reason') == 'interrupted':
            return 'interrupted'
        if signal.get('reason') == 'error':
            return 'failed'
    last = next((m for m in linked if m['role'] in ('assistant','error')), None)
    if not last:
        return 'unknown'
    if last['created_at'] > ended:
        return 'started'
    if last['role'] == 'error' or last['reason'] in ('error', 'failed'):
        return 'failed'
    if last['reason'] in ('aborted','cancelled','canceled','interrupted') or last['completed'] == 0:
        return 'interrupted'
    return 'finished' if last['completed'] == 1 else 'unknown'


def _check(folder, session, expected, project, text=None, since=None):
    if not ID.fullmatch(session) or expected != '' and not ID.fullmatch(expected):
        raise ValueError(INVALID)
    with _snapshot(folder) as conn:
        task = _session(conn, folder, session, project, not expected)
        if task is None:
            return None
        users = _users(conn, session)
        if not users:
            if not expected:
                return None
            raise ValueError(BUSY)
        if task['source'] == 'plugin':
            origin = conn.execute("""
                SELECT CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.sourcePlugin.pluginId') END
                  FROM messages WHERE session_id=? AND role='user' ORDER BY created_at,rowid LIMIT 1
                """, (session,)).fetchone()
            if not origin or origin[0] != PLUGIN:
                raise ValueError(INVALID)
        user = users[0]
        if not user['ordinary'] or not user['client_id'] or not ID.fullmatch(user['id']):
            raise ValueError(INVALID)
        now = time.time()*1000
        if text is None:
            if (user['id'] != expected or task['queued']
                    or (task['user_send_at'] or 0) > (task['ended'] or 0)
                    or _state(conn, folder, session, task, user, now) not in ('finished','failed','interrupted')):
                raise ValueError(BUSY)
            return None
        if user['id'] == expected:
            return None
        if ((users[1]['id'] if len(users) == 2 else '') != expected
                or user['created_at'] < int(since*1000)
                or not expected and task['created_at'] < int(since*1000)
                or user['plugin'] != PLUGIN or not _matches(conn, session, user['id'], text)):
            raise ValueError(INVALID)
        state = _state(conn, folder, session, task, user, now)
        return (user['id'], state) if state else None


def idle(folder, session, expected, project):
    """Require a terminal, unoccupied, unqueued turn before dispatch."""
    if not expected:
        raise ValueError(INVALID)
    try:
        _check(folder, session, expected, project)
    except (OSError, sqlite3.Error, TypeError, OverflowError) as exc:
        raise ValueError(INVALID) from exc


def observe(folder, session, expected, project, text, since):
    """None until execution, then (user message ID, state). Mismatches fail closed."""
    if not text:
        raise ValueError(INVALID)
    try:
        return _check(folder, session, expected, project, text, since)
    except (OSError, sqlite3.Error, TypeError, OverflowError) as exc:
        raise ValueError(INVALID) from exc
