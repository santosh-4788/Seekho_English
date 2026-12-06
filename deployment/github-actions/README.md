# GitHub Actions

GitHub only runs workflows stored in `.github/workflows/`, so the real files live there:

| Workflow | File | What it does |
|---|---|---|
| Frontend → GitHub Pages | `.github/workflows/deploy-frontend.yml` | `npm ci`, unit tests, type-check + build with the repo base path and API URL variable, deploy to Pages. PRs build and test only. |
| Backend CI | `.github/workflows/backend-ci.yml` | `dotnet build` + `dotnet test`, uploads a publish artifact. It never runs the API as a server. |

Setup: `deployment/documentation/github-pages.md`.
