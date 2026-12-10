# How the Dot was built: a floating bubble agent

A build guide for the Dot, the floating robot-pet bubble of Gentle Dot, written so a person
or an agent can build a similar one. Every claim points at a file in this repository; read
those files when you need exact code.

> Audience: developers and coding agents. Last verified against commit `db151d7` (2026-12-10).
> `docs/design.md` §6 still describes the older neon-rose Dot (72 pt); this file describes
> the current Rive robot (144 pt) and wins where they disagree.

## 1. What the Dot is

A 144 × 144 pt transparent, borderless, always-on-top window that floats on the desktop on
every workspace. Inside it, an animated robot (a Rive state machine) shows what the AI agent
behind it is doing: idle, thinking, working, waiting for you, or offline. It plays a short
cue and sound when a turn finishes, fails, or needs an answer. Click it to open the chat
panel; drag it to move it; it snaps to the nearest screen edge.

The Dot is only a face. The agent itself runs in a local daemon; the Dot and the panel are
two views of the same web UI talking to that daemon.

## 2. Tools used to build it

| Layer | Tool | Evidence |
| --- | --- | --- |
| Coding agent | Claude Code, run under the Gentle AI harness (ODD task logs, Engram memory, CodeGraph index, native review) | `odd/tasks/*.md`, `.codegraph/` |
| Desktop shell | Tauri 2 (Rust) with `macos-private-api`, plugins global-shortcut, autostart, opener, dialog, single-instance | `apps/desktop/src-tauri/Cargo.toml:16-21` |
| UI | React 19 + Vite 8, TypeScript 7 | `packages/ui/package.json` |
| Animation | Rive: `@rive-app/react-canvas-lite` 4.37.1 and `@rive-app/canvas-lite` 2.45.1, pinned exact | `packages/ui/package.json` |
| Agent backend | Node ≥ 24 daemon over WebSocket, driving `gentle-shell` (Pi) in RPC mode | `packages/daemon/src/daemon.ts`, `bridge.ts` |
| Memory | Engram (global server, project `gentle-dot`) | `docs/design.md:67` |
| Tooling | pnpm 11.5, Biome 2.5, vitest 5 (jsdom + Testing Library), Playwright 1.63 | `package.json`, `vitest.config.ts`, `playwright.config.ts` |
| Inspection of the animation | Rive MCP `riv_inspect` (reads artboards, animations, state machine inputs) | section 5 below |

### Workflow and skills used while building

- **Organic Driven Development (ODD):** each feature has a task document in `odd/tasks/`
  with verbatim specs (`S#`), tasks, and a log. The big log is `odd/tasks/gentle-dot.md`.
- **Test first:** each Dot rule has a test before the code: `packages/ui/test/dot.test.tsx`,
  `dot-pet.test.tsx`, `dot-cues.test.tsx`.
- **Work-unit commits:** one behavior per Conventional Commit, with its tests. The Dot's
  history is three commits:
  - `5f0eea5` replaces the rose with the Rive robot pet, cues and sounds.
  - `4138f47` doubles the Dot window to 144 pt.
  - `20bd7ad` enlarges the LIA-UNAL chest tag.
- **Native review (receipt-driven development):** the 144 pt change went through two
  approved reviews before it shipped.
- **Engram:** design decisions are saved under topic `design/dot-pet-animation`, so later
  sessions can recover them.
- **Agent skills shipped with the app** (separate from the Dot, they shape what the agent
  does): `.agents/skills/workspace-brief/SKILL.md` and
  `.agents/skills/institutional-portals/SKILL.md`.

## 3. Architecture

```text
┌───────────── Tauri app (Rust) ─────────────┐
│  window "dot"   (144 pt, ?surface=dot)     │
│  window "panel" (420×640, ?surface=panel)  │──┐ same React bundle,
│  tray icon, global shortcut Alt+Space      │  │ surface chosen by query
└──────────────┬─────────────────────────────┘  │
               │ spawns + fd 3 JSONL channel    │ WebSocket /ws + token
               ▼                                ▼
        Node daemon 127.0.0.1:4317  ◄───────────┘
               │ stdin/stdout JSONL (Pi RPC)
               ▼
        gentle-shell --mode rpc  (the AI agent)
```

