# Language resources

The Mac host selects English or Simplified Chinese at startup. The Language menu stores a preference without interrupting the current view. English is the default on non-Chinese systems. The offline preview can switch immediately because its pages contain only sample data.

- `Demo/Web` contains the original Chinese UI. For the English build, `scripts/localize.cjs` creates parallel `en-` resources in the same Web folder. Static assets are shared. Keep the originals and all English entry points together.
- `ui.json`, `life.json`, `status.json` and `help.json` map file names to source fragments. Matches are case-sensitive, longest first, and never applied to runtime content. Prefer a complete phrase, including its context for any ambiguous label. Do not change identifiers, URLs, action names, project data, or handoff protocol markers.
- `guideContent.js` provides English help. Keep IDs, links and commands in sync with the Chinese guide. Update [the English manual](../../文档/guide-en.md) when editing the English topics. The export script in scripts regenerates only the Chinese manual.
- `Demo/Native/StudioLanguage.swift` handles language preference, bundle availability and known native messages. Do not translate third-party messages or arbitrary user text by pattern matching.

From the repository root, run the following checks.

```sh
node Demo/Tests/LocalizationTests.cjs
zsh Demo/Tests/test-studio-language.command
```

To try sample scenarios, build the [offline preview](../Tests/build-language-preview.command) and open `.build/LanguagePreview.app`. If rebuilding, move your previous preview out of the way first. The preview intentionally has no live bridge.
