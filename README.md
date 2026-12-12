# EDITH

**EDITH** is an offline-first, on-device AI assistant for Android built with **Expo (SDK 58)** and **React Native**. It runs local GGUF large language models via `llama.rn`, synthesizes speech locally with **Supertonic** ONNX neural TTS models via `onnxruntime-react-native`, executes a multi-step tool-calling agent over Android system APIs and document parsers, connects to remote **MCP (Model Context Protocol)** servers, and ships with four native Android home-screen widgets.

---

## Features

### On-Device LLM Inference (`llama.rn`)
- Load any local `.gguf` model directly from device storage via the system document picker (`src/context/ai.tsx`).
- Automatically detects context window sizes from GGUF metadata (`general.architecture` / `*.context_length`), supports GPU layer offloading, and lets you tune inference parameters and context/thinking budgets in **Model Settings**.
- Parses streaming reasoning blocks across `<think>`, `<thought>`, `[THINK]`, and `<|channel>thought` tag formats with a configurable thinking token budget.
- Persists chat sessions and recent model entries locally (`src/storage/chat-history.ts`, `src/storage/recent-models.ts`).

### Voice Input & Local Neural TTS
- **Speech-to-Text:** Live streaming voice recognition via `expo-speech-recognition` driving `expo-thinking-orbs` amplitude and a 34-bar waveform visualizer (`src/hooks/use-voice-session.ts`, `src/components/voice-sheet.tsx`).
- **On-Device Neural TTS:** Runs the **Supertonic** ONNX pipeline (`duration_predictor.onnx`, `text_encoder.onnx`, `vector_estimator.onnx`, `vocoder.onnx`) inside `onnxruntime-react-native` (`src/tts/loader.ts`, `src/tts/AudioGenerator.ts`) and plays 44.1 kHz WAV output with `expo-audio`.
- **10 Voice Presets:** Five female (`F1`–`F5`) and five male (`M1`–`M5`) voice styles, previewable and selectable in **Customization** (`src/app/customization.tsx`).

### Multi-Step Tool-Calling Agent (35 Built-In Tools)
`Agent` (`src/agent/core/agent.ts`) executes an autonomous multi-step tool-calling loop (default `maxSteps = 8`) over `LlamaContext` and `ToolRegistry` (`src/agent/tools/registry.ts`). Built-in tools (`src/agent/tools/apps.ts`, `src/agent/core/tools.ts`) cover:

| Category | Tools |
| --- | --- |
| **Installed Apps** | `get_installed_apps`, `open_app`, `get_app_info`, `check_app_installed` |
| **Device & System** | `get_device_info`, `get_battery_status`, `set_brightness`, `set_volume`, `toggle_flashlight`, `share_content`, `open_url`, `set_alarm`, `set_timer` |
| **Contacts & Comms** | `get_contacts`, `get_contact_info`, `make_phone_call`, `send_sms`, `send_email`, `share_contact` |
| **Notifications** | `get_notifications`, `dismiss_notification`, `create_notification`, `get_notification_history` |
| **Calendar & Reminders** | `get_calendar_events`, `get_upcoming_events`, `create_calendar_event`, `create_reminder` |
| **Files & Documents** | `pick_file`, `get_file_info`, `read_pdf`, `read_docx`, `read_xlsx`, `read_csv`, `read_txt`, `search_file_content` |

Native document parsing on Android is powered by `com.tom-roush:pdfbox-android:2.0.27.0` (PDF) and `org.apache.poi:poi-ooxml:5.2.5` (Word/Excel). All tools can also be inspected and manually invoked from the **Tools** screen (`src/app/tools.tsx`).

### Remote MCP (Model Context Protocol) Servers
- Add, enable/disable, and sync remote HTTP MCP servers from the **MCP Servers** screen (`src/app/mcp.tsx`, `src/agent/mcp/`).
- Supports unauthenticated endpoints, Bearer tokens, custom headers, and OAuth 2.0 (with metadata probing, token refresh, and `expo-web-browser` redirect handling).
- Discovered remote tools are dynamically registered into `ToolRegistry` alongside built-in Android tools.

### Native Android Home-Screen Widgets & Telemetry
- **4 Home-Screen Widgets** (`plugins/withHomeWidget.js`): `EdithHomeWidgetProvider`, `EdithCompactWidgetProvider`, `EdithStatusWidgetProvider`, and `EdithActionsWidgetProvider` with light/dark theming, live device RAM snapshots, and `edith://?widgetAction=...` deep links (`chat`, `voice`, `newChat`, `tools`, `mcp`, `customization`, `modelSettings`, `settings`).
- **Live System Telemetry** (`plugins/withSystemStats.js`, `src/hooks/use-system-stats.ts`, `src/components/resource-gauges.tsx`): SVG arc gauges displaying CPU %, GPU %, device/app RAM usage, low-memory state, and thermal status.

---