- One UI bundle, several surfaces: `?surface=dot|panel|glow` (`packages/ui/src/App.tsx:27-28`).
- The UI gets the daemon port and token from the Rust command `connection_info`
  (`apps/desktop/src-tauri/src/shell.rs:239`). The first WebSocket frame is
  `{type:"hello", token, protocol:1}` (`packages/ui/src/client.ts:58`).
- The daemon serves the built UI and `/health` over HTTP and the protocol over `/ws`
  (`packages/daemon/src/daemon.ts:398-415`, `:678`).
- The daemon publishes an `AgentState`:
  `starting | idle | thinking | working | needs_you | restarting | error` (`packages/protocol/src/`).
  The Dot only renders that state; it decides nothing.

## 4. The bubble window

Built in `apps/desktop/src-tauri/src/shell.rs:580-599`:

| Property | Value | Why |
| --- | --- | --- |
| Size | `DOT_SIZE = (144.0, 144.0)` (`:46`): 132 pt disc + 6 pt shadow ring | readable at a glance |
| `transparent(true)`, `decorations(false)`, `shadow(false)` | | only the round disc is visible |
| `always_on_top(true)`, `visible_on_all_workspaces(true)`, `skip_taskbar(true)` | | floats like a widget |
| `resizable(false)`; Linux min = max size | | the OS cannot stretch it |
| macOS `accept_first_mouse(true)` | | the first click works without focusing the app first |
| `macOSPrivateApi: true` | `tauri.conf.json:13` | needed for transparent windows on macOS |
| Placement | saved position, else right edge of the primary monitor with a 12 pt margin (`:635-647`) | |
| Edge snap | after the drag settles for 300 ms (`snap_dot` `:537`, `DRAG_SETTLE` `:51`) | |

There is no click-through: the whole 144 pt square catches the mouse.

## 5. The robot animation (Rive)

### File contract

`packages/ui/src/assets/robot.riv` (about 35 KB) plus `robot-still.png` (the still fallback).
`riv_inspect` shows:

- Artboard `Robot`, 264 × 264.
- Animations at 60 fps:

  | Animation | Length | Loop |
  | --- | --- | --- |
  | `idle` | 4 s | loop |
  | `thinking` | 2 s | loop |
  | `working` | 1 s | loop |
  | `needs` | 1.2 s | loop |
  | `offline` | 1 s | loop |
  | `done` | 1.5 s | one shot |
  | `error` | 1 s | one shot |

- State machine `Dot` with three inputs:

  | Input | Type | Meaning |
  | --- | --- | --- |
  | `state` | number | 0 idle, 1 thinking, 2 working, 3 needs (wave + exclamation), 4 offline |
  | `done` | trigger | jump, arms up, check mark |
  | `error` | trigger | shake |

**Any replacement character must keep this contract**: the state machine name `Dot`, a
number input `state` with levels 0-4, and triggers `done` and `error`. The UI finds inputs
by name, and a missing one is skipped silently.

### Mapping agent state to the animation

`packages/ui/src/dot/cues.ts:6-31`:

```ts
export const PET_LEVEL = { idle: 0, thinking: 1, working: 2, needs_you: 3,
                           starting: 4, restarting: 4, error: 4 };

export function cueFor(prev, next) {
  if (prev === next) return undefined;
  if (next === "needs_you") return "ask";
  if (next === "error") return "error";
  if (next === "idle" && BUSY.has(prev)) return "done";   // BUSY = thinking | working
}
```

The `ask` cue has no trigger in `robot.riv`: the wave comes from level 3 (`needs`), and
`ask` only plays a sound.

### Driving the state machine

`packages/ui/src/components/PetDot.tsx`:

