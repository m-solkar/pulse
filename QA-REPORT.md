# PULSE QA report

Version 1.1.0, tested on 25 December 2026.

## Summary

| Area | How it was tested | Result |
| --- | --- | --- |
| Training logic | 26 automated tests | Pass |
| Workout timer | 17 automated tests with a fake clock | Pass |
| Sensor handling | 16 automated tests with a fake Bluetooth device | Pass |
| Storage, backup, import | 10 automated tests | Pass |
| Music tempo detection and matching | 17 automated tests on generated drum patterns | Pass |
| Music playback | Manual run in a Chromium browser with generated test songs | Pass |
| Music with real songs, and on iPhone | Not tested | Open |
| Screens and flows | Manual run in a Chromium browser at iPhone size | Pass, 4 defects found and fixed |
| Offline use | Server stopped, page reloaded | Pass |
| Polar H10 over real Bluetooth | Not tested. No hardware was available | Open |
| iPhone 17 (Safari, Home Screen, Bluefy) | Not tested. No device was available | Open |

All 86 automated tests pass. Run them with `node --test tests/`.

Nothing in this report was verified on a real Polar H10 or a real iPhone. Every sensor result below comes from simulated input. The checklist at the end covers what you need to confirm on your own hardware.

## What "simulated" means here

Three kinds of stand-in were used, and none of them is hardware:

- Fake clock. The timer tests feed the workout runner invented timestamps, so a 15 minute session runs in milliseconds.
- Fake Bluetooth device. The sensor tests use an object that behaves like a Bluetooth heart rate strap: it sends data packets in the standard format, drops the link, refuses to reconnect, and so on.
- Demo sensor. The browser run used the app's built in simulated heart rate, which is labelled "Simulated" on screen.

## Training logic (automated)

- Max heart rate for age 35 is 184 and is labelled an estimate. Zones switch to the heart rate reserve method when a resting rate is set.
- The weekly schedule gives three engine days, one recovery day and skill days on the rest, including when Sunday is an engine day.
- Readiness: green, amber and red levels. Knee 4 or more removes all jumps. Knee 2 to 3 cuts volume to 60 percent.
- A red day becomes a recovery session. Knee pain on an engine day gives a no jump cardio session with zero estimated jumps.
- A stage-up needs three good sessions and then a pain free check-in. 28 days of check-ins with no qualifying sessions leave the stage unchanged.
- Pain the morning after removes the session from the count and starts a deload.
- A session does not count when: volume was reduced, a round was cut, effort was above 7, knee was above 2, lower legs above 3, heart rate needed extra rest in more than a quarter of rounds, or (with no sensor) the talk test failed.
- A simulated or poor quality heart rate signal is never treated as a measurement.
- Two rough sessions in a row step the stage back, never below 1.
- The weekly jump budget has a floor of 2,000, grows by at most 30 percent, converts extra rounds to no jump rounds, and resets after two weeks off.
- Every skill can be unlocked, prerequisites always sit earlier in the tree, and double unders also need engine stage 6.
- 1,008 generated plans (12 stages, 2 interval states, 6 kinds of check-in, 7 weekdays) were checked: every one has valid durations, and every knee pain day has zero jumps.
- Rest days never break the consistency count. A week of only recovery sessions counts in full.
- Records and the Recovery score ignore simulated heart rate.

Two long simulations:

- An athlete who does everything right for 20 weeks moves at most one stage per week, never exceeds the weekly jump budget, and reaches stage 12 in week 14. That is the fastest path the rules allow. A real person will be slower.
- An athlete whose knee flares every sixth day gets zero jumps on those days, is held at stage 4 or below after 8 weeks, and never unlocks intervals.

## Workout timer (automated)

- A full stage 1 session runs for its planned time to within one tick (0.2 seconds).
- Uneven tick timing (16 ms to 1.2 s between ticks) causes no drift, and work seconds are counted exactly. This test found a real bug, described below.
- A gap of 90 seconds between ticks (phone locked, app in background) pauses the session. The time remaining is unchanged afterwards.
- Pause and resume keep the remaining time.
- Heart rate governed rest: ends about 3 seconds after recovery once the minimum has passed, extends in 10 second steps up to the limit while heart rate stays high, and keeps its planned length when there is no valid reading.
- Invalid readings are stored as gaps. Coverage and averages use valid seconds only.
- Heart rate recovery is the drop across the 60 second check, and is left empty if either end has no valid reading.
- Sensor loss and return are each announced once.
- The ease off cue and the near max warning fire only from valid readings.
- The pain stop jumps straight to the cooldown and records the session as ended for pain.
- A session saved mid rest and restored ten minutes later finishes with the same totals as one that was never interrupted.

## Sensor handling (automated, fake device)

- Heart rate packets are parsed in 8 bit and 16 bit form, with skin contact flags, energy field and beat intervals.
- Malformed packets give no value.
- A browser with no Web Bluetooth is reported as unsupported.
- No packet for more than 4 seconds makes the reading stale.
- No skin contact, 0 bpm and 240 bpm are all rejected.
- A dropped link is retried after 1, 2 and 4 seconds and so on. After reconnecting, the old value is not reused.
- After 12 failed retries the app reports the sensor as disconnected.
- A manual disconnect does not trigger retries. Cancelling the device picker returns to idle.

## Storage (automated)

