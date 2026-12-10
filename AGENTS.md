# Teams Desk — Agent Guidelines & Architecture Rules

Unofficial Microsoft Teams wrapper for GNOME on Wayland (Fedora) and Windows, built with Electron and `dbus-next`.

---

## 1. Problem & Core Invariant

- **Tray Survival on Wayland**: When GNOME locks the screen, the AppIndicator extension is disabled, destroying the `org.kde.StatusNotifierWatcher` D-Bus service. Standard Electron tray implementations fail to recover.
- **Architectural Solution**: Teams Desk watches `NameOwnerChanged` on D-Bus via `dbus-next` and automatically reconstructs the tray icon upon unlocking or GNOME Shell restart.
- **Separate Meeting Windows**: Meeting URLs (`msteams:` and `meetup-join`) open in dedicated windows sharing the same signed-in session, leaving main chat usable.

---

## 2. Stack & Commands

- **Stack**: Electron, Node.js, `dbus-next`.
- **Commands**:
  ```bash
  npm start            # Run development Electron app
  npm test             # Run node:test suite
  npm run dist         # Build Linux packages (AppImage, rpm, deb)
  npm run dist:win     # Build Windows installer
  ```

---

## 3. Git & Workflow

- Always ask for explicit confirmation before committing or pushing changes to git.
