# Sunshine fork maintenance

This is an unofficial fork of Heroic Games Launcher. The goal is to keep external integration code isolated and upstream merges straightforward.

## Branches

- `main`: clean mirror of upstream `main`. Do not commit local changes here.
- `feature/sunshine`: fork-only work and CI; **make this the repository default branch** so the scheduled and manual Actions triggers are available.

Enable GitHub Actions on the fork. Optionally enable Issues to receive an issue if synchronization fails.

## CI

[Sunshine fork - sync and Linux build](../workflows/sunshine-ci.yml) runs on pushes to the feature branch, manually, and nightly at 03:17 UTC. Scheduled/manual runs synchronize `main` via the GitHub fork API, refuse to overwrite divergent local changes, merge upstream into the feature branch, and stop on conflicts. The exact feature commit is built. No personal access token is required.

The runner installs upstream dependencies using Heroic's composite action, tests the fork branding, applies branding to the temporary build checkout, runs upstream type checks and Jest unit tests, and packages Linux x86_64 RPM and AppImage. Each successful source commit receives a separate unofficial prerelease and SHA-256 checksums. Existing releases are never replaced. RPMs are unsigned.

The application version includes SemVer build metadata, e.g. `3.0.0-beta.3+sunshine`, and the version names include Sunshine. No tracked upstream package.json or application source file is modified for branding. The package retains Heroic's application identity and upstream version precedence, so it is intended to replace the standard installation, not run alongside it. Upstream update checking is not changed.

## Integration strategy

Keep Sunshine-specific business logic, API clients and tests in dedicated modules. Add only the necessary calls, settings, and UI entry points in upstream-owned files. Do not put credentials in the repository. Prefer upstream-compatible changes that can be submitted as a focused PR. The Sunshine game export integration itself is not yet implemented.
