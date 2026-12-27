"""Common project checks and bounded, private stdio for native dispatch workers."""
import contextlib
import json
import os
import select
import subprocess
import time

import project_registry


def project_for(studio):
    # Manual dispatch/approvals have their own permission. Disabling automatic
    # meetings must not revoke them, and enabling meetings must not grant them.
    return project_registry.project_for(studio)


def worker_env(home):
    # Do not inherit the launching agent's session identity, access tokens or cwd.
    return {'HOME':str(home),'PATH':'/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin',
            'LANG':'en_US.UTF-8', **{k:os.environ[k] for k in ('TMPDIR','USER','LOGNAME') if k in os.environ}}


class StdioWorker:
    def __init__(self, args, project, env):
        self.proc = subprocess.Popen(args, cwd=project, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=subprocess.DEVNULL, env=env, bufsize=0)
        self.seq = 0
        self.buffer = bytearray()

    def close(self):
        approvals = getattr(self, 'approvals', None)
        if approvals:
            with contextlib.suppress(Exception):
                approvals.invalidate(answer=True)
        with contextlib.suppress(OSError):
            self.proc.stdin.close()
        try:
            self.proc.wait(timeout=4)
        except subprocess.TimeoutExpired:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()
        self.proc.stdout.close()

    def send(self,obj):
        line=(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n').encode()
        while line:
            n=self.proc.stdin.write(line)
            if not n:
                raise ConnectionError()
            line=line[n:]

    def read(self,until):
        approvals = getattr(self, 'approvals', None)
        # A busy provider may keep stdout readable indefinitely. Process a
        # bounded batch of host frames, then give the UI a turn. Drain complete
        # frames already read (at most one 64 KiB chunk) before the click, so
        # cached cancellation notices cannot be overtaken by a decision.
        if approvals and getattr(self, '_approval_frames', 0) >= 64 and b'\n' not in self.buffer:
            self._approval_frames = 0
            self.read_control(approvals)
        while b'\n' not in self.buffer:
            approvals = getattr(self, 'approvals', None)
            if approvals:
                approvals.expire()
            # Interactive waits have their own finite lifetime. They must not
            # consume an RPC's ordinary 35-second response budget.
            left=until-time.monotonic() if until is not None and not (approvals and approvals.pending) else None
            if left is not None and left<=0:
                raise TimeoutError()
            streams = [self.proc.stdout] + ([approvals.control.fd] if approvals else [])
            ready = select.select(streams, [], [], min(left, 1) if left is not None else (1 if approvals else None))[0]
            if self.proc.stdout not in ready:
                if approvals:
                    self.read_control(approvals)
                # A polling interval is not the RPC deadline. In particular,
                # SDK initialization runs before an approval bridge exists.
                # Recompute the remaining budget at the top of the loop.
                continue
            # Provider frames win over simultaneous clicks. Cancellation and
            # terminal notifications are consumed before any later decision.
            chunk=os.read(self.proc.stdout.fileno(),65536)
            if not chunk or len(self.buffer)>24*1024*1024:
                raise ConnectionError()
            self.buffer.extend(chunk)
        line,_,self.buffer=self.buffer.partition(b'\n')
        self._approval_frames = getattr(self, '_approval_frames', 0) + 1
        return json.loads(line)

    def read_control(self, approvals):
        try:
            approvals.expire()
            if select.select([approvals.control.fd], [], [], 0)[0]:
                approvals.control.receive()
            approvals.control.drain(approvals.decide)
        except Exception:
            approvals.invalidate(answer=True)
            raise
