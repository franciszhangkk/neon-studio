"""Upgrade only recognized Harness copies. Never edit its profile or create a grant."""
from pathlib import Path

import setup_project as setup


SOURCE = Path(__file__).resolve().parent
DESCRIPTOR = 'deepseek_host.mjs'
ENTRY = 'deepseek_host.py'

# SHA-256 of the entire files copied by the feec1f8, ca7367d and 2817914
# installers. A familiar prompt or file name does not establish authorship.
ORIGINALS = frozenset({
    'a9eb7860beb09ddbf380e3fd4706adde4e5c33ab06fa41a4ba6fc7f8a10fc35d',
    'd352f2085c25ac39b69bdb1091745fd340518e12158d42d5707fa2804dda1aed',
    '6fc267327c9cdfac2db1e08e11d54c86c7564efd50a4a95569de1bbcd1fcfae6',
})
# An intermediate update changed only the instructions, not the Python client.
EARLIER = {
    DESCRIPTOR: ORIGINALS | {
        '114bbad5e0068d3f1f43ec429086a5e63c50f322b9186de6a806b8e68b543bf1',  # v3 preview
        '0101879f606f17483b05bac2c9141421e8345616a79139dcd1af15b20b28719a',  # v2 candidate
        '2782fee53c462aba9a888e2bf44005fdfd4282f191e45e0ca3d622caef24cf70',
        'f90df1281b72e9cb5273a13c546b4b941ad265b66c261d3f53eac3ac8ce14b42',
        '9cff691636ba034e26af778d64afa9d750ad2f1e37f19cfb3c577758f136d789',
    },
    ENTRY: {
        '461ad58bdc7a00bd9581e6c7a34b8bbc256d23ebcc475b09116987811ca3160e',  # v3 preview
        'acfcff16c99e78d8cb9d93b051d2399be312507f5ea14158f9ceb201e378621d',
        'bbcc22d8ecc122a3e0666885700ce52d2934404b77a9859f2a168caf6201f277',
    },
    'discuss.py': {
        '5033c8b834c1f030a20b8e13a0c10aed11e861c65ba28ae3019659199de310c0',  # v3 preview
        'a5b44e041a6689107cb9816c0015d6aaa808ea4e40c6b862339e2d9f0d1036ee',  # e0fdcb5
        'ff0684ddd06632468514b99d635cb9ebc20df1331fba2921f0b76326fbf4c2ca',  # v2 candidate
        '301cc86eb1aff5643be2bf40087d8044fa1e2657ecd762cb8a10cf65e1fc6ce8',
        '023bb0215067c6b0a55ba86de3a125e3a4655edb1f49c21b475967bedfc57c92',
        '361049bc271d9d8d8a502b908f558764bea81c4ede94c4bcf452cee424457d28',
    },
    'setup_project.py': {
        'e754cf519530ceb317b6c90a4fb126db156cfc14059218f55c2854488ec53a1f',  # v3 preview
        '8deb0ae760122615dbfa5993f9045130eb56e02fc9ea8db361537f12182a76e8',  # v3 preview
        'e41944dce54cc7c3c851cc591582a683943f398ca244833e7ccb2067470d1368',  # 1.8.5
        'fde898305d50f13fbf7849ac9a38f3220d770f65345e82222ca747a4d301fce7',  # eccd33f, 1.8.9–14
        '2653709ea418207650715043ca28602b0f61972034afe82f976e3650b8a6db50',  # v2 candidate
        '3e92dd955d35361e9e44d64efda09bfca73c2c622658e3a0931ca21f71cbba76',
        '055d969eaf474cfee66c952d3ec6adb5a70c2df7923c791a4e060aed72a7de38',
        '0ae8a1c82d0a7b4de827321c936efe747f029e0153bab96794e0684145c0ba60',
    },
    'collaboration_client.py': {'9826c880dda68fd71e411a58d0e50b95f29c4cd09d2937fee42549a995164701'},
    'collaboration_context.py': {'57014b869b25656e3bb900895771266716c61a60d94ee5221dae07506d375550'},
    'project_registry.py': {'17d23622de4dec193bf83fe214b3f08334533fb257bbd5fa0fd7dccb4f19f1c0'},
    'replies.py': {
        '82b6c9d3098da014000a417cfba8261495ce37c8f4d00a4ac9cf2c900b59e6b3',  # v3 preview
        'da88670f1f4a132bf6a349275d3d58c543a96acfb6d1f5665d008a67e57f95f5',
        '78878d15fb414a5aa28ddfdcd676bc4682dffdc8647dbf1212bcad0e983c690f',  # v3 preview
    },
    'gemini.py': {
        '5cd988bbe62e8554791269be24505b0a37985602246b1c465bb188e35284779a',
        '92de1e80dba473c320a69623db911841448266272e656f1392e86e7e4e7bc966',
    },
    'codex_guest.py': {'74e9f37a080d1f5abed0d15002dfe2e60f2ca6cfee14c4a9130832c5808f0700'},
    'deepseek.cjs': {'d8bff5b204873cf7abd11aefc422d5bd79c78c5f6db55f08a56d8469fe89ecd7'},
}
# Check all direct imports plus the local inbox's lazy imports. A partial
# installation must not claim success while status or explicit pickup is broken.
CONNECTOR = ('gemini.py', 'codex_guest.py', 'project_registry.py', 'handoffs.py',
             'collaboration_client.py', 'setup_project.py', 'discuss.py', ENTRY, DESCRIPTOR)