## Tech Stack

| Layer | Libraries / Modules |
| --- | --- |
| **Framework** | Expo SDK 58 (`~58.1.2`), Expo Router (`~58.0.35`), React `19.3.0`, React Native `0.88.2` (New Architecture + React Compiler) |
| **On-Device AI** | `llama.rn`, `onnxruntime-react-native`, Supertonic ONNX TTS models |
| **Voice & Audio** | `expo-speech-recognition`, `expo-audio`, `react-native-audio-api`, `expo-thinking-orbs` |
| **UI & Rendering** | `@shopify/react-native-skia`, `react-native-reanimated`, `react-native-svg`, `react-native-marked`, `lucide-react-native` |
| **Native Android** | Custom Expo config plugins & Kotlin modules (`SystemStats`, `HomeWidget`, `InstalledApps`, `Communication`, `DeviceActions`, `DeviceTools`, `FileReader`, `Notification`, `ReminderReceiver`), `pdfbox-android`, `poi-ooxml` |

---

## Project Structure

```text
├── app.json                    # Expo config, Android permissions, and config plugins
├── metro.config.js             # Metro config (.onnx asset extension, single-worker bundling)
├── plugins/                    # Custom Expo config plugins (widgets, stats, Gradle/CMake fixes)
├── assets/
│   ├── images/                 # App icons & splash assets (light/dark Android densities)
│   └── models/                 # Git-ignored — download weights yourself (see "Model Assets")
│       ├── moonshine-base-q8_0.gguf  # Moonshine ASR (Q8_0 GGUF)
│       └── supertonic/         # Supertonic ONNX models, config, and F1-F5/M1-M5 voices
└── src/
    ├── app/                    # Expo Router screens (index, settings, model-settings, customization, tools, mcp, history)
    ├── agent/
    │   ├── core/               # Multi-step Agent loop and tool registration
    │   ├── mcp/                # MCP HTTP client, manager, and OAuth helpers
    │   ├── native/             # TypeScript bridges to native Android modules
    │   └── tools/              # Tool definitions and ToolRegistry
    ├── components/             # Chat list, side drawer, voice sheet, resource gauges, UI primitives
    ├── context/                # ModelProvider (LLM lifecycle) and VoiceProvider (TTS playback)
    ├── hooks/                  # Theme, voice session, and system stats hooks
    ├── storage/                # Local JSON persistence (chat history, models, prompt, MCP, voice)
    └── tts/                    # ONNX ModelLoader, Supertonic AudioGenerator, and voice presets
```

---

## Getting Started

### Model Assets (Required, Git-Ignored)

The `assets/models/` directory is **not committed** to this repository because the weights are large. You must download them before building — Metro imports these files at bundle time, so a build will fail without them. See [AGENTS.md](AGENTS.md#model-assets-setup) for the full step-by-step setup (including the download commands).

In short, you need:

| Path | Contents | Source |
| --- | --- | --- |
| `assets/models/supertonic/` | `duration_predictor.onnx`, `text_encoder.onnx`, `vector_estimator.onnx`, `vocoder.onnx`, `tts.json`, `unicode_indexer.json`, `voice_styles/F1-F5,M1-M5.json` | [Supertone/supertonic](https://huggingface.co/Supertone/supertonic) |
| `assets/models/moonshine-base-q8_0.gguf` | Moonshine base ASR model (Q8_0) | [handy-computer/moonshine-base-gguf](https://huggingface.co/handy-computer/moonshine-base-gguf) |

### Prerequisites
- Node.js & npm
- Android SDK (NDK / CMake 3.22.1) and a physical Android device (`minSdkVersion` 26, `arm64-v8a` recommended) or emulator
- Because EDITH includes custom native code and modules, it requires a **development build** or **release build** (Expo Go is not supported).

### Install & Run (Development)

```bash
npm install
npx expo run:android
```

To verify TypeScript and linting:

```bash
npx tsc --noEmit
npx expo lint
```

### Building an Android Release APK

To build a release APK targeting `arm64-v8a` devices:

```powershell
cd android
.\gradlew.bat app:assembleRelease -x lint -x test --configure-on-demand --build-cache -PreactNativeArchitectures=arm64-v8a
```

The generated APK is written to:

```text
android/app/build/outputs/apk/release/app-release.apk
```

Install onto a connected device via ADB:

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

> **Note:** On Windows, `plugins/withWindowsCmakePathFix.js` (`-DCMAKE_OBJECT_PATH_MAX=255`) and `plugins/withWindowsBuildMemoryFix.js` (capping Gradle workers and Ninja compile/link pools) prevent `MAX_PATH` and compiler virtual-memory exhaustion during native C++ builds. Note that `android/app/build.gradle` currently signs the `release` build type with `signingConfigs.debug` for local sideloading—configure a production keystore before publishing to a store.

---

## License

MIT — see [LICENSE](LICENSE).
