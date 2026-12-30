"""Consume an explicit plugin tool call while Neon Studio is open, without reading chat text."""
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import collaboration_client
import discuss as meeting
import setup_project

NO_HOST='无法确认 Cindy 本机主任务。子员工、受邀任务或有子任务正在执行时不能发起讨论。'


def current_turn(folder,session,project):
    for db in meeting.CINDY.parent.glob('cindy-*.db'):
        name=re.fullmatch(r'cindy-([a-zA-Z0-9_-]{1,128})\.db',db.name)
        if not name or hashlib.sha256(name[1].encode()).hexdigest()[:20]!=folder.parent.parent.name:
            continue
        if db.is_symlink() or not db.is_file() or Path(str(db)+'-journal').exists():
            break
        wal=Path(str(db)+'-wal')
        shm=Path(str(db)+'-shm')
        if wal.is_symlink() or shm.is_symlink() or (wal.exists() and not shm.exists()):
            break
        uri=db.as_uri()+'?mode=ro'+('' if wal.exists() else '&immutable=1')
        with contextlib.closing(sqlite3.connect(uri,uri=True,timeout=1)) as conn:
            row=conn.execute("""
                SELECT u.id,coalesce(nullif(s.project_dir,''),nullif(s.working_dir,''),s.worktree_path),
                       s.active_turn_started_at,u.created_at
                FROM sessions s JOIN messages u ON u.session_id=s.id
                WHERE s.id=? AND s.source='desktop' AND s.status='active'
                  AND s.hidden_at IS NULL AND s.remote_host_id IS NULL AND s.workspace_kind='project'
                  AND coalesce(s.parent_session_id,'')='' AND coalesce(s.orca_role,'')!='worker'
                  AND s.active_turn_started_at>coalesce(s.last_turn_ended_at,0)
                  AND u.role='user' AND u.rewind_at IS NULL AND (s.cleared_at IS NULL OR u.created_at>s.cleared_at)
                  AND CASE WHEN json_valid(u.agent_meta) THEN json_extract(u.agent_meta,'$.delivery')='turn'
                      AND json_extract(u.agent_meta,'$.sessionImport') IS NULL
                      AND NOT coalesce(json_extract(u.agent_meta,'$.botTaskCoordination'),0)
                      AND NOT coalesce(json_extract(u.agent_meta,'$.botPrivateReply'),0) ELSE 0 END
                  AND NOT EXISTS(SELECT 1 FROM subagent_runs r WHERE r.session_id=s.id
                    AND r.ended_at IS NULL AND r.rewind_at IS NULL AND r.deleted_at IS NULL
                    AND coalesce(r.status,'') NOT IN ('completed','succeeded','cancelled','canceled',
                    'aborted','interrupted','error','failed'))
                ORDER BY u.created_at DESC,u.rowid DESC LIMIT 1""",(session,)).fetchone()
        if (row and row[1] and Path(row[1]).resolve()==project
                and 0 < row[3] <= row[2]+1000 and row[2] <= time.time()*1000+10000):
            return str(row[0])
        break
    raise RuntimeError(NO_HOST)


def dispatch(folder,job):
    if collaboration_client.active_instance() is None:
        raise RuntimeError(collaboration_client.UNAVAILABLE)
    if (not isinstance(job.get('listenerEpoch'),str)
            or not meeting.TOKEN.fullmatch(job['listenerEpoch'])
            or job['listenerEpoch']!=os.environ.get('NEON_CINDY_LISTENER')):
        raise RuntimeError(collaboration_client.UNAVAILABLE)
    session=job.get('session')
    if not isinstance(session,str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}',session):
        raise RuntimeError(NO_HOST)
    if job.get('kind') not in ('chat','orca_lead') or not str(job.get('project','')).startswith('/'):
        raise RuntimeError(NO_HOST)
    if any(t['id']==session for t in meeting.read(folder/'meeting-tasks.json').get('tasks',[])):
        raise RuntimeError(NO_HOST)
    project=Path(job['project']).resolve(strict=True)
    setup_project.require_registered(project, active=True)
    turn=current_turn(folder,session,project)
    name,args=job['name'],job['args']
    if name=='ask_colleague' and args.get('mode') not in ('B','C'):
        raise RuntimeError('请指定 B 或 C 模式。')
    if meeting.read(folder/'outgoing.json')!=job or job['expires']<=time.time():
        raise RuntimeError('邀请已过期。')
    return meeting.run(name,args,session,project,host='cindy',turn=turn)


def process():
    if collaboration_client.active_instance() is None:
        return
    folder,heart=meeting.cindy_connection()
    if not folder or heart.get('initiator') is not True:
        return
    job=meeting.read(folder/'outgoing.json')
    if heart.get('listenerRequired') is True and not job.get('listenerEpoch'):
        return
    rid,expiry=job.get('id'),job.get('expires')
    if not (isinstance(rid,str) and meeting.TOKEN.fullmatch(rid)
            and type(expiry) in (int,float) and 0<expiry-time.time()<=115):
        return
    store=meeting.STORE
    store.mkdir(mode=0o700,parents=True,exist_ok=True)
    if store.is_symlink():
        return
    with meeting.exclusive(store/'cindy-host.lock'):
        if meeting.read(folder/'incoming.json').get('id')==rid:
            return
        if heart.get('listenerRequired') is not True:
            # Answer old resident bridges promptly without reading any turn,
            # submitting an assessment or claiming a handoff.
            if meeting.read(folder/'outgoing.json')==job:
                meeting.write(folder/'incoming.json',dict(id=rid,error=True,
                    text='请更新并重载 Cindy 的霓虹工作室插件。普通任务无需调用工作室，请独立继续。'))
            return
        ledger=store/'cindy-host-claims.json'
        claims=meeting.read(ledger)
        if rid in claims or (ledger.exists() and not claims):
            answer=dict(id=rid,error=True,text='这次提问已处理或被中断，请查看会议室，未重复发出。')
        else:
            claims={k:v for k,v in claims.items() if v>time.time()}
            claims[rid]=expiry
            meeting.write(ledger,claims)
            try:
                answer=dict(id=rid,error=False,text=dispatch(folder,job))
            except Exception as exc:
                answer=dict(id=rid,error=True,text=str(exc) if isinstance(exc,RuntimeError) else NO_HOST)
        if time.time()<expiry and meeting.read(folder/'outgoing.json')==job:
            meeting.write(folder/'incoming.json',answer)


if __name__=='__main__':
    process()