INSTALL = ('collaboration_context.py', 'collaboration_policy.py', 'deepseek.cjs', 'replies.py') + CONNECTOR
# Loaded Harness sessions retain the previous JS and launch Python by name.
# Disable both entry points if a complete update cannot be verified.
DISABLED = {
    ENTRY: 'print(\'{"error":"请重新安装霓虹工作室预设并重启 DeepSeek。"}\')\n',
    DESCRIPTOR: "export const name='neon-studio';\nexport const inject=[];\nexport function apply(){}\n",
}
ERRORS = (OSError, RuntimeError, ValueError)


def _known(name, text):
    return text is not None and (text == DISABLED.get(name) or setup.digest(text) in EARLIER.get(name, ()))


def update(target, *, installing=False):
    """Preflight before mutation. An explicit install may add files, never clobber custom ones."""
    changes = {}
    for name in INSTALL if installing else CONNECTOR:
        path = target / name
        old = setup.contents(path)
        new = (SOURCE / name).read_bytes().decode('utf-8')
        if old == new:
            continue
        if not _known(name, old) and not (old is None and installing):
            raise ValueError('预设文件缺失或经过修改，未覆盖。')
        changes[name] = (old, new)
    if not changes:
        return
    # Publish the Python gate before exposing the new descriptor. Close
    # the old Python entry first so cached JS cannot use a partial upgrade.
    if ENTRY in changes and changes[ENTRY][0] is not None:
        old, new = changes[ENTRY]
        setup.replace_rule(target / ENTRY, old, DISABLED[ENTRY])
        changes[ENTRY] = (DISABLED[ENTRY], new)
    for name, (old, new) in changes.items():
        setup.replace_rule(target / name, old, new)


def clean_preset(home):
    """Return False when reinstall/review is needed. No new preset or profile changes."""
    target = Path(home) / '.local/share/neon-dsh/studio'
    try:
        descriptor = setup.contents(target / DESCRIPTOR)
        if descriptor is None:
            return True
        if not _known(DESCRIPTOR, descriptor) and descriptor != (SOURCE / DESCRIPTOR).read_text():
            # Preserve a custom descriptor and everything it references.
            return 'discussion_status' not in descriptor
    except ERRORS:
        return False
    try:
        update(target)
        return True
    except ERRORS:
        # Only disable original entry points. Never rewrite an unknown module,
        # a link, or an edited copy. Keep warning until the preset is repaired.
        for name, disabled in DISABLED.items():
            try:
                path = target / name
                old = setup.contents(path)
                if _known(name, old):
                    setup.replace_rule(path, old, disabled)
            except ERRORS:
                pass
        return False
