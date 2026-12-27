"""Offline end-to-end check of the installed stdio tool and Swift sender."""
import json
import pathlib
import sqlite3
import subprocess
import sys
import tempfile

def check(folder, binary, home):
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
        db.execute('INSERT INTO threads VALUES(?,?,?,?,0,1990000000)',(thread,str(project),str(path),'user'))
    db.close()
    question=dict(type='AgentMessage',id='q-初稿',delivery='async',questions=[{'title':'布局','options':['先看开放式']}])
    with path.open('w') as f:
        for n,payload in enumerate([dict(type='task_started'),dict(type='item_completed',item=question)]):
            print(json.dumps(dict(type='event_msg',timestamp=f'2026-11-01T00:00:0{n}.000Z',
                                  payload=dict(payload,thread_id=thread,turn_id=turn))),file=f)
    python=['/usr/bin/python3','-I','-B']
    subprocess.run(python+[folder/'setup_project.py','enable',project],env=env,check=True,stdout=subprocess.PIPE)
    config=(project/'.codex/config.toml').read_text().splitlines()
    args=json.loads(next(l[7:] for l in config if l.startswith('args = ')))
    message=json.dumps(dict(id=1,method='tools/call',params=dict(name='wait_for_studio_answer',_meta={'threadId':thread})))+'\n'
    with subprocess.Popen(['/usr/bin/python3']+args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env) as tool:
        try:
            tool.stdin.write(message)
            tool.stdin.flush()
            subprocess.run([binary,'--roundtrip',folder/'replies.py'],env=env,check=True,timeout=22)
            out=tool.communicate(message,timeout=6)[0]
            first,second=[json.loads(json.loads(line)['result']['content'][0]['text']) for line in out.splitlines()]
            assert first['status']=='answered' and first['answer']=='先看开放式，标注入口。\n保留 & < > 🏠'
            assert second['status']=='already_received'
            assert not (home/'Library/Application Support/NeonStudio/Discussions').exists()
            print('PASS actual studio sender → local Codex tool, no duplicate or public meeting')
        finally:
            if tool.poll() is None:
                tool.terminate()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        check(pathlib.Path(sys.argv[1]).resolve(),pathlib.Path(sys.argv[2]).resolve(),pathlib.Path(tmp).resolve())
