# Sunshine fork maintenance

This is an unofficial fork of Heroic Games Launcher. Fork-only business logic and CI are kept in dedicated modules; upstream files contain only thin integration points.

## Branches

- `main`: the default branch. It currently still points to the original beta-based fork. Do not merge this stable branch into that beta history. Once the stable build is verified, switch main to the stable-based feature commit using a reviewed, one-time branch ref update; preserve the beta history on its existing branch.
- `feature/sunshine-stable`: development and testing, starting at official release tag `v2.22.4`.
- `feature/sunshine`: preserved earlier beta-based work, not the maintained stable branch.

The workflow builds pushes to main or feature/sunshine-stable. After the stable-based feature commit becomes the default branch head, GitHub can run the nightly schedule (03:17 UTC) and manual sync. On main those runs resolve GitHub's latest non-prerelease Heroic release to its exact tagged commit, merge only that commit without force-pushing and stop on conflicts; a failure is reported in the run and, if enabled, via Issues. Before that transition, upstream integration is manual. No personal access token is required.

## Installation and use

Choose the fork's x86_64 RPM or AppImage on GitHub Releases. Each successful source commit receives a separate unofficial prerelease and SHA-256 checksums. RPMs are unsigned. The RPM package name is `heroic-sunshine`, with a CI-specific release number of `1.sunshine.<run number>` and explicit conflicts with `heroic-games-launcher` (Nobara) and `heroic` (upstream RPM). It intentionally keeps Heroic's executable, application ID, URL protocol and user configuration, so the two variants cannot be installed side by side. On Nobara, switch using a reviewed `sudo dnf swap heroic-games-launcher ./Heroic-Sunshine-*.rpm` transaction after backing up configuration; switch back using `sudo dnf swap heroic-sunshine heroic-games-launcher`. Future fork RPMs can be installed with DNF, and regular Nobara updates will not replace the differently named fork. The workflow verifies the package name, release and conflicts before publishing. The application version contains SemVer build metadata (for example `2.22.4+sunshine`), its version name contains Sunshine, and existing Heroic configuration and application identity are retained. Upstream update checking is not changed.

On Linux, open the menu for an installed Epic, GOG, Amazon or sideloaded title and select **Add to Sunshine**. Enter the local Sunshine web UI username and password. The default port is 47990. Heroic trusts the local public `cacert.pem` (normally `~/.config/sunshine/credentials/cacert.pem`), or you can provide the absolute path to the public certificate. Certificate validation stays enabled. Credentials are used only for the open dialog, never saved to disk. The first release connects only to Sunshine on the same host, via IPv4 loopback.

Click **Add / refresh** to export the game using Heroic's installed launcher and best-effort cover artwork. The Sunshine entry has a stable, game-specific launcher command. Re-exporting does not duplicate the entry, and refreshes the launcher without overwriting user-edited prep commands. **Check** verifies registration; **Remove** removes only entries identified by our launcher command, without uninstalling the game. Existing global Sunshine prep commands remain enabled. The wrapper and artwork remain in Heroic's config directory after removal.

Native RPM/AppImage Heroic on the same host as Sunshine is the primary target. A Flatpak launch command is generated if applicable, but Flatpak host filesystem access (including cert/cover access) needs separate verification. Sunshine's auto-detach / wait-all handling accommodates the launcher; if Heroic forwards to an existing instance, Moonlight may need to stop the session manually. Do not edit Sunshine's app list concurrently with Heroic exports (Sunshine uses positional indexes). Bulk/automatic export and remote servers are not included in this initial version.

## CI

GitHub Actions uses the upstream dependency setup, validates build branding, runs type checks and Jest unit tests, packages both Linux formats, and publishes prereleases. No generated branding modifications are committed to upstream sources.