1. `useRive({ src: robotUrl, stateMachine: "Dot", autoplay: true, layout: Fit.Contain })`.
2. When a new cue arrives (each cue has an increasing `id`, so the same kind twice still
   fires twice), fire the trigger of the same name, then set `state` 120 ms later.
   A trigger that arrives while the state machine is blending is dropped, so the cue goes
   first (`LEVEL_AFTER_CUE_MS`).
3. Without a cue, just set `state = level`.

### Loading and fallbacks

- The WASM runtime loads from the app bundle, never from a CDN:
  `RuntimeLoader.setWasmUrl(wasmUrl); RuntimeLoader.setWasmFallbackUrl(null)`. The app works
  offline and sends nothing to third parties.
- While it loads, if it fails, with `prefers-reduced-motion`, or without WebAssembly
  (`supportsPet()`), `DotSurface.tsx` shows `robot-still.png` instead.

### Sounds

`packages/ui/src/dot/sounds.ts` synthesizes short tones with Web Audio (no audio files):

- `done` chimes only after at least 8 s of work (`DONE_CHIME_MIN_BUSY_MS`). Shorter turns
  only animate.
- `ask` chimes, and chimes once more after 30 s without an answer (`REMINDER_MS`).
- `error` buzzes.
- To mute: `localStorage["gentle-dot.dot-sounds"] = "off"`.

### How the robot itself was drawn

The robot and its LIA-UNAL chest emblem were generated with code (Python and Node scripts
that wrote the `.riv` and the still PNG), not drawn in the Rive editor. **Those generator
scripts lived in a session scratch folder and are not in the repository**; only their
outputs (`robot.riv`, `robot-still.png`) were committed. Lessons recorded at the time:

- The robot head covers the top of the torso, so chest content sits below body y ≈ -16.
- In Rive, images render above shapes.
- The emblem is a PNG embedded in the `.riv` (the AI head and network from
  `packages/ui/src/assets/logo-labia.png`, without the lab name), with the tag "LIA / UNAL"
  on a light badge plate.

To make a new character, use either option and then check the contract (section 5) with
`riv_inspect`:

- Draw it in the Rive editor.
- Generate it with the Rive MCP tools (`riv_create`, `riv_rig_character`, `riv_edit`, then
  `riv_render_frame` or `riv_play_state_machine` to preview it).

## 6. Interaction mechanics

| Gesture | Effect | Where |
| --- | --- | --- |
| Click (or Enter / Space while focused) | toggle the chat panel (`toggle_panel`) | `DotSurface.tsx`, `desktop.ts:21`, `shell.rs:251` |
| Drag (pointer moves > 3 px) | `getCurrentWindow().startDragging()`, then snap to an edge | `desktop.ts:42-44`, `shell.rs:537` |
| Hover | CSS only | `styles.css:218` |
| `Alt+Space` (`Ctrl+Alt+Space` on Windows) | global shortcut to show or hide the panel | `config.rs:8` |
| `needs_you` | wave animation, `!` badge on the disc, chime plus a reminder | `DotSurface.tsx`, `cues.ts` |

The UI also reports the state back to Rust with `set_dot_state`, so the tray icon shows a
matching glyph (`App.tsx:142`, `shell.rs:420`, `icons/tray/*`).

Voice is a panel feature, not a Dot feature:

- Hold Space for 300 ms in an empty composer to dictate; releasing sends the text
  (`Composer.tsx:8-9`, `:95-132`).
- A back-to-chat button closes any screen covering the chat (`ChatSurface.tsx:176-232`).
- A switch turns the local voice model on or off (`VoiceModel.tsx:117`,
  `voice/model.rs:288`).

## 7. The agent behind the bubble

- The daemon spawns `gentle-shell --mode rpc` with an identity prompt
  (`packages/daemon/src/identity.md`) and bridges it over JSONL (`bridge.ts`).
