# Repository guidance

## Toolchain

- Use `vp` for Node.js and pnpm: it provisions both from `.node-version` and `package.json`. Run `vp install` after pulling, and run scripts with `vp run <script>` rather than invoking Node or pnpm directly.

## Validation

- Use `valibot` for validation schemas and input parsing in `src/lib/validation/`.

## Testing

- Code must be thoroughly tested, not just exercised by the happy path. Cover the failure cases, retries, ownership/isolation boundaries, and other branches your change introduces.
- Test extracted modules directly with unit tests, add component tests for UI state, and cover user-facing flows end to end.

## Pull requests

- For every user-facing change, publish a GitHub Pull Request Artifact on the pull request so reviewers can see the result in the PR's **Artifacts** tab. Use `gh pr-artifact` from the `github/gh-pr-artifact` extension; GitHub Actions artifacts and Amp artifacts are not substitutes.
- Base the artifact on the pull request's current head commit by default, or pass `--commit <full-sha>` when the evidence describes a different commit. Include what was verified and screenshots or a recording of the affected UI states.
- If publishing an artifact is unavailable, report what failed. Do not substitute another artifact type or omit the evidence silently.
- Never put Amp thread links in commits, pull request descriptions, comments, or reviews.

## Documentation

- Do not edit `README.md` unless the user asks.
