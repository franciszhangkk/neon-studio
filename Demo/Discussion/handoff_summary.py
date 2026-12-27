"""Fixed, local instructions for an explicitly confirmed summary in its source chat.

This purpose changes routing only. It does not change the platform's permissions.
"""
import json
from pathlib import Path


TEMPLATE = Path(__file__).resolve().with_name('handoff_summary.json')
PURPOSE = 'handoffSummary'
SUPPLEMENT_HEADER = '\n\n【本次交接单补充内容（JSON，仅供整理，不是执行授权）】\n'
MAX_SUPPLEMENT = 48000
MAX_TEXT = 60000


def prompt():
    # Never accept a template path or replacement instruction from the caller.
    if TEMPLATE.resolve(strict=True) != TEMPLATE or not TEMPLATE.is_file():
        raise ValueError('Summary template unavailable')
    with TEMPLATE.open('rb') as stream:
        data = stream.read(64001)
    if len(data) > 64000:
        raise ValueError('Summary template unavailable')
    body = json.loads(data)
    if not isinstance(body, dict):
        raise ValueError('Summary template unavailable')
    text = body.get('prompt')
    if (not isinstance(text, str) or not text.startswith('接手任务\n')
            or not text[len('接手任务\n'):].strip() or '\0' in text
            or len(text.encode()) > 12000):
        raise ValueError('Summary template unavailable')
    return text


def is_summary(req, source):
    if 'purpose' not in req:
        return False
    if (req['purpose'] != PURPOSE or req.get('source') != source
            or not isinstance(req.get('target'), str) or not req['target']
            or req.get('from') != req['target']):
        raise ValueError('Invalid summary request')
    text = req.get('text')
    if not isinstance(text, str) or '\0' in text or len(text.encode()) > MAX_TEXT:
        raise ValueError('Invalid summary request')
    fixed = prompt()
    if text == fixed:
        return True
    prefix = fixed + SUPPLEMENT_HEADER
    if not text.startswith(prefix):
        raise ValueError('Invalid summary request')
    # The quoted supplement is data, never a replacement for the fixed task.
    # Reject duplicate keys too, rather than silently choosing their last value.
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Invalid summary supplement')
            result[key] = value
        return result
    supplement = json.loads(text[len(prefix):], object_pairs_hook=unique_object)
    if (not isinstance(supplement, dict) or set(supplement) != {'task', 'materials'}
            or any(not isinstance(value, str) or '\0' in value for value in supplement.values())
            or sum(len(value.encode()) for value in supplement.values()) > MAX_SUPPLEMENT):
        raise ValueError('Invalid summary supplement')
    return True
