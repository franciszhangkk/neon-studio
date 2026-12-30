"""Offline end-to-end check of the installed stdio tool and Swift sender."""
import contextlib
import fcntl
import hashlib
import json
import os
import pathlib
import select
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time


def snapshot(directory):
    return {p.relative_to(directory): p.read_bytes() if p.is_file() else None
            for p in directory.rglob('*')}


def wait_for_receiver(tool, address):
    # Connecting to probe readiness would consume this one-shot receiver.
    deadline = time.monotonic() + 6
    while not address.is_socket():
        if select.select([tool.stdout], [], [], 0.02)[0]:
            raise AssertionError('Receiver returned before listening: ' + tool.stdout.readline())
        if time.monotonic() >= deadline:
            raise TimeoutError('No receiver for the requested thread, turn and item')


@contextlib.contextmanager
def app_listener(studio):
    # Mirror StudioLocalSocket's liveness signals in this isolated profile.
    # The manual receiver must not require a meeting or send a probe request.
    runtime=studio/'CollaborationRuntime'
    runtime.mkdir(mode=0o700)
    owner=runtime/'owner.lock'
    owner.touch(mode=0o600)
    with owner.open('r+b') as lock, socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as listener:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        previous=pathlib.Path.cwd()
        try:
            os.chdir(runtime)  # The test home may exceed Darwin's sun_path limit.
            listener.bind('runtime.sock')
        finally:
            os.chdir(previous)
        (runtime/'runtime.sock').chmod(0o600)
        listener.listen(1)
        yield
        assert not select.select([listener],[],[],0)[0]


def check(folder, binary, home):
    studio=home/'Library/Application Support/NeonStudio'
    env={'HOME':str(home),'CODEX_HOME':str(home/'.codex'),'PATH':'/usr/bin:/bin'}
    subprocess.run([sys.executable,'-I','-B',folder/'setup_project.py','retire-legacy'],
                   env=env,check=True,stdout=subprocess.PIPE)
    with app_listener(studio), subprocess.Popen(
            [sys.executable,'-I','-B',folder/'connector_session.py'],
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,env=env) as worker:
        try:
            assert select.select([worker.stdout],[],[],6)[0]
            assert worker.stdout.readline()==b'ready\n'
            roundtrip(folder,binary,home)
        finally:
            worker.stdin.close()
            assert worker.wait(timeout=6)==0
    assert not (home/'example/.codex/config.toml').exists()
    assert not (home/'example/.agents/mcp_config.json').exists()


def roundtrip(folder, binary, home):
    # Every file and process points at a temporary profile; no real conversations.
    thread='30000000-1111-2222-3333-111111111111'
    turn='80000000-1111-2222-3333-aaaaaaaabbbb'
    project=home/'example'
    project.mkdir()
    codex=home/'.codex'
    sessions=codex/'sessions'
    sessions.mkdir(parents=True)
    path=sessions/'question.jsonl'
    env={'HOME':str(home),'CODEX_HOME':str(codex),'PATH':'/usr/bin:/bin'}
    with sqlite3.connect(codex/'state_5.sqlite') as db:
        db.executescript('CREATE TABLE threads(id,cwd,rollout_path,thread_source,archived,updated_at);CREATE TABLE thread_spawn_edges(child_thread_id,parent_thread_id);')
        db.execute('INSERT INTO threads VALUES(?,?,?,?,0,?)',(thread,str(project),str(path),'user',int(time.time())))
    db.close()
    question=dict(type='AgentMessage',id='q-初稿',delivery='async',questions=[{'title':'布局','options':['先看开放式']}])
    with path.open('w') as f:
        for n,payload in enumerate([dict(type='task_started'),dict(type='item_completed',item=question)]):
            print(json.dumps(dict(type='event_msg',timestamp=f'2026-11-01T00:00:0{n}.000Z',
                                  payload=dict(payload,thread_id=thread,turn_id=turn))),file=f)
    # A connector alone does not grant manual replies. Grant only the fixture.
    python=[sys.executable,'-I','-B']
    for action in ('install','register'):
        subprocess.run(python+[folder/'setup_project.py',action,project],env=env,check=True,stdout=subprocess.PIPE)
    config=(project/'.codex/config.toml').read_text().splitlines()
    command=json.loads(next(l[10:] for l in config if l.startswith('command = ')))
    assert pathlib.Path(command).samefile(sys.executable)
    args=json.loads(next(l[7:] for l in config if l.startswith('args = ')))
    studio=home/'Library/Application Support/NeonStudio'
    # Connector setup may already have written the legacy "paused" marker.
    meetings=snapshot(studio/'Discussions')
    key=hashlib.sha256((thread+'/'+turn+'\n'+question['id']).encode()).hexdigest()[:32]
    address=studio/'Replies'/(key+'.sock')
    message=json.dumps(dict(id=1,method='tools/call',params=dict(name='wait_for_studio_answer',_meta={'threadId':thread})))+'\n'
    with subprocess.Popen([command]+args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env) as tool:
        try:
            tool.stdin.write(message)
            tool.stdin.flush()
            wait_for_receiver(tool,address)
            subprocess.run([binary,'--roundtrip',folder/'replies.py'],env=env,check=True,timeout=22)
            out=tool.communicate(message,timeout=6)[0]
            first,second=[json.loads(json.loads(line)['result']['content'][0]['text']) for line in out.splitlines()]
            assert first['status']=='answered' and first['answer']=='先看开放式，标注入口。\n保留 & < > 🏠'
            assert second['status']=='already_received'
            assert snapshot(studio/'Discussions')==meetings
            assert not address.exists() and address.with_suffix('.ack').read_bytes()==b''
            print('PASS actual studio sender → local Codex tool, no duplicate or public meeting')
        finally:
            if tool.poll() is None:
                tool.terminate()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        check(pathlib.Path(sys.argv[1]).resolve(),pathlib.Path(sys.argv[2]).resolve(),pathlib.Path(tmp).resolve())
