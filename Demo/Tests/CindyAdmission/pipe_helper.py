#!/usr/bin/env python3
"""Transfer official script pipes, never receive or construct model input.

Must be launched by Cindy's public cindy-script/1 runner using `exec`.
After handoff the process holds only a liveness socket, no stdin/stdout copies.
"""
import argparse
import array
import ctypes
import json
import os
import socket
import stat
import sys

PHASE = 'STARTUP'


def peer_uid(peer):
    uid, gid = ctypes.c_uint(), ctypes.c_uint()
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.getpeereid(peer.fileno(), ctypes.byref(uid), ctypes.byref(gid)) != 0:
        raise OSError('peer credentials unavailable')
    return uid.value


def main():
    global PHASE
    p = argparse.ArgumentParser()
    p.add_argument('--socket', required=True)
    p.add_argument('--nonce', required=True)
    args = p.parse_args()
    PHASE = 'PRIVATE_DIRECTORY'
    parent = os.path.dirname(args.socket)
    info = os.stat(parent, follow_symlinks=False)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
        raise ValueError('private scope required')
    PHASE = 'PRIVATE_SOCKET'
    info = os.stat(args.socket, follow_symlinks=False)
    if not stat.S_ISSOCK(info.st_mode) or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600:
        raise ValueError('private socket required')
    # Do not over-read official responses that the receiver must consume.
    PHASE = 'READ_START'
    raw = bytearray()
    while len(raw) < 65536:
        part = os.read(0, 1)
        if not part: raise ValueError('missing official start')
        raw += part
        if part == b'\n': break
    PHASE = 'PARSE_START'
    start = json.loads(raw)
    PHASE = 'START_PROTOCOL'
    # The official runner sends the legacy spelling in its initial frame,
    # before the first caller frame selects the public cindy-script/1 name.
    if start.get('protocol') not in ('cindy-script/1','xdt-maker-script/1') or start.get('type') != 'start':
        raise ValueError('unexpected official protocol')
    PHASE = 'BOUND_CONTEXT'
    context = start.get('context', {})
    if not all(isinstance(context.get(k), str) and context[k] for k in ('scheduleId', 'targetSessionId', 'runId')):
        raise ValueError('bound target required')
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as peer:
        PHASE = 'CONNECT_RECEIVER'
        peer.settimeout(5)
        peer.connect(args.socket)
        PHASE = 'RECEIVER_OWNER'
        if peer_uid(peer) != os.getuid():
            raise ValueError('wrong receiver owner')
        packet = dict(nonce=args.nonce, pid=os.getpid(), **{k:context[k] for k in ('scheduleId', 'targetSessionId', 'runId')})
        data = json.dumps(packet, separators=(',', ':')).encode() + b'\n'
        PHASE = 'TRANSFER_FDS'
        if peer.sendmsg([data], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', [0, 1]))]) != len(data):
            raise ValueError('incomplete handoff')
        PHASE = 'RELEASE_FDS'
        os.close(0)
        os.close(1)
        peer.sendall(b'released\n')
        # No callback, reconnect, retry, stdout restoration or model input.
        peer.settimeout(125)
        PHASE = 'WAIT_RECEIVER_CLOSE'
        peer.recv(1)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        # Fixed stage only: no host context, command, nonce or raw exception.
        print('NEON_PIPE_FAILED:'+PHASE, file=sys.stderr, flush=True)
        raise SystemExit(1)
