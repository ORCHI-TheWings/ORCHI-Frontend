# AGENTS.md

Guide for coding agents working in ORCHI-Frontend (`ORCHI-TheWings/ORCHI-Frontend`).

## Service summary

ORCHI is an app for amateur orchestra members and solo players practicing on their own.
It guides entries and exits on the score, judges pitch, rhythm, and entry in real time and shows the result above each measure, and lets the user re-practice problem passages.
Sharing a conductor's or part leader's instructions (score editing, publishing, announcements) is the core add-on that aligns personal practice with the orchestra.

## Git workflow

- Never commit or push directly to `main`. Changes reach `main` only through a pull request.
- Before the first commit of a task, create a branch from the latest `origin/main` named `<type>/<short-description>` (for example `feat/score-viewer`, `chore/project-setup`). Commit and push only to that branch.
- If you are already on an unmerged work branch, ask whether to continue on it before creating a new branch.
- Do not reuse a branch whose pull request is already merged. Start a new branch from `origin/main`.
- Open a pull request into `main`. Its title follows Conventional Commits (`<type>(<scope>): <subject>`, subject in lowercase), because `main` accepts squash merges only and the PR title becomes the commit message.
- Merge only after at least one approval and passing CI (`pr-title`, `fe-lint`, `fe-test`).
- Keep one purpose per pull request.

The full team rules are in `docs/rules/team-workflow.md`.

## Shared documents (`docs/` = ORCHI-Docs submodule)

Run `git submodule update --init` if `docs/` is empty.
Do not edit files under `docs/` from this repository. Document changes go to ORCHI-Docs through their own pull request.
The document index is `docs/AGENTS.md`. The source documents are large, so read only the sections you need.

| Priority | Document                                                                           | Use                                                                                 |
| -------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1        | `docs/architecture/orchi-service-design/api-spec.md`                               | API specification. The reference for everything sent to or received from the server |
| 1        | `docs/architecture/orchi-service-design/openapi.yaml`                              | OpenAPI version of the spec. Generate API types from it                             |
| 2        | `docs/architecture/orchi-service-design/entities.md`                               | Entity vocabulary                                                                   |
| 2        | `docs/architecture/orchi-service-design/diagrams/flowchart/`, `diagrams/sequence/` | User flows per feature, real-time practice loop, session save sequence              |
| 3        | `docs/planning/orchi_functional_requirements.md`                                   | Functional requirements (IDs) and open decisions                                    |
| 3        | `docs/rules/`                                                                      | Team workflow and coding style guide                                                |

When documents conflict, follow the one with the higher priority. Do not use the final design proposal (submitted document) as a reference.

## Tech stack

- Expo, React Native, TypeScript. Routing with Expo Router (`app/` folder structure).
- iPad first. Layouts must not break on phones.
- Do not use Next.js or web-only libraries.
- Follow `FE_SETUP.md` for the initial setup.

## API rules

- Use only types generated from `openapi.yaml` for requests and responses. Do not hand-write new API types.
- All paths start with `/api/v1`. Errors are RFC 9457 Problem Details, and domain reasons are distinguished by the `code` field.
- Do not call server class method names (`begin()`, `publish(by)`, etc.). Call the endpoints in the spec.
- Poll job status (score recognition, accompaniment, PDF export) with `GET /processing-jobs/{jobId}`.
- Do not build features listed under the spec's open items or "deferred to the next MVP" (email verification, password reset, etc.).

## Undecided behavior

Do not decide behavior that the spec or requirements leave open.
Leave `TODO(needs confirmation: <document and item>)` in the code and mention it in the task summary.

## Code rules

- Register event listeners inside `useEffect` and always return a cleanup function (microphone, audio playback, timers, AppState).
- Keep heavy listeners such as microphone and audio in dedicated hooks. Do not register them directly in screens.
- When the app goes to the background or the screen loses focus, stop accompaniment, microphone, and judgment, and unsubscribe.
- Navigate only with Expo Router's `router.push` / `<Link>`, and keep route strings as constants in one place. Guard screens that require login once in `_layout.tsx`.
- Disable the submit button while a request is in flight. On failure, keep the input and show the error.
- The app name shown on screen is ORCHI.

## Working style

- Work on one screen or one feature at a time.
- For large tasks, show a plan first and write code only after it is approved.
- Before finishing, make `npm run format:check && npm run lint && npm run typecheck` pass.
- Never commit secrets (`.env`, keys, tokens) or copyrighted scores and recordings.
