"""Bridge the opt-in Harness preset to the project-scoped invitation gate."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import collaboration_client
import discuss
import setup_project


def handle(request):
    # Opening the helper or reading an external drive can span a relaunch.
    # Older loaded presets did not yet send the marker from the initial click.
    instance = collaboration_client.active_instance()
    if instance is None or ('studioInstance' in request and request['studioInstance'] != list(map(str, instance))):
        raise RuntimeError(collaboration_client.UNAVAILABLE)
    try:
        project = Path(request['project']).resolve(strict=True)
    except (KeyError, TypeError, OSError, ValueError, RuntimeError):
        raise RuntimeError('项目文件夹不可用。请确认原项目位置，本次未提交。') from None
    setup_project.require_registered(project, active=True)
    if collaboration_client.active_instance() != instance:
        raise RuntimeError(collaboration_client.UNAVAILABLE)
    name = request['tool']
    value = discuss.run(name, request['args'], request['id'], project,
                        host='deepseek', turn=request['turn'])
    return value if name == 'end_discussion' else json.loads(value)


if __name__ == '__main__':
    try:
        print(json.dumps(handle(json.load(sys.stdin)), ensure_ascii=False))
    except RuntimeError as error:
        print(json.dumps(dict(error=str(error)), ensure_ascii=False))
