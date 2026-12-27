"""Bridge the opt-in Harness preset to the project-scoped invitation gate."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import discuss
import setup_project


def handle(request):
    project = Path(request['project']).resolve(strict=True)
    setup_project.require_registered(project)
    name = request['tool']
    value = discuss.run(name, request['args'], request['id'], project,
                        host='deepseek', turn=request['turn'])
    return value if name == 'end_discussion' else json.loads(value)


if __name__ == '__main__':
    try:
        print(json.dumps(handle(json.load(sys.stdin)), ensure_ascii=False))
    except RuntimeError as error:
        print(json.dumps(dict(error=str(error)), ensure_ascii=False))
