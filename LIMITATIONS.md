# Known limitations

## Bluetooth on iPhone

- Safari on iPhone has no Web Bluetooth, and neither does a web app added to the Home Screen. Chrome and other iPhone browsers use the same engine and have the same gap. Apple has shown no plan to add it.
- The supported route is the free Bluefy browser. It is a third party app. If it is removed from the App Store or breaks on a future iOS version, the sensor link on iPhone stops working until another route exists.
- Safari extensions that add Web Bluetooth also exist (for example PolyBLE and beacio). PULSE uses only the standard API, so they may work, but I did not test them.
- I could not test the H10 link or any iPhone behaviour. See the checklist in QA-REPORT.md.
- A web page cannot keep a Bluetooth link alive with the phone locked or the app in the background. Keep PULSE on screen during a session. If the phone locks, the timer pauses and nothing is lost, but the sensor may need a few seconds to reconnect.
- The H10 allows one Bluetooth connection by default. Close other apps using it, or enable the second connection in the Polar app.

## No native app

A native iOS app would give background Bluetooth and Apple Health sync. Building one needs a Mac, or a paid cloud build service, plus either a $99 per year Apple developer account or reinstalling every 7 days with a free account. I judged that worse than the free web route for a first version. The training logic is separate from the screens, so it could be wrapped in a native shell later.

## Screen and sound

- Keeping the screen on uses the Screen Wake Lock feature. Safari supports it (from iOS 18.4 for Home Screen apps). Bluefy's support is unknown. If the screen dims, set Auto-Lock to Never before training. The session preview tells you when the browser lacks the feature.
- Voice cues use the phone's built in speech. Voice quality depends on the voices installed on the device.
- The app asks iOS to treat its sound as media playback so the silent switch does not mute cues. Whether that works in each browser is untested.
- Cues play over your music but do not lower its volume.

## Music

- PULSE cannot read the iTunes library or the iPhone Music app. You add files by hand, once per device.
- Copy protected Apple Music downloads cannot be used.
- Tempo detection was tested only on generated drum patterns. On real songs it will sometimes be wrong, most often by reading half or double the real tempo. Songs with a changing tempo get one average number and will drift off the beat.
- The app matches the tempo of the song to the rope speed. It does not line up the start of each beat with your jumps. You find the beat by ear, as you would with any song.
- A tempo shift of up to 10 BPM is small enough to sound natural. Pitch is kept by the browser's own audio engine, and the quality depends on the browser.
- Music was not tested on iPhone. iOS has strict rules on when a web page may start sound. If music does not start, tap Pause then Resume once.
- Songs are stored inside the browser and take the same space as the files. They are not included in the backup file, and they are separate in Bluefy and Safari.
- The benchmark test and the rhythm lock drill always use the metronome, so results stay comparable.

## What the app cannot measure

- It does not count jumps. Weekly jump numbers are estimated from work time and rope speed, and assume you jumped for the whole round. Trips and pauses make the real number lower.
- Clean run counts, effort, the talk test and all check-in answers are self reported.
- "Longest round completed" means you stayed in the round until the timer ended. The app cannot see whether you tripped.
- Technique is not assessed. The demos are schematic stick figures, not video. For a skill that will not click, a short video from a good coach on YouTube will help more than the animation.
- Max heart rate defaults to an age formula that can be wrong by 10 beats or more for one person. Zones, rest thresholds and the ease off cue all depend on it. Set your own max and resting rate when you know them. The app offers to update the max if the sensor sees a higher value, but a single spike from a loose strap could be wrong, so check that it looked steady.
- Heart rate recovery is measured while walking slowly on the spot. It is comparable with your own earlier numbers, not with clinical tests.
- Beat to beat intervals from the H10 are received and shown in the sensor panel, but the app does not calculate heart rate variability.

## Training programme

- The rules are conservative general practice for building impact tolerance. They are not a medical or physiotherapy plan for your knee. Pain thresholds in the app (for example "4 out of 10 means no jumping") are rules of thumb.
- The programme does not know your lifting plan beyond the "weights today" answer.
- The fastest possible path is one stage per week. Expect it to take longer.
- The benchmark test needs a metronome pace of 120 turns per minute. Until you can hold that for 30 seconds, the result says more about skill than fitness.
- Rope skipping does not replace all day movement. The app does not track steps.

## Data

- Data lives in one browser on one device. Bluefy and Safari do not share it. There is no sync.
- Browsers may clear a site's storage after weeks without use, and "Clear website data" in iOS settings erases it. Export backups.
- Import replaces all data. It does not merge two histories.
- Sessions run at test speed (`?speed=` in the address) are tagged and hidden from the progress charts, but they still count toward stage progress and records. Do not use test speed on the device you train with.

## Browser support

- Built for current Safari, Chrome and Edge. Very old browsers are not supported.
- Tested only in a Chromium browser on Windows.
- The layout is designed for a phone held upright. It works on a laptop but is not tuned for it.
