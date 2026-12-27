"""Read-only checks around one native Antigravity Desktop assignment.

The caller controls the UI. A successful click is never proof of delivery.
Only the desktop index, typed steps and exact public input can bind a turn.
"""
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
from urllib.parse import unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import antigravity_host as host
import dispatch_io
import handoffs
import handoff_summary

PREFIX = 'antigravity:'
IDLE = 'CASCADE_RUN_STATUS_IDLE'
WRONG = '请检查交接内容，并选择同项目的 Antigravity 桌面主对话。'
PROJECT = '未能唯一定位 Antigravity 桌面项目，请先在该目录的项目里完成一次普通对话。'
BUSY = '对话已换轮、仍有待处理事项或无法确认空闲，请重新选择。'
UNKNOWN = '未能确认本次派工结果，请到 Antigravity 核对，避免重复发送。'
START_TIMEOUT = 45
ID_COLUMNS = """source='' AND parent_conversation_id='' AND nesting_depth=0"""
HEADER = """SELECT idx,step_type,status,substr(metadata,1,16) AS stamp FROM steps"""


class Refused(Exception):
    pass


def _uuid(value):
    return isinstance(value, str) and bool(handoffs.UUID.fullmatch(value)) and value == value.lower()


def validate(req):
    try:
        summary = handoff_summary.is_summary(req, 'antigravity')
    except (ValueError, KeyError, OSError):
        raise Refused(WRONG)
    target, expected, text = req['target'], req['expected'], req['text']
    _, sender = handoffs._identity(req['from'])
    if (req['op'] != 'startAntigravity' or req['source'] != 'antigravity'
            or req['phase'] not in ('prepare', 'observe') or not _uuid(req['requestId'])
            or not isinstance(text, str) or not text.startswith('接手任务\n')
            or not text[len('接手任务\n'):].strip() or '\0' in text
            or len(text.encode()) > (handoff_summary.MAX_TEXT if summary else 12000)
            or not isinstance(target, str) or target == sender and not summary):
        raise Refused(WRONG)
    if target == expected == '':
        return ''
    if (target.startswith(PREFIX) and _uuid(target[len(PREFIX):]) and isinstance(expected, str)
            and re.fullmatch('0|[1-9][0-9]{0,9}', expected) and int(expected) < 2**31):
        return target[len(PREFIX):]
    raise Refused(WRONG)


def no_pending(target):
    # handoffs.dispatch(list) can expire or unlink old entries. Do not mutate
    # the inbox from a preflight. Use its existing lock, never create a lock.
    root = handoffs.ROOT
    if not root.exists() and not root.is_symlink():
        return
    if root.resolve(strict=True) != root:
        raise Refused(WRONG)
    directory = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    flags = os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW
    try:
        handoffs._private(os.fstat(directory), directory=True)
        with os.fdopen(os.open('.lock', flags, dir_fd=directory), 'rb') as lock:
            handoffs._private(os.fstat(lock.fileno()))
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
            for name in os.listdir(directory):
                if not re.fullmatch(r'[0-9a-f]{32}\.json', name):
                    continue
                with os.fdopen(os.open(name, flags, dir_fd=directory), 'rb') as stream:
                    handoffs._private(os.fstat(stream.fileno()))
                    data = stream.read(96001)
                if len(data) > 96000:
                    raise Refused(WRONG)
                item = json.loads(data)
                handoffs._validate(item)
                if (item['state'] == 'pending' and item['target'].lower() == target
                        and item['expires'] > time.time()):
                    raise Refused('该对话还有待领交接单，请先领取或撤回，避免混用。')
    finally:
        os.close(directory)


def _matches(raw, project):
    try:
        folders = json.loads(raw)
        if not isinstance(folders, list) or len(folders) != 1 or not isinstance(folders[0], str):
            return False
        uri = urlsplit(folders[0])
        return (uri.scheme == 'file' and uri.netloc in ('', 'localhost') and not uri.query
                and not uri.fragment and Path(unquote(uri.path, errors='strict')) == project)
    except (ValueError, TypeError):
        return False


