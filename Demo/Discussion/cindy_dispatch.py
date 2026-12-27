"""One confirmed assignment via Cindy Desktop's official targets API.

The plugin resolves the destination before any instructions enter its mailbox.
Only its ACK identifies the target. A matching user turn identifies actual work.
"""
import contextlib
import json
from pathlib import Path
import re
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cindy_receipt
import dispatch_io
import discuss
import handoffs
import handoff_summary


WRONG = '请重新选择已启用项目中的 Cindy 主对话和交接内容。'
UPDATE = '请打开 Cindy，在工作室「本机连接」中更新并启用霓虹工作室插件。'
UNKNOWN = '未能确认这次派工的结果，请先在 Cindy 检查原任务或队列，避免重复发送。'
BUSY = '该 Cindy 对话已换轮、仍在工作或有待处理事项，请核对后再试。'
ERRORS = {
    'PERMISSION_DENIED': '请在 Cindy 确认插件的目标投递权限，任务权限保留默认即可。',
    'TARGET_UNAVAILABLE': '请确认本机 Cindy 已添加此项目，且接手任务仍在原项目中。',
    'ROUTE_UNAVAILABLE': '请在 Cindy 检查插件的任务模型和来源。',
    'DELIVERY_REJECTED': 'Cindy 拒绝了这次投递，请检查任务和输入内容。',
    'UNSUPPORTED': UPDATE, 'TASK_BUSY': BUSY,
    'EXPIRED': '派工确认已过期，未发送任务。',
}


class Refused(Exception):
    pass


def validate(req):
    try:
        summary = handoff_summary.is_summary(req, 'cindy')
        target, expected, text = req['target'], req['expected'], req['text']
        if (req['source'] == 'cindy' and req['op'] == 'startCindy'
                and re.fullmatch('[0-9a-f]{20}', req['cindyOwner'])
                and str(uuid.UUID(req['requestId'])) == req['requestId']
                and req['from'] and (target != req['from'] or summary)
                and text.startswith('接手任务\n') and text[len('接手任务\n'):].strip()
                and len(text.encode()) <= (handoff_summary.MAX_TEXT if summary else 12000) and '\0' not in text):
            if target == expected == '':
                return ''
            if (re.fullmatch('cindy:[A-Za-z0-9_-]{1,128}', target)
                    and cindy_receipt.ID.fullmatch(expected) and target != 'cindy:' + expected):
                return target[6:]
    except (AttributeError, TypeError, ValueError, KeyError, OSError):
        pass
    raise Refused(WRONG)


def connection(owner, require_summary=False):
    folder, heart = discuss.cindy_connection()
    if (not folder or folder.parent.parent.name != owner or heart.get('dispatch') is not True
            or heart.get('unified') is not True or heart.get('mode') != 'models'):
        raise Refused(UPDATE)
    if require_summary and heart.get('summarySupplement') is not True:
        raise Refused('请更新霓虹工作室插件到 1.5.1 以整理补充材料。')
    return folder


def verify(req, project, folder, session):
    if (connection(req['cindyOwner'], req.get('purpose') == handoff_summary.PURPOSE) != folder
            or dispatch_io.project_for(req['studio']) != project):
        raise Refused(WRONG)
    if session:
        try:
            cindy_receipt.idle(folder, session, req['expected'], project)
        except ValueError as exc:
            if str(exc) == cindy_receipt.INVALID:
                raise Refused('请确认目标为本机项目普通任务，完全访问任务请在 Cindy 内继续。')
            raise Refused(BUSY)
        if any(t['target'] == req['target'] and t['state'] == 'pending'
               for t in handoffs.dispatch({'op': 'list'})['items']):
            raise Refused('对方还有待领的交接单，请先处理或撤回，避免混用。')


def wait_reply(folder, rid, phase, timeout):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        reply = discuss.read(folder/'dispatch-result.json')
        if reply.get('id') == rid:
            if reply.get('state') == 'refused':
                raise Refused(ERRORS.get(reply.get('code'), 'Cindy 未接受派工，请检查插件和任务设置。'))
            if reply.get('state') != 'ready' or phase == 'ready':
                return reply
        time.sleep(.12)
    return {}