- Accounts come from Pi's model runtime (`auth.ts`). The Claude provider `claude-bridge`
  reuses the user's own Claude Code sign-in (`claude-code-account.ts`).
- Memory: the user's global Engram server, project `gentle-dot` (`docs/design.md:67`).
- Voice:
  - With an OpenAI key: `gpt-4o-mini-transcribe` for speech-to-text and `gpt-4o-mini-tts`
    for speech (`packages/daemon/src/voice.ts`).
  - Without a key: Apple Speech (`voice/macos.rs`), or an optional offline Parakeet TDT
    0.6B v3 int8 model through `sherpa-onnx`. The model is pinned to a Hugging Face
    revision, with each file's size and SHA-256 checked (`voice/model.rs:67-73`).

## 8. Build, package, install

```bash
pnpm install
pnpm dev                 # build the UI and run the daemon in a browser
pnpm test && pnpm lint && pnpm typecheck
pnpm package:mac         # darwin-arm64 .app + .dmg (scripts/package/package-mac.mjs)
```

- macOS: stage the runtime, codesign nested binaries, `tauri build --bundles app,dmg`.
  Ad hoc signing by default. `scripts/package/create-signing-identity.sh` makes a local
  identity so macOS permissions survive updates. There is no notarization.
- Install by copying `Gentle Dot.app` to `/Applications` (`docs/install.md:12-28`).
- Windows: `pnpm package:windows` builds an NSIS installer.
- Linux: `pnpm package:linux` builds `.deb` and Arch packages.

## 9. Recipe: build a similar bubble agent

1. **Backend first.** Run your agent in a local process that publishes one state enum
   (idle / thinking / working / needs-you / offline) over a local WebSocket protected by a
   token. The bubble must never infer state itself.
2. **One web UI, several surfaces.** Build one React (or other) bundle and pick the view
   with a query string (`?surface=dot|panel`). Both windows share the same client.
3. **The bubble window.** In Tauri (or Electron), create a fixed-size window that is
   transparent, has no decorations or shadow, stays on top on every workspace, is hidden from
   the taskbar, and accepts the first mouse click. Enable `macOSPrivateApi` for transparency on
   macOS. Remember its position and snap it to the nearest edge after a drag.
4. **The character.** Make a `.riv` with one state machine, a number input for the
   persistent level, and triggers for one-off cues. Check it with `riv_inspect`. Ship a still
   PNG of the same character.
5. **Map state to animation in one pure function** (`PET_LEVEL` and `cueFor`) and unit-test
   it. Fire the cue trigger before changing the level, and give every cue an increasing id.
6. **Fallbacks.** Bundle the WASM with no CDN, and show the still image while loading, on
   failure, and under reduced motion.
7. **Sounds are optional and quiet:** synthesize them, chime only for long tasks, remind
   once, and allow muting.
8. **Click versus drag:** under a 3 px move it's a click and toggles the panel; anything
   more drags the window natively.
9. **Test**:
   - the state mapping and cue rules (pure unit tests);
   - the component with a mocked Rive runtime;
   - an end-to-end run against the real daemon: a real thinking → idle turn should play
     `done`.
10. **Package** with the platform bundler, and sign with a stable identity so microphone and
    accessibility permissions survive updates.

## 10. Files to read first

```text
apps/desktop/src-tauri/src/shell.rs        window creation, drag/snap, Tauri commands
apps/desktop/src-tauri/tauri.conf.json     frontendDist, macOSPrivateApi
packages/ui/src/App.tsx                    surface routing, state to Rust
packages/ui/src/components/DotSurface.tsx  the bubble button, fallback, badge
packages/ui/src/components/PetDot.tsx      Rive state machine driver
packages/ui/src/dot/cues.ts                state → level and cue rules
packages/ui/src/dot/sounds.ts              synthesized cue sounds
packages/ui/src/assets/robot.riv           the character
packages/protocol/src/                     AgentState and protocol frames
packages/ui/test/dot*.test.tsx             behavior tests for the Dot
```