def project_id(db, project):
    pairs = db.execute(f"""SELECT DISTINCT project_id,workspace_uris FROM conversation_summaries
                            WHERE {ID_COLUMNS}""").fetchall()
    ids = {pid for pid, raw in pairs if _matches(raw, project)}
    if len(ids) != 1:
        raise Refused(PROJECT)
    pid = ids.pop()
    if not _uuid(pid) or any(p == pid and not _matches(raw, project) for p, raw in pairs):
        raise Refused(PROJECT)
    return pid


def _summary(db, pid, thread, project):
    row = db.execute(f"""SELECT workspace_uris,status,not_fully_idle,killed,step_count,
                           last_user_input_step_index AS last_input,
                           (julianday(last_user_input_time)-2440587.5)*86400 AS at
                      FROM conversation_summaries
                     WHERE conversation_id=? AND project_id=? AND {ID_COLUMNS}
                       AND NOT EXISTS (SELECT 1 FROM conversations_fts
                          WHERE conversation_id=? AND chunk_index=-1 AND archived=1)
                    """, (thread, pid, thread)).fetchone()
    if not row or not _matches(row['workspace_uris'], project):
        raise Refused(WRONG)
    return row


def _children_busy(db, thread):
    return db.execute("""WITH RECURSIVE children(id) AS (
          SELECT conversation_id FROM conversation_summaries WHERE parent_conversation_id=?
          UNION SELECT c.conversation_id FROM conversation_summaries c
                 JOIN children ON c.parent_conversation_id=children.id)
        SELECT 1 FROM conversation_summaries WHERE conversation_id IN children
          AND killed=0 AND (status IS NOT ? OR not_fully_idle IS NOT 0) LIMIT 1""",
                      (thread, IDLE)).fetchone() is not None


def _stamp(data):
    # The first protobuf field is the creation Timestamp. Ignore all other
    # metadata, payloads, tool arguments and private model events.
    if not data or data[0] != 10 or not 2 <= data[1] <= len(data)-2 or data[2] != 8:
        raise ValueError()
    values = iter(data[3:2+data[1]])
    def number():
        value = 0
        for shift in range(0, 35, 7):
            part = next(values)
            value |= (part & 127) << shift
            if part < 128:
                return value
        raise ValueError()
    seconds = number()
    tag = next(values, None)
    if tag is None:
        return seconds
    nanos = number()
    if tag != 16 or nanos >= 10**9 or next(values, None) is not None:
        raise ValueError()
    return seconds + nanos / 1e9


def _indexed(db, thread, idx, text=None):
    # FTS uses UTF-8 byte offsets. Read only the selected final user slice.
    # For an assistant step, non-empty indexed output is sufficient.
    role = 'user' if text is not None else 'agent'
    row = db.execute(f"""SELECT rowid,{role}_step_byte_offsets,length(CAST({role}_body AS BLOB))
                       FROM conversations_fts WHERE conversation_id=? AND chunk_index>=0
                       AND chunk_first_step<=? AND chunk_last_step>=?
                       ORDER BY chunk_index DESC LIMIT 1""", (thread, idx, idx)).fetchone()
    if not row or not row[1] or not row[2]:
        return False
    offsets = json.loads(row[1])
    if not isinstance(offsets, list) or not offsets:
        return False
    prev_step, prev_offset = -1, -1
    for step, offset in offsets:
        if not (type(step) is int and type(offset) is int and step > prev_step
                and prev_offset < offset < row[2]):
            return False
        prev_step, prev_offset = step, offset
    if prev_step != idx:
        return False
    size = row[2] - prev_offset
    if text is None:
        return size > 1
    raw = text.encode()
    if size not in (len(raw), len(raw)+1):
        return False
    actual = db.execute("""SELECT substr(CAST(user_body AS BLOB),?,?) FROM conversations_fts
                            WHERE rowid=? AND conversation_id=?""",
                        (prev_offset+1, size, row[0], thread)).fetchone()[0]
    return actual in (raw, raw+b'\n')


