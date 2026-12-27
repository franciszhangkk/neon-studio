# Private Python runtime for the Cindy build

`embed-python.py --app .build/<candidate>.app` prepares an arm64 CPython 3.13.18
runtime from Python Build Standalone release `20261215`. `--offline` requires the
already-verified archive in `.build/cindy-python-cache`. The version, URL, exact
size and SHA-256 are pinned in `python-runtime.json`; neither the builder nor the
distributed App selects a moving “latest” release.

The interpreter is the real executable
`Contents/Resources/Python/bin/python3`. Standard-library files, extension
modules and libpython live below that private directory. No symlinks, system
installation, shell PATH modification, pip bootstrapping or player-side download
are required. The builder only accepts App candidates below this project's
`.build` directory. The plugin build must also define `STUDIO_BUNDLED_PYTHON` so
missing or damaged bundled files cannot silently fall back to a different Python.
`Contents/Resources/BundledPython.required` provides the equivalent signal to
the two optional login/approval command launchers.

The upstream archive is 22,986,874 bytes. This configuration removes pip and all
site-packages, ensurepip, IDLE/Tk, development headers/static libraries, manual
pages, Python's test packages and redundant command aliases. It keeps the Python
standard library needed by the existing collaboration scripts, including
`unittest` for isolated package validation. It is a private application runtime,
not a general-purpose Python installation for user packages.

The private distribution lives in Resources because it includes Python source
and license text as well as native code. Placing the whole tree in Frameworks
causes macOS bundle signing to treat ordinary text files as nested code.
All included Mach-O files are checked for arm64 architecture and portable library
references, ad-hoc signed, and individually verified. The containing App must be
signed afterwards. These checks are not Apple Developer ID signing,
notarization, or a claim that Gatekeeper behavior on a new Mac has been tested.

The build probe uses an empty executable search path and deliberately invalid
`PYTHONHOME`/`PYTHONPATH`. It checks the bundled prefix, isolated mode, SQLite,
SSL initialization, ctypes, a local socket pair, and a child process launched
through the bundled `sys.executable`. It performs no network request, model task
or user-data access. A separate relocation check should copy the runtime to a
path containing spaces and non-ASCII characters and repeat this probe.

## Provenance and license notices

The unmodified CPython `lib/python3.13/LICENSE.txt` is retained from the pinned
archive. `python-licenses/` contains the upstream build project's root LICENSE
texts and `python-licenses.rst` at commit
`e71e6429170678ded6b7c5033cb9a71254df6260`, corresponding to release `20261215`.
`python-licenses/sources.json` records every exact source URL and SHA-256. These
notices form an upstream superset: retaining a text does not mean every optional
dependency it discusses is present in the trimmed runtime. The builder verifies
these files and copies them into `Contents/Resources/Python/licenses`.

Upstream references:

- https://github.com/astral-sh/python-build-standalone/releases/tag/20261215
- https://gregoryszorc.com/docs/python-build-standalone/main/running.html

Update Python, its compiled dependencies and the lock together when upstream
security fixes are released, then rerun the collaboration and relocated-package
tests. The App does not add a permanently running Python service merely by
bundling the interpreter; its existing request/process lifecycle still applies.
