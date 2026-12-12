This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Model Assets Setup

`assets/models/` is **git-ignored** and not present in a fresh clone. The app imports these files directly (Metro `require(...)` + static JSON imports), so **the build will fail until you download them**. Before running anything, ask the user to confirm the models are present, and if `assets/models/` is missing, remind them to download **both** the Supertonic ONNX models and the Moonshine GGUF described below.

Required layout:

```text
assets/models/
├── moonshine-base-q8_0.gguf          # Moonshine base ASR (Q8_0 GGUF)
└── supertonic/
    ├── duration_predictor.onnx
    ├── text_encoder.onnx
    ├── vector_estimator.onnx
    ├── vocoder.onnx
    ├── tts.json
    ├── unicode_indexer.json
    └── voice_styles/{F1..F5,M1..M5}.json
```

### 1. Supertonic ONNX TTS (`assets/models/supertonic/`)

Source: [Supertone/supertonic](https://huggingface.co/Supertone/supertonic). The repo stores files under `onnx/` and `voice_styles/`; flatten `onnx/` into `assets/models/supertonic/` and keep `voice_styles/` as a subfolder.

```powershell
# Clone the model repo (Git LFS), then copy the ONNX + config files into place.
git clone https://huggingface.co/Supertone/supertonic "$env:TEMP\supertonic"
New-Item -ItemType Directory -Force -Path "assets\models\supertonic\voice_styles" | Out-Null
Copy-Item "$env:TEMP\supertonic\onnx\*" "assets\models\supertonic\" -Force
Copy-Item "$env:TEMP\supertonic\voice_styles\*" "assets\models\supertonic\voice_styles\" -Force
```

Equivalent direct downloads from `https://huggingface.co/Supertone/supertonic/resolve/main/onnx/<file>` apply to all four `.onnx` files plus `tts.json` and `unicode_indexer.json`; voice styles come from `.../main/voice_styles/<F1..M5>.json`.

### 2. Moonshine ASR GGUF (`assets/models/moonshine-base-q8_0.gguf`)

Source: [handy-computer/moonshine-base-gguf](https://huggingface.co/handy-computer/moonshine-base-gguf) (Q8_0, ~74 MB).

```powershell
Invoke-WebRequest `
  -Uri "https://huggingface.co/handy-computer/moonshine-base-gguf/resolve/main/moonshine-base-Q8_0.gguf" `
  -OutFile "assets\models\moonshine-base-q8_0.gguf"
```

> Keep the downloaded filename exactly `moonshine-base-q8_0.gguf` (lowercase) to match the expected asset name.

### Verify

```powershell
Get-ChildItem -Recurse -File assets\models | Select-Object FullName, Length
```

Do **not** commit anything under `assets/models/`; it is intentionally ignored via `.gitignore` (`/assets/models/`). Never add the weights to git.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
