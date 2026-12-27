"""One text-only Gemini consultation via Antigravity CLI. Requires Python 3.9+.

See https://antigravity.google/docs/cli/headless/ and
https://antigravity.google/docs/permissions/ for the stream and policy formats.
"""

from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


_MISSING = "未找到 Gemini 的 agy，请安装 Gemini 或 Antigravity CLI。"
_LOGIN = "Gemini 暂不可用，请运行「Gemini登录.command」并确认账号有可用模型。"
_TIMEOUT = "Gemini 讨论超时，未收到完整回复。"
_FAILED = "Gemini 未返回完整答复，请检查登录、网络和可用额度。"
_MODEL = re.compile(r"gemini-[0-9][a-z0-9.-]*")
_SETTINGS = {
    "agentMode": "",
    "toolPermission": "strict",
    "allowNonWorkspaceAccess": False,
    "disableSlashCommands": True,
    "useG1Credits": False,
    "showThinking": False,
    "notifications": False,
    "permissions": {
        "deny": ["read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)",
                 "command(*)", "unsandboxed(*)", "mcp(*)"]
    },
}


def _executable():
    # Do not look inside the current project or its PATH for a program to run.
    home = Path.home()
    for path in (Path("/Applications/Gemini.app/Contents/Helpers/agy"),
                 home / "Applications/Gemini.app/Contents/Helpers/agy",
                 home / ".local/bin/agy", Path("/opt/homebrew/bin/agy"),
                 Path("/usr/local/bin/agy")):
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
    return None


def _profile():
    return Path.home() / "Library/Application Support/NeonStudio/GeminiProfile"


def available() -> bool:
    """Previous model-list check only. Never open Keychain or poll a network."""
    home = _profile()
    return bool(_executable() and not home.is_symlink() and (home / "login-verified").is_file())


def status() -> str:
    if not _executable():
        return _MISSING
    return "曾验证 Gemini 登录，邀请时复核可用模型" if available() else _LOGIN


