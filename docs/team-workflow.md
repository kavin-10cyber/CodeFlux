# Team GitHub workflow

Use this guide to work together on CodeFlux. Repository access requires an invitation from the owner; accept it using the GitHub account that will contribute. Ask the owner if you cannot access the private repository.

## 1. Get the project

Install Git, Node.js and npm using the versions listed in the [root README](../README.md). In a terminal, choose the folder where you want to keep the project, then run:

```powershell
git clone https://github.com/kavin-10cyber/CodeFlux.git
cd CodeFlux
npm install
npm run dev
```

Open the frontend URL printed in the terminal. Stop the development servers with `Ctrl+C`. The [README](../README.md) describes setup, environment files and individual server commands. Ask a teammate or the repository owner for required non-public configuration through an approved private channel; never put real credentials in an issue or pull request.

## 2. Choose and prepare a task

Pick an existing GitHub issue or create a project task using the issue template. State the desired outcome, acceptance criteria, owner and dependencies. Check with the team before starting work that overlaps another task. Keep each change small enough to review.

Before starting a new branch, save or commit your existing work, then update local `main`:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/editor-layout
```

Use a short, descriptive branch name such as `feature/editor-layout`, `fix/health-check`, or `docs/team-workflow`. Do not run `git pull` on another teammate's behalf or discard local work to resolve a problem; ask for help if Git reports a conflict.

## 3. Make and check changes

Implement the task and update relevant documentation. From the repository root, run the checks appropriate to your change; the standard checks are:

```powershell
npm run typecheck
npm run lint
npm run format:check
npm run build
```

For interface or server changes, also run the app and manually check the affected behavior. Record any checks you could not run and why. `npm run format` changes files; review those changes before committing.

Review changes before saving them to Git:

```powershell
git status
git diff
git add <files-you-changed>
git diff --cached
git commit -m "Add editor workspace layout"
```

Replace `<files-you-changed>` with the intended paths; quote paths containing spaces. Write a short, descriptive commit message stating what changed. Review staged content carefully, especially new files, before committing.

## 4. Push and open a pull request

Push your branch, replacing the example with your own branch name:

```powershell
git push -u origin feature/editor-layout
```

On GitHub, open a pull request from your branch into `main`. Describe the problem, the change, the checks you ran and any limitations using the pull request template. Link the related issue or decision and request a review from a teammate. GitHub may prompt you to authenticate when pushing.

## 5. Review and merge

The reviewer should check the change against its acceptance criteria, read the code and documentation, and run the relevant checks when practical. Discuss problems in the pull request; the author can push further commits to the same branch. Record checks that were not run. Once the team is satisfied and required checks pass, a teammate with repository access can merge the pull request. Respect any branch protection rules configured by the repository owner.

After the merge, update your local `main` before starting the next task. Coordinate with the team if conflicts occur; do not force-push shared branches or overwrite others' work without agreement.

## Reporting bugs and proposing features

Create a GitHub issue with a clear title and enough detail for another teammate to act. For a bug, include steps to reproduce, expected and actual behavior, relevant environment details, and sanitized screenshots or logs. For a feature, describe the user need, expected outcome and acceptance criteria. Link related issues instead of duplicating work.

## Credentials and private data

- Never commit `.env` files, access tokens, passwords, private keys or service-role credentials. Use placeholder values in `.env.example` files.
- Check `git status` and the staged diff before committing. Do not paste secrets or private workspace code into issues, pull requests, screenshots or logs.
- If a secret is exposed, inform the team promptly and revoke or rotate it with the relevant provider. Removing it from a later commit alone does not remove it from Git history.
- Grant repository access only to intended collaborators. Do not assume a private repository makes committed secrets safe.
