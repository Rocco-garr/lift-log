# Lift Log

Rocco's workout app: a web app served by GitHub Pages from `main`, installed on the iPhone home screen, works offline. No build step and no outside code.

**This repo is public. Never commit a token, a key, or anything personal (bodyweight, height, health, notes).** Those stay on the phone and in the private repo `lift-log-data`.

## How it fits together

| Where | What |
|---|---|
| `index.html` | Page shell, security policy (CSP), dark launch screens |
| `js/boot.js` | Safety net. Shows a repair screen if the app hasn't started in 7 seconds or crashes on start. Depends on nothing |
| `js/app.js` | Screens: today, workouts, edit, logging, finish. Start-up is at the bottom |
| `js/coach.js` | The trainer. Pure functions, no DOM or network. `js/evidence.js` holds the studies it cites |
| `js/plan.js` | `plan.json` with the lifter's own edits laid on top |
| `js/store.js` | Saving: localStorage, a second copy in IndexedDB, and backup to the private repo |
| `js/progress.js`, `coachview.js`, `sheets.js`, `charts.js`, `timer.js`, `ui.js` | Progress tab, Trainer tab and settings, pop-ups, graphs, rest timer, shared pieces |
| `plan.json` | The program. Rewritten by the Sunday review |
| `data/` | `exercises.json` (284 exercises), `workouts.json` (ready-made workouts by place) |
| `push-worker/` | Cloudflare worker that rings the rest timer on a locked phone |
| `sw.js` | Offline copy. **Bump `VERSION` whenever anything except `plan.json` changes**, and add new files to `SHELL` |
| `.claude/skills/weekly-review/` | The Sunday review |

## Rules that must hold

1. **One goal at a time.** Every target comes from one row of `GOALS`. The protected bench only adds checks about bench.
2. **His edits win** over the Sunday review. They are stored as differences, keyed by the permanent `id` on each exercise in `plan.json`.
3. **The trainer never blocks.** It says it once, shows how solid the evidence is, and can be hidden.
4. **An update never applies itself during a workout.** The app shows a banner and waits for a tap.
5. **No secrets in code, no third-party scripts.** The CSP allows this site and `api.github.com` only. Adding a host means editing `connect-src` in `index.html`.

## Tests

`node --test tests/*.mjs` checks the trainer's rules and the data files. `push-worker/worker.test.mjs` runs the worker in Cloudflare's runtime (instructions at the top of the file).

## plan.json

`updated`, `goal` (185), `startMax`, `startDate` (a Monday; plan week N counts from it), `note`, `review` `{week,date,summary,changes[],next}`, `graphs`, `benchWeeks[]` `{week,label,day1,day3,day5: {sets,reps,weight,note?}}`, `templates[]` (`day1`–`day5` with `weekday`, plus extras; `optional` ones don't count toward the week; `replaces` counts as another day: `home-day1`–`home-day5` are the home versions, and the leg ones are abs on purpose), `library{}` (form cues, weight step `inc`, swaps). Template exercises: `{id, name, sets, reps, weight, rest, effort, note?}`; `"bench":"day1"` takes that week's numbers from `benchWeeks`.

## Private repo: `lift-log-data`

- `sessions/<id>.json`: one finished workout. `{id, templateId, templateName, status, date, startedAt, finishedAt, week, goal?, feel?, notes?, prs?, exercises[]: {name, swappedFrom?, note?, target, sets[{w, r, mi?}]}}`. `w` 0 is bodyweight. For cardio `r` is minutes and `mi` miles; for holds `r` is seconds. On assisted dips and pull-ups `w` is the machine's help.
- `app/changes.json`: goal, plan edits, own workouts and exercises, weigh-ins.

The phone reaches it with a fine-grained GitHub token that can only read and write that one repo. The app won't take a new classic token and warns if an old one is saved.

## Credits

Exercise photos and instructions: [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain. Typeface: Archivo, SIL Open Font License (`fonts/OFL.txt`).