@contextmanager
def _session():
    # Keep CLI account state separate from the user's projects, settings and
    # hooks. Each CLI process works outside the profile in an empty directory.
    home = _profile()
    if home.is_symlink():
        raise RuntimeError("Gemini 专用目录不能是符号链接。")
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="studio-gemini-") as work:
        workspace = Path(work) / "room"
        workspace.mkdir(mode=0o700)
        # The isolated HOME has no login keychain. Keep agy's tokens in this profile.
        env = {"HOME": str(home), "TMPDIR": work, "LANG": "en_US.UTF-8",
               "AGY_CLI_FORCE_FILE_TOKEN_STORAGE": "1",
               "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}
        yield dict(cwd=workspace, env=env, stdout=subprocess.PIPE,
                   stderr=subprocess.DEVNULL, start_new_session=True)


def _list_models(exe, context, timeout):
    # The list depends on the current subscription. Never use the account's
    # default model (possibly a different vendor), a router, or a custom agent.
    listing = subprocess.run([exe, "models"], stdin=subprocess.DEVNULL,
                             timeout=min(15, timeout), **context)
    if listing.returncode:
        raise RuntimeError(_LOGIN)
    models = []
    for line in listing.stdout.decode("utf-8", "replace").splitlines():
        columns = line.split()
        if columns and _MODEL.fullmatch(columns[0]) and columns[0] not in models:
            models.append(columns[0])
    if not models:
        raise RuntimeError(_LOGIN)
    return models


def _choose_model(models, model=None):
    # Only automatic selection honours the environment override. A saved
    # preference must never silently switch to another model on failure.
    if model is not None:
        if not isinstance(model, str) or model not in models:
            raise RuntimeError("所选 Gemini 型号已不可用，请刷新型号列表并重新选择。")
        return model
    pinned = os.getenv("NEON_GEMINI_MODEL", "").strip()
    if pinned:
        if pinned not in models:
            raise RuntimeError("请用 agy models 列出的 Gemini 型号设置 NEON_GEMINI_MODEL。")
        return pinned
    for kind in ("flash-medium", "hydrogen-medium", "-medium", "-low", "flash"):
        for slug in models:
            if slug.endswith(kind):
                return slug
    return models[0]


def _verified_executable():
    exe = _executable()
    if not exe:
        raise RuntimeError(_MISSING)
    if not available():
        raise RuntimeError(_LOGIN)
    return exe


def models():
    """List only eligible IDs for the verified meeting profile, without a prompt."""
    exe = _verified_executable()
    try:
        with _session() as context:
            choices = _list_models(exe, context, 15)
    except subprocess.TimeoutExpired:
        raise RuntimeError("Gemini 型号查询超时，请稍后刷新。") from None
    except OSError:
        raise RuntimeError("无法读取 Gemini 型号，请检查 agy 和本地临时目录。") from None
    return {"models": choices, "default": _choose_model(choices)}


def _answer(output):
    # Only the final, successful message is public. Never return raw diagnostics,
    # intermediate steps (including reasoning), or a partial response.
    answer = None
    for line in output.splitlines():
        if not line.strip():
            continue
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            raise RuntimeError(_FAILED) from None
        if not isinstance(event, dict) or answer is not None:
            raise RuntimeError(_FAILED)
        if event.get("event") == "step_update":
            step = event.get("step_update")
            if not isinstance(step, dict):
                raise RuntimeError(_FAILED)
            if step.get("step_type") == "tool" or step.get("tool_name") or step.get("subagent_info"):
                raise RuntimeError("本次讨论仅限文字，已拒收涉及工具的 Gemini 回复。")
        elif event.get("event") == "result":
            result = event.get("result")
            if not isinstance(result, dict) or result.get("status") != "SUCCESS":
                raise RuntimeError(_FAILED)
            answer = result.get("response")
            if not isinstance(answer, str) or not answer.strip():
                raise RuntimeError(_FAILED)
    if answer is None:
        raise RuntimeError(_FAILED)
    return answer.strip()


def ask(prompt: str, timeout: float = 90, *, model=None, receipt=None) -> str:
    raise RuntimeError('旧 Gemini 邀请入口已停用；请通过运行中的工作室项目协作发起。')


def _login():
    """Interactive setup only. Never called by a discussion or status check."""
    exe = _executable()
    if not exe:
        raise RuntimeError(_MISSING)
    with _session() as context:
        print("这会打开霓虹工作室专用的 Antigravity CLI。请选择 Google 登录。")
        print("看到对话输入框后直接按 Ctrl+C 退出，程序会验证 Gemini 型号。")
        print("无需发送消息。此环境使用独立配置，CLI 可能保留讨论记录。", flush=True)
        env = dict(context["env"], TERM=os.getenv("TERM", "xterm-256color"))
        try:
            subprocess.run([exe, "--settings", json.dumps(_SETTINGS, separators=(",", ":"))],
                           cwd=context["cwd"], env=env)
        except KeyboardInterrupt:
            pass
        print("正在检查可用模型…", flush=True)
        model = _choose_model(_list_models(exe, context, 20))
        marker = _profile() / "login-verified"
        if not marker.is_file():
            marker.touch(mode=0o600, exist_ok=False)
        print("Gemini 已就绪，本次可用型号为 " + model + "。可以关闭此窗口。")


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--models"]:
            print(json.dumps(models(), separators=(",", ":")))
        elif sys.argv[1:] == ["--login"] and sys.stdin.isatty():
            _login()
        else:
            sys.exit("请在终端运行 Gemini登录.command 或用 --models 查看可选型号。")
    except RuntimeError as exc:
        sys.exit(str(exc))
    except (OSError, subprocess.TimeoutExpired):
        sys.exit("未能完成 Gemini 登录验证，请检查网络和专用目录后重试。")
