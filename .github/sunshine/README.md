# Sunshine fork maintenance

This is an unofficial fork of Heroic Games Launcher. Fork-only business logic and CI are kept in dedicated modules; upstream files contain only thin integration points.

## Branches

- `main`: the default branch. It currently still points to the original beta-based fork. Do not merge this stable branch into that beta history. Once the stable build is verified, switch main to the stable-based feature commit using a reviewed, one-time branch ref update; preserve the beta history on its existing branch.
- `feature/sunshine-stable`: development and testing, starting at official release tag `v2.22.4`.
- `feature/sunshine`: preserved earlier beta-based work, not the maintained stable branch.

The workflow builds pushes to main or feature/sunshine-stable. After the stable-based feature commit becomes the default branch head, GitHub can run the nightly schedule (03:17 UTC) and manual sync. On main those runs resolve GitHub's latest non-prerelease Heroic release to its exact tagged commit, merge only that commit without force-pushing and stop on conflicts; a failure is reported in the run and, if enabled, via Issues. Before that transition, upstream integration is manual. No personal access token is required.

## Installation and use

Choose the fork's x86_64 RPM or AppImage on GitHub Releases. Each successful source commit receives a separate unofficial prerelease and SHA-256 checksums. New RPMs are signed with the fork's dedicated OpenPGP signing key; historical test releases before signing was enabled are unsigned. The signed release also contains the public key. The RPM package name is `heroic-sunshine`, with a CI-specific release number of `1.sunshine.<run number>` and explicit conflicts with `heroic-games-launcher` (Nobara) and `heroic` (upstream RPM). It intentionally keeps Heroic's executable, application ID, URL protocol and user configuration, so the two variants cannot be installed side by side. On Nobara, switch using a reviewed `sudo dnf swap heroic-games-launcher ./Heroic-Sunshine-*.rpm` transaction after backing up configuration; switch back using `sudo dnf swap heroic-sunshine heroic-games-launcher`. With the signed DNF repository enabled (see below), future fork RPMs update through normal `dnf upgrade` / `dnf update`; regular Nobara updates will not replace the differently named fork. The workflow verifies the package name, release and conflicts before publishing. The application version contains SemVer build metadata (for example `2.22.4+sunshine`), its version name contains Sunshine, and existing Heroic configuration and application identity are retained. Upstream update checking is not changed.

On Linux, open the menu for an installed Epic, GOG, Amazon or sideloaded title and select **Add to Sunshine**. Enter the local Sunshine web UI username and password. The default port is 47990. Heroic trusts the local public `cacert.pem` (normally `~/.config/sunshine/credentials/cacert.pem`), or you can provide the absolute path to the public certificate. Certificate validation stays enabled. Passwords are not remembered by default. **Remember for this session** keeps the successfully authenticated connection only in Heroic's main-process memory until exit, without writing credentials to disk or requiring a keyring. **Remember permanently** stores an encrypted connection profile using Electron safeStorage and a supported Linux desktop keyring (KWallet or Secret Service); if unavailable, select the session option instead. There is no plaintext on-disk or basic_text fallback. A remembered session profile takes precedence over any older permanently stored profile, which is not changed by session-only remembering. Remembered passwords are never returned to the frontend and can only be reused with the same username, port and certificate path. **Forget remembered password** clears both session and permanent credentials. The first release connects only to Sunshine on the same host, via IPv4 loopback.

