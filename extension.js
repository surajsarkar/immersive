// Fullscreen Auto-Hide Top Bar — GNOME 45+ ESM Extension

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const LOG_PREFIX = '[fullscreen-autohide]';
const HOT_EDGE_REVEAL_DURATION_MS = 2000;

function _log(level, message) {
    console[level](`${LOG_PREFIX} ${message}`);
}

export default class FullscreenAutoHideExtension extends Extension {

    enable() {
        _log('info', 'Enabling extension');

        this._settings = this.getSettings();
        this._focusWindow = null;
        this._windowSignals = [];
        this._panelHidden = false;
        this._hideTimerId = null;
        this._hotEdgeRevealTimerId = null;
        this._hotEdgeActor = null;
        this._panelHeight = Main.panel.height;

        this._connectDisplaySignals();
        this._buildHotEdgeActor();
        this._evaluateInitialState();
    }

    disable() {
        _log('info', 'Disabling extension');

        this._cancelHideTimer();
        this._cancelHotEdgeRevealTimer();
        this._disconnectDisplaySignals();
        this._disconnectWindowSignals();
        this._focusWindow = null;
        this._destroyHotEdgeActor();
        this._settings = null;

        Main.panel.remove_all_transitions();
        this._showPanel(false);
        this._panelHidden = false;
    }

    _connectDisplaySignals() {
        this._focusSignalId = global.display.connect(
            'notify::focus-window',
            () => this._onFocusWindowChanged()
        );

        this._overviewShowingSignalId = Main.overview.connect('showing', () => {
            this._cancelHideTimer();
            this._showPanel(false);
        });

        this._overviewHidingSignalId = Main.overview.connect('hiding', () => {
            this._updatePanel();
        });
    }

    _disconnectDisplaySignals() {
        if (this._focusSignalId) {
            global.display.disconnect(this._focusSignalId);
            this._focusSignalId = null;
        }
        if (this._overviewShowingSignalId) {
            Main.overview.disconnect(this._overviewShowingSignalId);
            this._overviewShowingSignalId = null;
        }
        if (this._overviewHidingSignalId) {
            Main.overview.disconnect(this._overviewHidingSignalId);
            this._overviewHidingSignalId = null;
        }
    }

    _evaluateInitialState() {
        this._onFocusWindowChanged();
    }

