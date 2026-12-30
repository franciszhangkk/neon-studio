"""Run isolated collaboration regressions with the bundled interpreter.

Fixtures and mocks only: no real model task, project registration or App launch.
"""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--python', type=Path, default=ROOT / '.build/StudioPluginCandidate.app/Contents/Resources/Python/bin/python3')
parser.add_argument('--report', type=Path, default=ROOT / '.build/bundled-python-tests.json')
parser.add_argument('--suite', action='append', help='Run only the named existing fixture suite (repeatable)')
args = parser.parse_args()
source_runtime = args.python.resolve(strict=True)
tests = [ROOT / 'Demo/Discussion' / name for name in (
    'test_setup_project.py', 'test_connector_session.py', 'test_preset_cleanup.py',
    'test_discuss.py', 'test_deepseek_host.py', 'test_python_connectors.py', 'test_deepseek_dispatch.py',
    'test_codex_dispatch.py', 'test_dispatch_approvals.py', 'test_handoffs.py',
    'test_replies.py', 'test_collaboration_client.py', 'test_collaboration_context.py',
    'test_cindy_receipt.py', 'test_gemini.py')]
tests.extend(ROOT / 'Demo/CindyBridge' / name for name in ('test_dispatch.py','test_initiator.py'))
if args.suite:
    tests = [test for test in tests if test.name in args.suite]
    if len(tests) != len(set(args.suite)):
        raise SystemExit('Unknown or ambiguous fixture suite')
results = []
runner = ('import pathlib,runpy,sys; file=sys.argv.pop(); '
          'sys.path.insert(0,str(pathlib.Path(file).parent)); '
          'runpy.run_path(file,run_name="__main__")')
with tempfile.TemporaryDirectory(prefix='neon-runtime-tests-') as home:
    home = Path(home).resolve()
    # Legacy fake CLIs do not all pass -B to their Python subprocesses. Keep
    # their caches away from the immutable, signed production candidate.
    copied = home / '内置 Python 测试'
    shutil.copytree(source_runtime.parent.parent, copied)
    runtime = copied / 'bin/python3'
    environment = dict(os.environ, HOME=str(home), PYTHONDONTWRITEBYTECODE='1')
    # Package relocation tests cover hostile Python environment variables.
    # Legacy fake CLI fixtures may launch without -I, unlike production helpers.
    environment.pop('PYTHONHOME', None)
    environment.pop('PYTHONPATH', None)
    for test in tests:
        result = subprocess.run([str(runtime), '-I', '-B', '-c', runner, str(test)],
                                env=environment, text=True, capture_output=True, timeout=120, cwd=ROOT)
        output = result.stdout + result.stderr
        counts = re.findall(r'Ran (\d+) tests?', output)
        item = dict(test=str(test.relative_to(ROOT)), passed=result.returncode == 0,
                    tests=int(counts[-1]) if counts else None)
        results.append(item)
        print(json.dumps(item), flush=True)
        if result.returncode:
            print(output[-6000:], flush=True)
    report = dict(python=str(source_runtime), realModelTasks=0, isolatedHome=True,
                  runtimeCopiedForTesting=True,
                  allPassed=all(item['passed'] for item in results),
                  totalTests=sum(item['tests'] or 0 for item in results), suites=results)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    if not report['allPassed']:
        raise SystemExit(1)