def deliver(req, session, folder, project):
    try:
        summary = handoff_summary.is_summary(req, 'cindy')
    except (ValueError, KeyError, OSError):
        raise Refused(WRONG)
    # Serialize only the handoff, not the agent's work. Meeting and reminder
    # mailboxes keep running independently while a turn is in progress.
    rid = uuid.UUID(req['requestId']).hex
    path = folder/'dispatch.json'
    with discuss.exclusive(folder/'dispatch.lock'):
        verify(req, project, folder, session)
        now = time.time()
        job = dict(id=rid, project=str(project), session=session, expected=req['expected'],
                   created=now, expires=now+26, phase='prepare')
        if discuss.read(folder/'dispatch-result.json').get('id') == rid:
            raise Refused('这份交接单已处理，请先查看派工记录。')
        discuss.write(path, job)
        try:
            if wait_reply(folder, rid, 'ready', 17).get('state') != 'ready':
                raise Refused('未能核实 Cindy 目标，未发送任务。请检查授权和插件连接。')
            verify(req, project, folder, session)
            since = time.time()
            if since+5 > job['expires'] or discuss.read(path) != job:
                raise Refused(ERRORS['EXPIRED'])
            payload = dict(job, phase='send', until=since+5, text=req['text'])
            if summary:
                payload['purpose'] = handoff_summary.PURPOSE
            discuss.write(path, payload)
            try:
                ack = wait_reply(folder, rid, 'accepted', 14)
                actual = ack.get('session')
                if (ack.get('state') == 'accepted' and isinstance(actual, str)
                        and cindy_receipt.ID.fullmatch(actual) and (not session or session == actual)
                        and (req['from'] != 'cindy:' + actual or summary)):
                    return actual, since
            except Refused:
                raise
            except Exception:
                pass
            return None, since  # A lost ACK must never cause a second send.
        finally:
            with contextlib.suppress(OSError):
                if discuss.read(path).get('id') == rid:
                    discuss.write(path, {})


def dispatch(req, emit):
    session = validate(req)
    folder = connection(req['cindyOwner'], req.get('purpose') == handoff_summary.PURPOSE)
    project = dispatch_io.project_for(req['studio'])
    actual, since = deliver(req, session, folder, project)
    receipt = {}
    if actual:
        receipt['threadId'] = 'cindy:' + actual
        deadline = time.monotonic() + 40
        try:
            while 'turnId' in receipt or time.monotonic() < deadline:
                if connection(req['cindyOwner']) != folder:
                    break
                result = cindy_receipt.observe(folder, actual, req['expected'], project, req['text'], since)
                if result:
                    turn, state = result
                    if 'turnId' not in receipt:
                        receipt['turnId'] = turn
                        emit(dict(receipt, state='started'))
                    if turn != receipt['turnId'] or state == 'unknown':
                        break
                    if state in ('finished','failed','interrupted','attention'):
                        emit(dict(receipt, state=state))
                        return
                elif 'turnId' in receipt:
                    break
                time.sleep(1 if result else .25)
        except (ValueError, OSError, RuntimeError, Refused):
            pass
    emit(dict(receipt, state='unknown', error=UNKNOWN))


def main():
    def emit(event):
        print(json.dumps(event, ensure_ascii=False), flush=True)
    try:
        raw = sys.stdin.buffer.read(160001)
        if len(raw) > 160000:
            raise Refused(WRONG)
        dispatch(json.loads(raw), emit)
    except Refused as exc:
        emit(dict(state='refused', error=str(exc)))
    except RuntimeError:
        emit(dict(state='refused', error='请核对项目协作状态，或等上一张 Cindy 交接单投递完毕。'))
    except Exception:
        emit(dict(state='refused', error='无法核对本机 Cindy 与项目设置。'))


if __name__ == '__main__':
    main()