Click **Add / refresh** to export the game using Heroic's installed launcher and best-effort cover artwork. The Sunshine entry launches the installed Heroic executable directly with its headless game protocol URL. The URL contains a source marker that identifies exports made by this integration; no new wrapper scripts are created. Re-exporting does not duplicate the entry, and refreshes the launcher without overwriting user-edited prep commands. Artwork uses Heroic's custom image overrides first, then its vertical library artwork. WebP and other Chromium-supported images are decoded into a 600 × 800 PNG, centered with neutral padding when necessary to avoid stretching or cropping. Add / refresh also regenerates Heroic-managed or missing covers, preserving any manually assigned Sunshine cover path. If Moonlight still displays old artwork after refreshing, reconnect or refresh its local artwork cache. Re-export existing entries from older test builds to migrate the incorrectly shell-quoted wrapper command to a direct Sunshine command. The game menu changes to **Remove from Sunshine** after registration is confirmed and back to **Add to Sunshine** after removal. With a remembered connection, opening the game checks its registration automatically; otherwise the last confirmed state is retained for the current Heroic session, and **Check** can refresh it. The remove menu opens the existing confirmation dialog. **Remove** removes only entries identified by the source marker or the legacy wrapper, without uninstalling the game. Existing global Sunshine prep commands remain enabled. Artwork and any legacy wrappers remain in Heroic's config directory after removal.

Native RPM/AppImage Heroic on the same host as Sunshine is the primary target. A Flatpak launch command is generated if applicable, but Flatpak host filesystem access (including cert/cover access) needs separate verification. Sunshine's auto-detach / wait-all handling accommodates the launcher; if Heroic forwards to an existing instance, Moonlight may need to stop the session manually. Do not edit Sunshine's app list concurrently with Heroic exports (Sunshine uses positional indexes). Bulk/automatic export and remote servers are not included in this initial version.

## Signed DNF repository

Once the stable fork has become the default branch and the first Pages deployment has succeeded, the repository configuration is available at:

    https://materka.github.io/HeroicGamesLauncher/heroic-sunshine.repo

Verify the public signing key fingerprint independently against the maintainer's fingerprint before accepting it:

    curl -fsSLo /tmp/heroic-sunshine.asc https://materka.github.io/HeroicGamesLauncher/RPM-GPG-KEY-heroic-sunshine.asc
    gpg --show-keys --with-fingerprint /tmp/heroic-sunshine.asc

After checking the fingerprint, install the repository file:

    sudo curl -fsSLo /etc/yum.repos.d/heroic-sunshine.repo https://materka.github.io/HeroicGamesLauncher/heroic-sunshine.repo
    sudo dnf makecache --repo=heroic-sunshine

For the initial replacement of Nobara's Heroic package, review the transaction:

    sudo dnf swap heroic-games-launcher heroic-sunshine

For later versions use:

    sudo dnf update heroic-sunshine

The repository checks both RPM signatures and signed RPM metadata. Only the package name `heroic-sunshine` is included. Pages serves the metadata and public key; the RPM itself is downloaded from an immutable, commit-specific GitHub Release. Older builds remain in Releases but only the currently deployed main build is advertised to DNF. Test-branch builds can be downloaded individually; they never deploy to the production repository.

### Maintainer setup (once)

1. In GitHub Pages settings, choose GitHub Actions as the publishing source.
2. Generate a dedicated OpenPGP signing key for this fork on a trusted machine. Use an RSA signing key with no passphrase for unattended CI. Keep a protected offline backup, never commit the private key, and do not reuse a personal signing key.
3. Store the ASCII-armored private key in the repository Actions secret `SUNSHINE_RPM_GPG_KEY` and the complete 40-character public fingerprint in the Actions repository variable `SUNSHINE_RPM_GPG_FINGERPRINT`.
4. Review the successful signed build and metadata generation from the feature branch before promoting to main. Pages deployment is restricted to main; the signed release and metadata artifacts can be tested before promotion.

The signing and repository metadata jobs use separate temporary keyrings and verify their signing identity. Builds fail closed without signing configuration. The Pages metadata job checks the downloaded RPM's signature and verifies that the metadata points at the exact published asset before signing and deploying. No RPM binaries or private signing material are committed to the repository.

## CI

GitHub Actions uses the upstream dependency setup, validates build branding, runs type checks and Jest unit tests, packages both Linux formats, signs RPMs in a separate job, publishes prereleases, generates signed RPM repository metadata, and deploys to Pages only from main. No generated branding modifications are committed to upstream sources.