- Save then load returns identical data.
- Export then import on a clean device restores everything, including heart rate traces.
- A file that is not a backup, a damaged backup, and a backup from a newer version are all rejected without changing existing data.
- An import can be undone once.
- A save with no schema number and missing fields is upgraded and still produces a valid plan.
- If the main database is empty or broken, the state is recovered from the mirror copy.
- A failed write raises an error (the app then shows a warning) instead of failing silently.
- One year of daily sessions takes about 270 KB of state, well inside storage limits.

## Music (automated and browser, generated audio only)

No real song was used in any test. The test audio was generated drum patterns with a known tempo.

- Detection was within 1 BPM for patterns from 84 to 150 BPM, and within 1.5 BPM with heavy noise and loose timing.
- A 60 BPM pattern reads as 120, and a 168 BPM pattern can read as 84. This half or double confusion is normal for tempo detection, which is why each song has Half, Double and Set BPM buttons.
- Silence and clips under 8 seconds give no tempo.
- Matching never picks a song more than 10 BPM from the rope speed, never shifts tempo by more than 10 BPM, rotates to the song played longest ago, and keeps the current song while it still fits.
- In the browser, three generated songs were added and read as 104.2, 116.8 and 150.0 BPM (true values 104, 117, 150). A file that was not audio was rejected with a clear message.
- In a stage 1 session (110 turns per minute) the 104 BPM song played at 1.056 times speed with pitch correction on and the metronome off. In the rest it returned to normal speed at lower volume. Pause stopped it, resume restarted it, and ending the session stopped it.

Real songs have tempo changes, quiet intros and off beat rhythms, so expect some wrong readings. I did not measure how often.

## Browser run (manual, Chromium, simulated heart rate)

Done at 402 x 874 (iPhone 17 size) and 375 x 667 (small phone).

- Onboarding, check-in, session preview and start.
- Player: one screen with no scrolling at both sizes. Timer, round counter, cue, heart rate tile, next up line and four controls all visible.
- Pause, resume, pain confirmation, and "+15 s rest".
- Page reloaded mid session: the Today screen offered to resume, and the session continued from the same round.
- Session log, summary with heart rate trace and zone bars, "Simulated" labels on every heart rate number.
- Session with no sensor: the tile showed "Not connected" and the talk test line, and the summary marked heart rate as missing.
- Pain stop: went to cooldown, summary explained the deload, session did not count toward the stage.
- Skills tree, a skill page with its animation, Progress, Athlete and Settings screens.
- Backup exported and imported through the paste box, with identical state afterwards.
- Offline: with the server stopped, a reload still opened the app with its data.
- No errors in the browser console apart from the one caused on purpose by stopping the server.

## Defects found and fixed

1. Timer miscounted seconds when ticks arrived late. With uneven ticks, a second sampled just after a segment change was credited to the wrong segment (41 work seconds instead of 40). The runner now advances in exact steps to each second and each segment boundary.
2. Skill sessions ignored the weekly jump budget. In the 20 week simulation, week 4 went over the cap. Skill and benchmark sessions now check the budget too.
3. Basic bounce could be logged while locked. Stage 1 uses the basic bounce, but the tree had it behind two other skills. It is now open from day one.
4. Offline cache served old files after an update. The service worker now tries the network first and falls back to the cache.

Smaller fixes: the first skill session was 17.5 minutes and was trimmed to under 16, the skill tree layout was untangled, and the records calculation was made faster.

## Not tested

- A real Polar H10 connection, in any browser.
- Any iPhone: Safari, Home Screen install, or Bluefy.
- Voice cues and beeps through earphones on iPhone, and how they behave with the silent switch.
- Whether the screen stays awake in Bluefy.
- File export through the iOS share sheet.
- Bluetooth range and dropouts while actually skipping.
- Music with real songs, in any browser. Music on iPhone at all: whether playback starts, whether the tempo shift keeps the pitch, and whether the volume drops under voice cues.
- Sessions longer than about 15 minutes in a real browser (longer ones were only run with the fake clock).

## Hardware checklist for you

Run these once on your own devices. Each takes a minute or two.

On the Windows laptop, in Chrome or Edge:

1. Settings, Connect: the H10 appears in the picker and the status becomes "live".
2. The sensor panel shows a plausible heart rate, rising packet count, skin contact "yes", beat intervals and battery level.
3. Lift the strap off your chest: within a few seconds the reading shows "No skin contact" or "No fresh reading", not a number.
4. Walk out of range and back: status goes to "Reconnecting" and returns to "live" by itself.

On the iPhone, in Bluefy:

5. The app opens at your HTTPS address and connects to the H10.
6. Start a session with earphones in: you hear beeps, the voice and the metronome. Try it with the silent switch on.
7. Leave the phone untouched for two minutes during a session: does the screen stay on? If not, set Auto-Lock to Never before training.
8. Lock the phone for 30 seconds mid session and unlock: the app shows "Paused" and resumes without losing time. Check whether the sensor reconnects.
9. Finish a session: the summary shows a heart rate trace labelled "Sensor", and a 60 second recovery number.
10. Settings, Export backup: the share sheet opens and the file saves to Files.

12. Settings, Music, Add songs: pick two or three tracks from the Files app. Check that each gets a tempo, that Play works, and that the tempo looks right when you tap along.
13. Start a session with music on: a song plays in the work round, on the beat of the rope speed, and gets quieter when the voice speaks.

On the iPhone, in Safari:

11. Add to Home Screen, then turn on Airplane Mode and open the app: it loads and shows your data.

If any step fails, note which one. Steps 6, 7 and 10 are the ones most likely to differ between Bluefy and Safari.
