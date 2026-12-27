"""Zero-model Python control for eof_stdio.cjs; never submits a question."""
import array,fcntl,json,os,select,socket,sys,time
from pathlib import Path
root,nonce,target,schedule=sys.argv[1:]
def emit(event,**data):print(json.dumps(dict(event=event,**data)),flush=True)
sock=socket.socket(socket.AF_UNIX);sock.bind(root+'/admission.sock');os.chmod(root+'/admission.sock',0o600);sock.listen(1)
emit('LISTENING',pid=os.getpid());peer,_=sock.accept();sock.close();peer.setblocking(False)
while True:
 try:data,anc,flags,_=peer.recvmsg(65536,128);break
 except BlockingIOError:time.sleep(.002)
fds=[]
for level,kind,payload in anc:
 if level==socket.SOL_SOCKET and kind==socket.SCM_RIGHTS:
  a=array.array('i');a.frombytes(payload);fds.extend(a)
while b'\n' not in data:data+=peer.recv(4096)
line,remainder=data.split(b'\n',1);meta=json.loads(line)
while len(remainder)<9:
 try:remainder+=peer.recv(9-len(remainder))
 except BlockingIOError:time.sleep(.002)
assert len(fds)==2 and remainder==b'released\n'
r,w=fds
for fd in fds:os.set_blocking(fd,False);os.set_inheritable(fd,False)
fcntl.fcntl(w,73,1)
emit('READY',helperPID=meta['pid'])
for command in sys.stdin:
 if command.strip()=='capabilities':
  os.write(w,json.dumps(dict(protocol='cindy-script/1',type='call',id='test',method='host.capabilities',params={})).encode()+b'\n')
  try:part=os.read(r,1);emit('IMMEDIATE_READ',count=len(part))
  except BlockingIOError as e:part=b'';emit('IMMEDIATE_READ',errno=e.errno)
  answer=part;deadline=time.monotonic()+2
  while b'\n' not in answer and time.monotonic()<deadline:
   if select.select([r],[],[],.2)[0]:
    part=os.read(r,65536)
    if not part:emit('REJECTED',code='closed');break
    answer+=part
  else:emit('CAPABILITIES' if b'\n' in answer else 'REJECTED')
 elif command.strip()=='quit':
  os.write(w,json.dumps(dict(protocol='cindy-script/1',type='complete',resultText='EOF diagnostic')).encode()+b'\n');break
for fd in fds:os.close(fd)
peer.close();sock.close()
