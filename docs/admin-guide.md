# Seekho English — administrator's guide

*For the person who runs the portal: creates accounts, manages content and looks after the server.*

## 1. First start
1. Deploy the API (`deployment/documentation/backend-deployment.md`) and the web app (`github-pages.md`).
2. On first start, set `Bootstrap__SuperAdminUserName` and `Bootstrap__SuperAdminPassword` and sign in with them.
   The portal asks for a new password. Then **remove** those two variables. (In local development only, the seeded
   account is `admin` / `ChangeMe123`.)
3. **Admin → Settings:** keep *public registration* off, and set the account limit (default 10).

## 2. Accounts — Admin → Users
* **Create** a user with a role: Adult, Student, Parent, Child (with age group 4–7 or 8–12) or Admin. Give them the
  temporary password; they must change it at first sign-in.
* **Link a child to a parent** so the parent sees the child's report.
* **Disable** an account to cut its access immediately (on its next request).
* **Reset password:** when someone uses *Forgot password*, their request appears under **Password requests**. Set a
  temporary password; their other devices are signed out.
* Only a Super Admin can create another Super Admin or change settings.
* **Statistics** shows each learner's activity totals (XP, streak, lessons, quizzes, accuracy, speaking, games, words).
  You never see passwords, recordings, writing text or word lists.
* **Activity log** lists sign-ins, failures, password changes and admin actions.

## 3. Content
* **Content:** counts and sources. *Re-import* reloads the bundled content. *Upload* adds a lesson, grammar topic or
  dictionary pack (JSON, checked before import). You can also add a dictionary CSV or the optional FreeDict file, and
  hide/show any lesson or topic.
* **Questions:** search the question bank and switch questions on/off. *Download the template*, fill it in Excel and
  import as CSV or .xlsx (up to 5 000 rows). The import is all-or-nothing and lists any row problems.
* **Games:** switch individual games on or off. Scores are kept.
* **News:** suggested BBC feeds are listed but **off**. Read the publisher's terms, then enable the feeds you want.
  You can add any public RSS/Atom feed and choose its category. *Refresh now* fetches immediately; otherwise it runs
  every 3 hours. Only headlines, short excerpts and links are kept, and items are deleted after 60 days. The server needs
  outgoing internet for this.

## 4. Optional free services
Everything works without them. Each one improves a feature (`deployment/documentation/speech-services.md`):
| Service | Adds |
|---|---|
| Ollama (local AI) | AI tutor and role-plays, news explanations, full translations |
| LanguageTool | Better grammar checking in writing, speaking and quizzes |
| Vosk | Private speech recognition ("Speak (private)") |
| Piper | Natural voices for listening and read-aloud |
The Speaking page shows which services are active.

## 5. Looking after the server
* **Health:** `https://<api>/health` returns `{"status":"ok"}`. The service restarts automatically (Windows service /
  systemd).
* **Backups:** schedule `database/scripts/backup.ps1` (Windows) or `backup.sh` (Linux) daily. It uses an online
  backup that is safe while learners are using the portal, and keeps the newest 30. Copy backups to another disk.
* **Restore:** `restore.ps1` / `restore.sh <backup> <database>` stops the service, keeps the old file as
  `*.before-restore-<time>`, copies the backup in, restarts and checks `/health`.
* **From the server console** (no admin password needed, only access to the server): `create-user` adds a learner
  account and `reset-password` sets a temporary password, which also works for a locked-out administrator.
  Run them from the publish folder; see `docs/api.md` → CLI.
* **Updates:** publish the new build, stop the service, replace the files (keep `App_Data/`), start. Migrations run
  automatically, or run `dotnet EnglishLearning.API.dll migrate`.
* **Security:** keep the JWT key and any production settings out of the repository. Allow only your GitHub Pages
  origin in `Cors__AllowedOrigins__0`. Before each release, run the checks in `docs/security-review.md`.
* **Load:** the API handles 10 learners at once with a 3 ms median response (`docs/testing-plan.md` §5). The API itself
  uses about 150 MB of memory, so any always-on 64-bit PC will do. With the optional services add about 1–2 GB for
  LanguageTool, 300 MB for Vosk and 8 GB or more for Ollama with a 7B model (`docs/dependency-register.md`).

## 6. Children's privacy
Child accounts store no email and can't add one. They see only child-suitable conversation topics, with extra AI
safety instructions. They can't use the browser's cloud speech recognition and never appear on the leaderboard.
Parents see only the children linked to them.
