# PULSE

A personal jump rope training app. It plans a session for every day, adapts it to how you feel, uses a Polar H10 for heart rate when one is connected, and moves you up only when your body shows it is ready.

It is a web app made of plain files. There is no account, no server and no subscription. All data stays on the device you train with.

Related documents: [QA-REPORT.md](QA-REPORT.md) and [LIMITATIONS.md](LIMITATIONS.md).

## How the training works

Each week has three engine sessions (cardio conditioning), three short skill sessions and one recovery session. You pick the engine days.

Before every session you answer five questions: sleep, energy, soreness, left knee, and lower legs (calves, shins, Achilles). You also say whether you lifted that day. The answers change the session:

| What you report | What the app does |
| --- | --- |
| Good sleep and energy, quiet legs | Session runs as planned |
| Middling readiness | Volume cut by a quarter, intensity kept easy |
| Very low readiness | Recovery session instead |
| Knee 2 or 3 out of 10, or lower legs 3 or 4 | Jump volume cut to 60 to 70 percent, low impact steps only |
| Knee 4 or more, or lower legs 5 or more | No jumping. On an engine day you get a no jump cardio session |
| Leg training today | Jump volume trimmed by a fifth |

### Engine stages

There are 12 stages, from 8 rounds of 20 seconds up to 20 minutes unbroken. You move up after three sessions at the current stage that all meet these conditions: every round finished, effort 7 out of 10 or less, knee 2 or less, lower legs 3 or less, and either your heart rate showed the pace was sustainable or (with no sensor) you passed the talk test. The stage-up is confirmed at the next check-in, so your legs get a night to respond. If pain shows up that morning, the last session stops counting and the next days are lighter.

Two rough sessions in a row move you back one stage. Time alone never moves you up.

After stage 8, with 14 days free of pain flags, one engine day per week becomes faster tempo intervals. That session only runs on green days.

### The weekly jump budget

Your heart and lungs adapt in weeks. Tendons and the knee take months. So the app estimates how many jumps you do per week and caps the growth at 30 percent over your best recent week. When the budget runs out, the remaining rounds become no jump rounds (shadow bounce or side swings), so the cardio work still happens. After a break of two weeks or more the budget resets to a low floor and builds back up.

### Skills

17 skills in a tree, from shadow bounce to freestyle flow and double unders. Each has an animated demo, cues, common faults and a knee note. Mastery has three tiers based on how many clean reps you can do in a row. You count and log the number yourself.

### What the heart rate sensor changes

- Rest periods end early when your heart rate has come down, and extend (up to double) when it has not.
- A voice cue tells you to ease off when you stay above the cap for the day, and warns you near your max.
- After the last round the app measures how far your heart rate drops in 60 seconds.
- Progress charts compare heart rate across identical sessions and a fixed benchmark test.

With no valid reading the app says so and falls back to effort ratings and the talk test. It never shows a made up number.

### Your own music

In Settings, under Music, add songs you own. PULSE measures the tempo of each song. In every work round it picks a song whose beat is within 10 BPM of the rope speed for that round, then speeds it up or slows it down to match exactly, keeping the pitch. You jump on the beat. Slow songs around 55 to 65 BPM also fit, at two jumps per beat. In rests and warm-ups the song carries on at its normal tempo and lower volume. If no song fits a round, the metronome plays instead.

Rope speed per stage runs from 110 to 124 turns per minute, and 136 to 140 for tempo intervals. So songs from about 100 to 134 BPM cover the engine stages.

What works and what does not:

- MP3 files, and M4A files without copy protection (ripped CDs, iTunes purchases, Bandcamp and similar) work.
- Songs that exist only as an Apple Music subscription download are copy protected. No app outside Apple's own can read them.
- A web app cannot open the iTunes library or the iPhone Music app by itself. You pick the files once and PULSE keeps its own copy on the device.

The suggested place for the files is the `Pulse Music` folder in iCloud Drive (it sits next to this folder). Copy your favourite tracks there on the laptop, then on the iPhone tap "Add songs" and choose them from the Files app.

Detected tempo is an estimate. Use Play to listen, and Half, Double or Set BPM to correct a wrong reading.

## Where I changed the brief

