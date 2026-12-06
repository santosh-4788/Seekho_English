# Optional multiplayer — architecture (prepared, not enabled)

Spec §21 asks to *prepare* an optional multiplayer architecture using self-hosted SignalR. Nothing below is
switched on in this release: there is no multiplayer UI, so learners never see a half-working feature. This document
is the agreed design for when it is built.

## Goals and limits
- Family/small-group play on the same portal (≤ 10 accounts): race the same round, see each other's progress live.
- Self-hosted only: ASP.NET Core SignalR (MIT, part of the shared framework — no new package), WebSockets with
  long-polling fallback, through the same HTTPS reverse proxy/tunnel as the API.
- **Children:** can only join rooms created by a linked parent, or by an admin; no free-text chat; display names
  only; rooms are invite-code based and never listed publicly.

## Components
```
Browser (React)                        API (ASP.NET Core)
 GameRoomClient ── wss /hubs/games ──►  GameHub : Hub   (authorised, JWT via access_token query param on connect)
                                         RoomService (in-memory, single instance)  ──► GamesService.DataAsync (round content)
                                                                                  ──► sync pipeline (game.score) for results
```
- **Auth:** same JWT as the REST API; `OnTokenValidated` already rejects disabled users / stale security stamps.
  Hub methods use `Context.User` — never a client-supplied user id.
- **CORS / CSRF:** the hub uses the existing CORS allow-list; SignalR negotiation requires the bearer token, so no
  cookie-based CSRF surface.
- **State:** rooms live in memory (one API instance is the deployment model). Restarting the API ends rooms; results
  already submitted are kept because each player's score still goes through the normal `game.score` sync op.

## Room lifecycle
1. `CreateRoom(game, level)` → server generates a 6-character code, fetches round content once (`GamesService.DataAsync`
   with a fixed seed) so every player gets identical questions.
2. `JoinRoom(code)` → policy checks (child rules above, max 6 players, same game level band).
3. Host `Start()` → server broadcasts `RoundStarted(seed, data, startsAtUtc)`; clients start together.
4. Clients send `Progress(questionIndex, correctSoFar)` (rate-limited to 2/s); server broadcasts `Leaderboard(...)`.
   Answers are **not** sent to the hub, so no player can read another's answers.
5. On finish each client submits its result through the normal offline-safe `game.score` operation; the server
   includes the room code in `context` so the room results screen can be built from stored scores.
6. Rooms expire after 30 minutes idle.

## Hub contract (draft)
| Client → server | Server → client |
|---|---|
| `CreateRoom(game, level)` → `{code}` | `PlayerJoined(name)`, `PlayerLeft(name)` |
| `JoinRoom(code)` | `RoundStarted(seed, data, startsAtUtc)` |
| `Start()` (host only) | `Leaderboard([{name, index, correct, finished}])` |
| `Progress(index, correct)` | `RoomClosed(reason)` |
| `Leave()` | |

## Security checklist for the build
- Per-connection rate limits; max rooms per user (2); server-side validation of every argument.
- Log room create/join in the audit log (no message content).
- Leaderboards in rooms are ephemeral and never shown on public pages; the general leaderboard (Phase 7) stays opt-in.
- Load: SignalR on the existing Kestrel instance handles a family-size group easily; no Redis backplane needed for one instance.