def _terminal(db, summary, thread, tail, unindexed=None):
    idx, kind, status = tail[:3]
    if summary['step_count'] != idx+1:
        return None
    if summary['killed'] or status in (6, 12):
        return 'interrupted'
    if summary['status'] != IDLE or summary['not_fully_idle'] != 0:
        return None
    if kind == 17 or status == 7:
        return 'failed'
    if kind == 15 and status == 3:
        return 'finished' if _indexed(db, thread, idx) else unindexed
    return None


def _inputs(steps):
    return steps.execute(HEADER + ' WHERE step_type=14 ORDER BY idx DESC LIMIT 2').fetchall()


def _last(summary, idx):
    # Desktop 2.41 may leave the summary field unset for input at step 0.
    return summary['last_input'] == idx or (idx == 0 and summary['last_input'] == -1)


def _idle(db, pid, project, thread, expected):
    row = _summary(db, pid, thread, project)
    if (row['killed'] or row['status'] != IDLE or row['not_fully_idle'] != 0
            or not _last(row, expected) or _children_busy(db, thread)):
        raise Refused(BUSY)
    with host._reader(host.ROOT/'conversations'/(thread+'.db')) as steps:
        inputs = _inputs(steps)
        tail = steps.execute(HEADER+' ORDER BY idx DESC LIMIT 1').fetchone()
        waiting = steps.execute('SELECT 1 FROM steps WHERE idx>=? AND status=9 LIMIT 1',
                                (expected,)).fetchone()
        if (not inputs or inputs[0][0] != expected or inputs[0][2] != 3 or not tail
                or waiting or not _terminal(db, row, thread, tail)):
            raise Refused(BUSY)
    return row['step_count']


def _baseline(req, db, pid, count, omit=None):
    # Never return a list of unrelated IDs. For a new conversation the set
    # before submission must equal the set afterwards minus this one ID.
    digest = hashlib.sha256(json.dumps([req['requestId'], req['studio'], req['from'],
                                       req['target'], req['expected'], req['text'], pid, count]).encode())
    if not req['target']:
        for (key,) in db.execute(f"""SELECT conversation_id FROM conversation_summaries
                                     WHERE project_id=? AND {ID_COLUMNS} ORDER BY conversation_id""", (pid,)):
            if key != omit:
                digest.update(key.encode()+b'\0')
    return digest.hexdigest()


def prepare(req):
    thread = validate(req)
    project = dispatch_io.project_for(req['studio'])
    with host._reader(host.ROOT/'conversation_summaries.db') as db:
        db.row_factory = sqlite3.Row
        pid = project_id(db, project)
        count = _idle(db, pid, project, thread, int(req['expected'])) if thread else 0
        baseline = _baseline(req, db, pid, count)
    if thread:
        no_pending(req['target'])
    return dict(state='ready', projectId=pid, stepCount=count, baseline=baseline)


def _turn(db, req, project, thread, since):
    ready = req['ready']
    start = ready['stepCount']
    row = _summary(db, ready['projectId'], thread, project)
    if not _last(row, start) or row['step_count'] <= start:
        return None
    with host._reader(host.ROOT/'conversations'/(thread+'.db')) as steps:
        inputs = _inputs(steps)
        tail = steps.execute(HEADER+' ORDER BY idx DESC LIMIT 1').fetchone()
    if not inputs or inputs[0][0] != start or inputs[0][2] != 3 or not tail:
        return None
    if (len(inputs) != (2 if req['target'] else 1)
            or req['target'] and inputs[1][0] != int(req['expected'])):
        return None
    created = _stamp(inputs[0][3])
    if (not since <= created <= min(since+START_TIMEOUT, time.time()+1)
            or not row['at'] or abs(row['at']-created)>1):
        return None
    if not _indexed(db, thread, start, req['text']):
        return None
    return PREFIX+thread, str(start), _terminal(db, row, thread, tail, 'indexing')