- Rope work can replace running for fitness, but it does not replace the low level movement of 10,000 steps. A 15 minute session is about 300 to 2,500 jumps. Short walks around the house or office on top of this are still worth doing.
- "Rope every day" is kept, but only three days are real jumping volume at first. A beginner with a sensitive knee who jumps hard every day usually ends up with sore shins or an angry knee within a few weeks.
- Early engine sessions keep your heart rate up between rope rounds with marching and side swings, because a beginner cannot yet skip long enough for the rope alone to train the heart.
- There is no calorie counter. Chest strap calorie numbers are rough estimates, and fat loss depends mostly on food. The app tracks fitness instead.
- On leg training days, do the rope session a few hours after lifting or keep it for a skill day if you can.

## Try it on the Windows laptop

You need Node.js (already installed on this machine).

```powershell
node tools/serve.mjs
```

Then open http://localhost:8321 in Chrome or Edge. Both support Bluetooth on Windows, so you can connect the Polar H10 here to check the strap.

To run the automated tests:

```powershell
node --test tests/
```

## Put it on the iPhone

The app is live at https://m-solkar.github.io/pulse/ (GitHub Pages, repository `m-solkar/pulse`). To publish a change, commit it and run `git push`. The steps below describe how that hosting was set up, in case you ever move it.

The iPhone needs the app served from an HTTPS address. Opening the files from iCloud Drive in the Files app will not work. The simplest free host is GitHub Pages:

1. Create a free account at github.com.
2. Create a new public repository, for example `pulse`.
3. Upload everything in this folder to it (drag the files into the repository page, or use GitHub Desktop).
4. In the repository, open Settings, then Pages. Under "Build and deployment" choose "Deploy from a branch", branch `main`, folder `/ (root)`, and save.
5. After a minute or two the app is live at `https://YOUR-USERNAME.github.io/pulse/`.

The repository only holds the app's code. Your training data never leaves your phone. Netlify Drop and Cloudflare Pages work the same way if you prefer them.

### With the Polar H10 (recommended)

Safari on iPhone cannot use Bluetooth from a web page. Apple has not added Web Bluetooth to Safari, and Chrome on iPhone uses the same engine, so it has the same gap. The free Bluefy browser adds it.

1. Install "Bluefy - Web BLE Browser" from the App Store.
2. Open your PULSE address in Bluefy and bookmark it.
3. Wet the strap electrodes and put the H10 on.
4. Tap Connect in PULSE and pick the Polar H10 from the list.

Close Polar Beat, Polar Flow or any other app that holds the H10 first. The strap allows a second Bluetooth connection only if you turn that on in the Polar app's sensor settings.

### Without the sensor

Open the address in Safari, tap Share, then "Add to Home Screen". PULSE then opens full screen like a normal app and works offline. Heart rate features switch to effort ratings and the talk test.

### Pick one home for your data

Bluefy and Safari keep separate storage. Train in one of them. To move data, use Settings, then Export backup in one browser and import the file in the other.

## Backups

Go to Settings, then "Your data".

- Export backup saves one JSON file with everything, including heart rate traces. On iPhone it opens the share sheet, so you can save it to Files or iCloud Drive.
- Import replaces all data with a backup file. The previous data is kept once, and "Undo last import" brings it back.
- The app reminds you if you have not exported for two weeks.

Browsers can clear a site's storage if you do not open it for several weeks, so the backup file is your real safety net.

## Updating the app

Change the files, upload them to the host again, and raise the `CACHE` name at the top of `sw.js`. The phone picks up the new version the next time it opens the app while online. Saved data carries a schema number. If a future version changes the data layout, add one upgrade step to `MIGRATIONS` in `js/store.js` and old data and old backups keep working.

## Project layout

| File | What it holds |
| --- | --- |
| `index.html`, `css/app.css` | Page shell and all styling |
| `js/content.js` | Skills, stages, drills and coaching text. Edit this to change the programme |
| `js/engine.js` | Readiness, daily planning, progression, jump budget, records |
| `js/runner.js` | Workout timer and heart rate governed rest |
| `js/hr.js` | Bluetooth heart rate, validity checks, demo sensor |
| `js/store.js` | Saving, backup, import, data upgrades |
| `js/audio.js` | Beeps, voice, metronome |
| `js/bpm.js`, `js/music.js` | Song tempo detection, matching and playback |
| `js/app.js`, `js/screens.js`, `js/ui.js` | Screens |
| `js/charts.js`, `js/figures.js` | Charts and animated skill demos |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and Home Screen install |
| `tests/` | 86 automated tests |
| `tools/` | Local server and icon generator |

## Safety

This app gives training guidance. It is not medical advice. Stop for chest pain, dizziness or sharp joint pain. If knee pain lasts more than a couple of days, see a physiotherapist. Heart rate zones are estimates unless you enter your own values.
