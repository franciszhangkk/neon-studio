"""Strict, read-only validation for the native coordinator. Never starts a provider."""
import json
from pathlib import Path
import re
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import collaboration_policy
import discuss
import setup_project

PACKET = frozenset(('protocol', 'epoch', 'requestId', 'name', 'args', 'host', 'project', 'thread', 'turn'))
MAX_BYTES = 32768
ERROR = '项目协作未授权、连接器未更新或参数不可用。'


def unique(pairs):
    value = dict(pairs)
    if len(value) != len(pairs):
        raise ValueError('duplicate fields')
    return value


def nonfinite(_):
    raise ValueError('nonfinite number')


def identifier(value):
    return isinstance(value, str) and str(uuid.UUID(value)) == value.lower()


def check(request):
    if not isinstance(request, dict):
        raise ValueError('invalid request')
    if request.get('name') == 'validate_answer':
        if set(request) != {'name', 'text'}:
            raise ValueError('invalid answer')
        return dict(text=discuss.clean(request['text'], 2400))
    if (set(request) != PACKET or type(request['protocol']) is not int or request['protocol'] != 1
            or not identifier(request['epoch']) or not identifier(request['requestId'])
            or not isinstance(request['host'], str) or request['host'] not in discuss.HOSTS
            or not isinstance(request['project'], str) or not request['project'].startswith('/')
            or any(ord(c) < 32 for c in request['project'])
            or not isinstance(request['name'], str)
            or request['name'] not in ('discussion_status', 'ask_colleague', 'end_discussion')
            or not isinstance(request['args'], dict)):
        raise ValueError('invalid request')
    name, args = request['name'], request['args']
    metadata = request['thread'], request['turn']
    if not (name == 'discussion_status' and not args and metadata == (None, None)) and not all(
            isinstance(value, str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', value) for value in metadata):
        raise ValueError('invalid turn metadata')
    project = collaboration_policy.canonical_project(request['project'])
    setup_project.require_registered(project, active=True)
    policy = collaboration_policy.require_allowed(project, request['host'])
    result = dict(policy=policy)
    if name == 'discussion_status':
        if args:
            if set(args) != {'features', 'reason'}:
                raise ValueError('invalid assessment')
            assessment = discuss.assess(args, dict(availableProviders=[], allowedProviders=[], paused=True,
                conditions=policy['conditions']), request['host'], request['thread'], request['turn'])
            result.update(flags=assessment['flags'], reason=assessment['reason'], grade=assessment['grade'],
                          independent=bool(assessment['limit']))
    elif name == 'ask_colleague':
        if (set(args) != {'provider', 'mode', 'topic', 'question'}
                or not isinstance(args['mode'], str) or args['mode'] not in ('B', 'C')
                or not isinstance(args['provider'], str) or args['provider'] not in discuss.HOSTS
                or args['provider'] == request['host']):
            raise ValueError('invalid invitation')
        collaboration_policy.require_allowed(project, request['host'], args['provider'])
        result.update(topic=discuss.clean(args['topic'], 80), question=discuss.clean(args['question'], 1600))
    else:
        if set(args) != {'conclusion'}:
            raise ValueError('invalid conclusion')
        conclusion = discuss.clean(args['conclusion'], 800)
        if conclusion.startswith(('@handoff', '@inbox', '@grade')):
            raise ValueError('local compatibility command was not normalized')
        result['conclusion'] = conclusion
    return result


def decode(raw):
    if not isinstance(raw, bytes) or not raw or len(raw) > MAX_BYTES:
        raise ValueError('invalid packet size')
    return check(json.loads(raw, object_pairs_hook=unique, parse_constant=nonfinite))


if __name__ == '__main__':
    try:
        raw = sys.stdin.buffer.read(MAX_BYTES + 1)
        print(json.dumps(dict(ok=True, **decode(raw)), ensure_ascii=False, allow_nan=False))
    except Exception:
        print(json.dumps(dict(ok=False, error=ERROR), ensure_ascii=False))
        sys.exit(1)