def observe(req, project, bound=''):
    """One read transaction. None means the index is not ready yet."""
    ready, since = req['ready'], req['since']
    pid, count = ready['projectId'], ready['stepCount']
    if (ready['state'] != 'ready' or not _uuid(pid) or type(count) is not int
            or (count <= int(req['expected']) if req['target'] else count != 0)
            or type(since) not in (int, float) or not math.isfinite(since) or since <= 0):
        raise Refused(UNKNOWN)
    if dispatch_io.project_for(req['studio']) != project:
        raise Refused(UNKNOWN)
    with host._reader(host.ROOT/'conversation_summaries.db') as db:
        db.row_factory = sqlite3.Row
        if not bound and project_id(db, project) != pid:
            raise Refused(UNKNOWN)
        if bound or req['target']:
            thread = (bound or req['target'])[len(PREFIX):]
            if not bound and _baseline(req, db, pid, count) != ready['baseline']:
                raise Refused(UNKNOWN)
            return _turn(db, req, project, thread, since)
        candidates = db.execute(f"""SELECT conversation_id FROM conversation_summaries
             WHERE project_id=? AND {ID_COLUMNS} AND last_user_input_step_index IN (-1,0)
             AND (julianday(last_user_input_time)-2440587.5)*86400 BETWEEN ? AND ?
             LIMIT 2""", (pid, since-.001, since+START_TIMEOUT+.001)).fetchall()
        if len(candidates) > 1:
            raise Refused(UNKNOWN)
        if candidates:
            thread = candidates[0][0]
            if (_uuid(thread) and PREFIX+thread != req['from'].lower()
                    and _baseline(req, db, pid, 0, omit=thread) == ready['baseline']):
                return _turn(db, req, project, thread, since)
    return None


def dispatch(req, emit):
    if req['phase'] == 'prepare':
        emit(prepare(req))
        return
    if req['phase'] != 'observe':
        raise Refused(WRONG)
    receipt = {}
    try:
        validate(req)
        project = dispatch_io.project_for(req['studio'])
        deadline = time.monotonic()+START_TIMEOUT
        retries = 0
        index_deadline = None
        while receipt or time.monotonic() < deadline:
            try:
                result = observe(req, project, receipt.get('threadId', ''))
            except (sqlite3.OperationalError, FileNotFoundError):
                # SQLite and FTS can lag a new turn. Never re-submit it.
                retries += 1
                if receipt and retries > 12:
                    break
                time.sleep(.5)
                continue
            retries = 0
            if result:
                thread, turn, terminal = result
                if not receipt:
                    receipt.update(threadId=thread, turnId=turn)
                    emit(dict(receipt, state='started'))
                if terminal == 'indexing':
                    # The desktop can finish a short turn before indexing its
                    # answer. Do not report success without that exact step.
                    if index_deadline is None:
                        index_deadline = time.monotonic()+START_TIMEOUT
                    elif time.monotonic() >= index_deadline:
                        break
                elif terminal:
                    emit(dict(receipt, state=terminal))
                    return
                else:
                    index_deadline = None
            elif receipt:
                break
            time.sleep(1 if receipt else .25)
    except Exception:
        pass
    emit(dict(receipt, state='unknown', error=UNKNOWN))


def main():
    def emit(event):
        print(json.dumps(event, ensure_ascii=False), flush=True)
    req = {}
    try:
        raw = sys.stdin.buffer.read(160001)
        if len(raw) > 160000:
            raise Refused(WRONG)
        req = json.loads(raw)
        dispatch(req, emit)
    except Exception as exc:
        if isinstance(req, dict) and req.get('phase') == 'observe':
            emit(dict(state='unknown', error=UNKNOWN))
        else:
            emit(dict(state='refused', error=str(exc) if isinstance(exc, Refused) else WRONG))


if __name__ == '__main__':
    main()
