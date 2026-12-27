#!/usr/bin/env python3
"""Explicit real-host FD experiment; not the production App or E2E proof."""
import argparse
import array
import json
import os
from pathlib import Path
import select
import socket
import stat
import time
import uuid

from pipe_helper import peer_uid

QUESTION = '请只用一句简短中文解释：已连接为什么不等于已授权协作？不要使用工具、文件、网络或邀请其他 AI。'
EVIDENCE = None


def emit(event, **data):
    line=json.dumps(dict(event=event, at=time.time(), **data), ensure_ascii=False)
    if EVIDENCE is not None:
        os.write(EVIDENCE,(line+'\n').encode())
        os.fsync(EVIDENCE)
    print(line, flush=True)


def main():
    global EVIDENCE
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--scope', type=Path, required=True)
    args = p.parse_args()
    scope = args.scope.resolve(strict=True)
    info = scope.stat()
    if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700: raise ValueError('private scope required')
    config = json.loads((scope/'config.json').read_text())
    EVIDENCE=os.open(scope/('probe-'+str(os.getpid())+'.jsonl'),os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    address = str(scope/'admission.sock')
    if os.path.lexists(address): raise ValueError('existing socket: inspect prior process before cleanup')
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(address); os.chmod(address, 0o600); listener.listen(1); listener.settimeout(180)
    emit('LISTENING', pid=os.getpid(), liveRequestSent=False)
    descriptors = []
    peer = None
    try:
        peer, _ = listener.accept(); peer.settimeout(5)
        if peer_uid(peer) != os.getuid(): raise ValueError('peer owner')
        data, ancillary, flags, _ = peer.recvmsg(65536, socket.CMSG_SPACE(8))
        for level, kind, payload in ancillary:
            if level == socket.SOL_SOCKET and kind == socket.SCM_RIGHTS:
                fds = array.array('i'); fds.frombytes(payload[:len(payload)-(len(payload)%fds.itemsize)])
                descriptors.extend(fds)
        if len(descriptors) != 2 or flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC): raise ValueError('invalid descriptors')
        while b'\n' not in data and len(data) < 65536:
            part = peer.recv(4096)
            if not part: raise ValueError('incomplete hello')
            data += part
        packet, remainder = data.split(b'\n', 1)
        meta = json.loads(packet)
        if meta.get('nonce') != config['nonce']: raise ValueError('wrong scope')
        while b'\n' not in remainder and len(remainder) < 64:
            part = peer.recv(64)
            if not part: raise ValueError('incomplete release')
            remainder += part
        if remainder != b'released\n': raise ValueError('write copies not released')
        reader, writer = descriptors
        for fd in descriptors:
            if not (stat.S_ISFIFO(os.fstat(fd).st_mode) or stat.S_ISSOCK(os.fstat(fd).st_mode)):
                raise ValueError('not a pipe')
            os.set_inheritable(fd, False); os.set_blocking(fd, False)
        emit('READY', helperPID=meta['pid'], target=meta['targetSessionId'], schedule=meta['scheduleId'], liveRequestSent=False)
        sent = False
        dispatch_available = False
        def write(frame):
            body = json.dumps(dict(protocol='cindy-script/1', **frame), separators=(',', ':'), ensure_ascii=False).encode()+b'\n'
            # One attempt only; a partial write is UNKNOWN and is never resumed.
            if os.write(writer, body) != len(body): raise ValueError('UNKNOWN')
        def result(request_id):
            data = bytearray(); deadline = time.monotonic()+30
            while time.monotonic() < deadline:
                if not select.select([reader], [], [], max(0, deadline-time.monotonic()))[0]: break
                part = os.read(reader, 65536-len(data))
                if not part: break
                data += part
                if b'\n' in data:
                    row = json.loads(data.split(b'\n')[0])
                    if (row.get('protocol') != 'cindy-script/1' or row.get('type') != 'call_result'
                            or row.get('id') != request_id): raise ValueError('unexpected reply')
                    return row
                if len(data) >= 65536: break
            return {}
        for line in iter(input, None):
            command = line.strip()
            if command == 'capabilities':
                rid = uuid.uuid4().hex
                write(dict(type='call', id=rid, method='host.capabilities', params={}))
                row = result(rid)
                value = row.get('result') or {}
                dispatch_available = (row.get('ok') is True and value.get('protocol') == 'cindy-script/1'
                    and 'sessions.dispatch' in value.get('granted', [])
                    and any(method.get('method') == 'sessions.dispatch' and method.get('available') is True
                            for method in value.get('methods', []) if isinstance(method, dict)))
                # Fixed projections only; never print arbitrary host responses.
                emit('CAPABILITIES', ok=row.get('ok') is True, supportsDispatch=dispatch_available, liveRequestSent=sent)
            elif command == 'send':
                if sent: emit('DUPLICATE_BLOCKED'); continue
                if not dispatch_available: emit('CAPABILITY_NOT_VERIFIED'); continue
                sent = True
                rid = uuid.uuid4().hex
                emit('SUBMITTING', id=rid)
                write(dict(type='call', id=rid, method='sessions.dispatch', params=dict(message=QUESTION,
                    target_session_id=meta['targetSessionId'], idempotency_key=rid)))
                row = result(rid)
                value = row.get('result') or {}
                emit('ACCEPTED' if row.get('ok') is True and value.get('target_session_id') == meta['targetSessionId'] else 'UNKNOWN', id=rid)
            elif command == 'quit':
                write(dict(type='complete', resultText='Neon isolated admission test finished'))
                break
            else: emit('COMMANDS', choices=['capabilities','send','quit'])
    finally:
        for fd in descriptors:
            try: os.close(fd)
            except OSError: pass
        if peer is not None: peer.close()
        listener.close()
        os.unlink(address)


if __name__ == '__main__':
    try: main()
    except (Exception, KeyboardInterrupt):
        emit('STOPPED', result='UNKNOWN_OR_NOT_SENT', automaticRetries=0)
        raise SystemExit(1)
