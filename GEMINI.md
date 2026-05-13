# Fullscreen Auto-Hide Extension - Project Context

## Project Overview
This extension automatically hides the GNOME Shell top bar (`Main.panel`) when the active focused window enters fullscreen mode and restores it when the window leaves fullscreen or focus is lost.

## Architecture
- **Standards**: GNOME 45+ ESM (ECMAScript Modules).
- **Core Component**: `extension.js` using the `Extension` class.
- **Signals**:
    - `global.display`: `notify::focus-window` (Tracks window switching).
    - `Meta.Window`: `notify::fullscreen` (Tracks specific window state changes).
    - `Meta.Window`: `unmanaged` (Cleanup on window close; formerly `unmanage`).
    - `Main.overview`: `showing` / `hiding` (Ensures panel visibility during app switching).

## Design Decisions
- **Panel Control**: Used `Main.panel.hide()` and `Main.panel.show()`. This is preferred over CSS opacity or height changes because it notifies the Shell's layout manager to reallocate space, preventing windows from being partially obscured.
- **Animation Safety**: `Main.panel.remove_all_transitions()` is called before every animation start and in `disable()` to prevent race conditions between concurrent hide/show transitions.
- **Multi-Monitor**: Hot-edge actor width uses `Main.layoutManager.primaryMonitor.width` instead of `global.stage.width` to avoid spanning all monitors.
- **Safety**:
    - **GNOME 46 GC Safety**: Uses `GLib.idle_add` for `unmanaged` signal callbacks to prevent crashes during the Garbage Collection sweeping phase.
    - **Overview Priority**: The panel is always shown when the Overview is active, overriding the fullscreen auto-hide logic for better navigation.
    - Rigorous signal disconnection in `disable()` to prevent memory leaks.
    - Explicit `Main.panel.show()` in `disable()` to ensure the UI is restored even if the extension is disabled while a window is fullscreen.
    - Signal disconnection on every focus change to ensure we only track the active window.

## Code Quality
- **Self-Documenting**: No comments except 1 unavoidable GJS quirk note. All logic expressed through semantic naming.
- **Semantic Readability**: All conditions extracted into named booleans (`isFocusWindowFullscreen`, `isWindowBlacklisted`, `isOverviewActive`, etc.).
- **Flat Control Flow**: Guard clauses (early returns) throughout — no nesting beyond 1 level.
- **Function Atomicity**: `enable()`/`disable()` delegate to focused sub-methods (`_connectDisplaySignals`, `_disconnectDisplaySignals`, `_evaluateInitialState`).

## Current State
- [x] Basic fullscreen detection.
- [x] Auto-hide/show logic.
- [x] ESM Migration (GNOME 45/46/47 compatible).
- [x] Cleanup and memory leak prevention.
- [x] Overview mode compatibility.
- [x] Slide-up/down animation via Clutter.ease.
- [x] Configurable hide delay (GSettings).
- [x] Application blacklist (WM_CLASS based).
- [x] Hot-edge reveal (mouse to top of screen).
- [x] Preferences UI (GTK4/Adw via prefs.js).
- [x] Animation race condition protection.
- [x] Multi-monitor hot-edge correctness.

## Future Roadmap (Planned Features)
- **Per-Monitor Support**: Detect which monitor the fullscreen window is on and only hide the panel for that monitor.
- **Whitelist Mode**: Invert the blacklist — only hide for explicitly listed apps.
- **Keyboard Shortcut**: Bind a key to toggle panel visibility independently of fullscreen state.

## Debugging Workflow
```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i "fullscreen-autohide"
```
