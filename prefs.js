// Preferences UI — Fullscreen Auto-Hide Top Bar (GNOME 45+ ESM)

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences, gettext as _}
    from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class FullscreenAutoHidePreferences extends ExtensionPreferences {

    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: _('Settings'),
            icon_name: 'preferences-system-symbolic',
        });
        window.add(page);

        page.add(this._buildBehaviourGroup(settings));
        page.add(this._buildBlacklistGroup(settings));
        page.add(this._buildDebugGroup());
    }

    _buildBehaviourGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Behaviour'),
            description: _('Control when and how the panel is hidden.'),
        });

        const hideDelayRow = new Adw.SpinRow({
            title: _('Hide Delay'),
            subtitle: _('Milliseconds to wait before hiding the panel (0 = instant).'),
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 3000,
                step_increment: 50,
                page_increment: 200,
                value: settings.get_int('hide-delay'),
            }),
        });
        settings.bind('hide-delay', hideDelayRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(hideDelayRow);

        const animationDurationRow = new Adw.SpinRow({
            title: _('Animation Duration'),
            subtitle: _('Slide animation duration in milliseconds (0 = no animation).'),
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 1000,
                step_increment: 10,
                page_increment: 50,
                value: settings.get_int('animation-duration'),
            }),
        });
        settings.bind('animation-duration', animationDurationRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(animationDurationRow);

        const hotEdgeRow = new Adw.SwitchRow({
            title: _('Hot-Edge Reveal'),
            subtitle: _('Move the mouse to the very top of the screen to temporarily reveal the panel.'),
        });
        settings.bind('enable-hot-edge', hotEdgeRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(hotEdgeRow);

        return group;
    }

    _buildBlacklistGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Application Blacklist'),
            description: _(
                'Panel will NOT be hidden for these apps even in fullscreen. ' +
                'Enter the WM_CLASS of the application (one per line). ' +
                'Find the WM_CLASS with: xprop WM_CLASS (then click the window).'
            ),
        });

        const blacklistTextView = new Gtk.TextView({
            monospace: true,
            wrap_mode: Gtk.WrapMode.WORD,
            accepts_tab: false,
            hexpand: true,
            height_request: 120,
        });
        blacklistTextView.get_buffer().set_text(
            settings.get_strv('blacklisted-apps').join('\n'),
            -1
        );

        blacklistTextView.get_buffer().connect('changed', () => {
            const buffer = blacklistTextView.get_buffer();
            const rawText = buffer.get_text(
                buffer.get_start_iter(), buffer.get_end_iter(), false
            );
            const applicationClasses = rawText
                .split('\n')
                .map(line => line.trim())
                .filter(line => line.length > 0);
            settings.set_strv('blacklisted-apps', applicationClasses);
        });

        const scrolledContainer = new Gtk.ScrolledWindow({
            hscrollbar_policy: Gtk.PolicyType.NEVER,
            vscrollbar_policy: Gtk.PolicyType.AUTOMATIC,
            child: blacklistTextView,
        });

        const blacklistRow = new Adw.PreferencesRow({
            child: scrolledContainer,
            activatable: false,
        });
        group.add(blacklistRow);

        return group;
    }

    _buildDebugGroup() {
        const group = new Adw.PreferencesGroup({
            title: _('Debugging'),
        });

        const liveLogRow = new Adw.ActionRow({
            title: _('Live Log Command'),
            subtitle: 'journalctl -f -o cat /usr/bin/gnome-shell | grep -i "fullscreen-autohide"',
            selectable: true,
        });
        group.add(liveLogRow);

        return group;
    }
}