    _onFocusWindowChanged() {
        const newFocusWindow = global.display.get_focus_window();
        const isSameWindow = this._focusWindow === newFocusWindow;
        if (isSameWindow) return;

        this._disconnectWindowSignals();
        this._focusWindow = newFocusWindow;

        if (!this._focusWindow) {
            this._updatePanel();
            return;
        }

        this._windowSignals.push(
            this._focusWindow.connect('notify::fullscreen', () => {
                this._updatePanel();
            }),
            this._focusWindow.connect('unmanaged', () => {
                GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    this._onWindowUnmanaged();
                    return GLib.SOURCE_REMOVE;
                });
            })
        );

        this._updatePanel();
    }

    _onWindowUnmanaged() {
        this._disconnectWindowSignals();
        this._focusWindow = null;
        this._updatePanel();
    }

    _updatePanel() {
        const isOverviewActive = Main.overview.visible;
        if (isOverviewActive) {
            this._cancelHideTimer();
            this._showPanel(false);
            return;
        }

        const shouldHide = this._shouldHidePanel();
        if (shouldHide) {
            this._scheduleHide();
            return;
        }

        this._cancelHideTimer();
        this._showPanel(true);
    }

    _shouldHidePanel() {
        const hasNoFocusWindow = !this._focusWindow;
        if (hasNoFocusWindow) return false;

        const isFocusWindowFullscreen = this._focusWindow.is_fullscreen();
        if (!isFocusWindowFullscreen) return false;

        const blacklistedApps = this._settings
            ? this._settings.get_strv('blacklisted-apps')
            : [];

        const hasBlacklistedApps = blacklistedApps.length > 0;
        if (!hasBlacklistedApps) return true;

        const windowClass = this._focusWindow.get_wm_class();
        const windowClassInstance = this._focusWindow.get_wm_class_instance();
        const isWindowBlacklisted =
            blacklistedApps.includes(windowClass) ||
            blacklistedApps.includes(windowClassInstance);

        if (isWindowBlacklisted) {
            _log('debug', `Window "${windowClass}" is blacklisted — keeping panel visible`);
            return false;
        }

        return true;
    }

    _scheduleHide() {
        this._cancelHideTimer();

        const delayMs = this._settings
            ? this._settings.get_int('hide-delay')
            : 500;

        const isInstantHide = delayMs <= 0;
        if (isInstantHide) {
            this._hidePanel(true);
            return;
        }

        this._hideTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delayMs, () => {
            this._hideTimerId = null;
            if (this._shouldHidePanel()) {
                this._hidePanel(true);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelHideTimer() {
        if (this._hideTimerId === null) return;

        GLib.source_remove(this._hideTimerId);
        this._hideTimerId = null;
    }

    _hidePanel(animated) {
        if (this._panelHidden) return;

        _log('info', 'Hiding panel');
        this._panelHidden = true;
        this._hotEdgeActor?.show();

        Main.panel.remove_all_transitions();

        const animationDurationMs = (animated && this._settings)
            ? this._settings.get_int('animation-duration')
            : 0;

        const shouldAnimate = animationDurationMs > 0;
        if (shouldAnimate) {
            Main.panel.ease({
                translation_y: -Main.panel.height,
                duration: animationDurationMs,
                mode: Clutter.AnimationMode.EASE_IN_QUAD,
                onComplete: () => {
                    Main.panel.hide();
                    Main.panel.translation_y = 0;
                },
            });
            return;
        }

        Main.panel.hide();
    }

    _showPanel(animated) {
        const isPanelAlreadyVisible = !this._panelHidden && Main.panel.visible;
        if (isPanelAlreadyVisible) return;

        _log('info', 'Showing panel');
        this._panelHidden = false;
        this._hotEdgeActor?.hide();

        Main.panel.remove_all_transitions();

        const animationDurationMs = (animated && this._settings)
            ? this._settings.get_int('animation-duration')
            : 0;

        Main.panel.show();

        const shouldAnimate = animationDurationMs > 0;
        if (shouldAnimate) {
            Main.panel.translation_y = -Main.panel.height;
            Main.panel.ease({
                translation_y: 0,
                duration: animationDurationMs,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
            return;
        }

        Main.panel.translation_y = 0;
    }

    _buildHotEdgeActor() {
        this._destroyHotEdgeActor();

        const primaryMonitor = Main.layoutManager.primaryMonitor;
        const monitorWidth = primaryMonitor
            ? primaryMonitor.width
            : global.stage.width;

        this._hotEdgeActor = new St.Widget({
            name: 'fullscreen-autohide-hot-edge',
            reactive: true,
            track_hover: true,
            width: monitorWidth,
            height: 2,
            x: 0,
            y: 0,
            visible: false,
            style: 'background-color: transparent;',
        });

        this._hotEdgeHoverSignalId = this._hotEdgeActor.connect(
            'notify::hover',
            () => this._onHotEdgeHover()
        );

        global.stage.add_child(this._hotEdgeActor);
        global.stage.set_child_above_sibling(this._hotEdgeActor, null);
    }

    _onHotEdgeHover() {
        const isHovering = this._hotEdgeActor.hover;
        if (!isHovering) return;

        const isPanelCurrentlyVisible = !this._panelHidden;
        if (isPanelCurrentlyVisible) return;

        const isHotEdgeEnabled = this._settings
            && this._settings.get_boolean('enable-hot-edge');
        if (!isHotEdgeEnabled) return;

        _log('info', 'Hot-edge triggered — revealing panel temporarily');
        this._showPanel(true);
        this._scheduleHotEdgeRevealTimer();
    }

    _scheduleHotEdgeRevealTimer() {
        this._cancelHotEdgeRevealTimer();

        this._hotEdgeRevealTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            HOT_EDGE_REVEAL_DURATION_MS,
            () => {
                this._hotEdgeRevealTimerId = null;
                if (this._shouldHidePanel()) {
                    this._hidePanel(true);
                }
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _cancelHotEdgeRevealTimer() {
        if (this._hotEdgeRevealTimerId === null) return;

        GLib.source_remove(this._hotEdgeRevealTimerId);
        this._hotEdgeRevealTimerId = null;
    }

    _destroyHotEdgeActor() {
        if (!this._hotEdgeActor) return;

        if (this._hotEdgeHoverSignalId) {
            this._hotEdgeActor.disconnect(this._hotEdgeHoverSignalId);
            this._hotEdgeHoverSignalId = null;
        }

        this._hotEdgeActor.destroy();
        this._hotEdgeActor = null;
    }

    _disconnectWindowSignals() {
        const hasSignalsToDisconnect =
            this._focusWindow && this._windowSignals.length > 0;

        if (!hasSignalsToDisconnect) {
            this._windowSignals = [];
            return;
        }

        for (const signalId of this._windowSignals) {
            try {
                this._focusWindow.disconnect(signalId);
            } catch (_error) {
                // GJS quirk: window object may already be finalized during GC sweep
            }
        }

        this._windowSignals = [];
    }
}
