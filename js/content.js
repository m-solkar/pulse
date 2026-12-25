// Static training content: skills, stages, drills, copy.
// No logic here. Everything is plain data so it is easy to review and change.

export const TIER_NAMES = ['New', 'Learned', 'Solid', 'Mastered'];

// impact: 0 = no jumping, 1 = low, 2 = medium, 3 = high
// pre: list of [skillId, minimumTier]
// th: clean count needed for Learned, Solid, Mastered
// fig: parameters for the animated demonstration
export const SKILLS = [
  {
    id: 'shadow', name: 'Shadow bounce', row: 0, x: 3, impact: 1, pre: [], th: [20, 60, 120], unit: 'bounces',
    blurb: 'Bounce in rhythm with no rope. This teaches the small, quiet jump that every other skill is built on.',
    cues: ['Jump only 1 to 2 cm. Just enough for a rope to pass.', 'Land on the balls of your feet, heels hover.', 'Knees soft, never locked.', 'Hands by your hips, turning small circles.'],
    faults: ['Jumping high or tucking the knees. It triples the load on your knees and calves.', 'Landing flat footed or on the heels.'],
    knee: 'Lowest impact way to practise rhythm. Use it any time your knee asks for a lighter day.',
    fig: { feet: 'both', rope: 'none', h: 6, bpm: 120 },
  },
  {
    id: 'swing', name: 'Swing and catch', row: 0, x: 0, impact: 0, pre: [], th: [5, 10, 20], unit: 'catches',
    blurb: 'Swing the rope over your head and trap it under your toes. It teaches rope timing with no jumping at all.',
    cues: ['Rope starts behind your heels.', 'Turn from the wrists, elbows close to your ribs.', 'Lift your toes, let the rope slide under, trap it.', 'Step over, reset, repeat.'],
    faults: ['Big arm circles from the shoulders.', 'Looking down at the rope. Eyes forward.'],
    knee: 'No impact. Safe on any day.',
    fig: { feet: 'none', rope: 'catch', h: 0, bpm: 60 },
  },
  {
    id: 'sideswing', name: 'Side swing', row: 1, x: 0, impact: 0, pre: [['swing', 1]], th: [10, 30, 60], unit: 'swings',
    blurb: 'Both handles together, rope turning in a figure of eight beside your body. Your active rest move and the link between freestyle tricks.',
    cues: ['Hands together in front of your belt.', 'Draw a sideways figure of eight.', 'Rope taps the floor beside each foot.', 'Bounce your knees gently in time. Feet stay down.'],
    faults: ['Rope hitting the floor in front of you. Keep it beside you.', 'Stiff legs. Keep a light knee bounce.'],
    knee: 'No jumping. Use it to keep your heart rate up while your legs rest.',
    fig: { feet: 'none', rope: 'side', h: 0, bpm: 110 },
  },
  {
    id: 'basic', name: 'Basic bounce', row: 0, x: 1.5, impact: 2, pre: [], th: [10, 50, 150], unit: 'skips',
    blurb: 'Two feet, one jump per turn of the rope. The foundation skill.',
    cues: ['One small jump per turn. No double bounce.', 'Wrists turn the rope, elbows stay in.', 'Stay tall, eyes forward.', 'Quiet feet. If you can hear the landing, jump lower.'],
    faults: ['Double bouncing between turns.', 'Hands drifting wide, which shortens the rope and causes trips.', 'Kicking the feet back (donkey kick).'],
    knee: 'Keep the jump tiny and land soft. If the left knee complains, switch to shadow bounce or side swings.',
    fig: { feet: 'both', rope: 'fwd', h: 7, bpm: 120 },
  },
  {
    id: 'alt', name: 'Alternate foot step', row: 1, x: 1, impact: 2, pre: [['basic', 1]], th: [20, 60, 150], unit: 'skips',
    blurb: 'A light jog in place, one foot per turn. Easier to sustain than the basic bounce once it clicks.',
    cues: ['Think jogging on the spot, barely lifting the feet.', 'One foot lands per rope turn.', 'Stay on the balls of your feet.', 'Keep the rhythm even: left, right, left, right.'],
    faults: ['Lifting the knees high. Keep it low for now.', 'Leaning forward.'],
    knee: 'Each landing is on one leg, so keep the step low. Stop if the left knee feels sharp.',
    fig: { feet: 'alt', rope: 'fwd', h: 6, bpm: 126 },
  },
  {
    id: 'boxer', name: 'Boxer skip', row: 1, x: 2, impact: 1, pre: [['basic', 2]], th: [20, 80, 200], unit: 'skips',
    blurb: 'Shift your weight from foot to foot while both feet stay close to the floor. This is the long distance gear of rope skipping.',
    cues: ['Both feet leave the floor together, but one carries the weight.', 'Shift the weight every one or two jumps.', 'The resting foot just taps.', 'Relax your shoulders. This should feel easy.'],
    faults: ['Turning it into a high alternate step.', 'Swaying the whole body. Only the weight shifts.'],
    knee: 'Lets one leg rest at a time. The best step for long aerobic rounds with a sensitive knee.',
    fig: { feet: 'boxer', rope: 'fwd', h: 5, bpm: 126 },
  },
  {
    id: 'straddle', name: 'Side straddle', row: 2, x: 2, impact: 2, pre: [['basic', 2]], th: [10, 30, 60], unit: 'skips',
    blurb: 'Feet apart, feet together, like a small jumping jack over the rope.',
    cues: ['Open to shoulder width only.', 'Land apart on one turn, together on the next.', 'Knees track over toes. No caving in.'],
    faults: ['Opening too wide.', 'Knees collapsing inward on landing.'],
    knee: 'Keep the straddle narrow so the knees stay in line with the toes.',
    fig: { feet: 'straddle', rope: 'fwd', h: 7, bpm: 120 },
  },
  {
    id: 'backward', name: 'Backward bounce', row: 1, x: 3, impact: 2, pre: [['basic', 2]], th: [10, 30, 80], unit: 'skips',
    blurb: 'The basic bounce with the rope turning backward. It trains timing by feel, because you cannot see the rope coming.',
    cues: ['Rope starts in front of your toes.', 'Turn the wrists backward, elbows in.', 'Jump when you hear the rope tap the floor behind you.', 'Stay tall. Do not lean back.'],
    faults: ['Jumping too early.', 'Arms lifting up and out.'],
    knee: 'Same load as the basic bounce. Keep the jump small.',
    fig: { feet: 'both', rope: 'back', h: 7, bpm: 116 },
  },
  {
    id: 'heeltoe', name: 'Heel taps', row: 2, x: 1, impact: 2, pre: [['alt', 1]], th: [10, 30, 60], unit: 'skips',
    blurb: 'Tap one heel forward on each turn while the other foot carries the jump.',
    cues: ['Small hop on one foot, other heel taps in front.', 'Switch feet every turn.', 'The tap is light. No weight on the heel.'],
    faults: ['Putting weight on the tapping heel.', 'Reaching too far forward.'],
    knee: 'The landing leg takes the load. Keep taps close to the body.',
    fig: { feet: 'heel', rope: 'fwd', h: 6, bpm: 118 },
  },
  {
    id: 'skier', name: 'Skier', row: 2, x: 3, impact: 2, pre: [['basic', 2]], th: [10, 30, 60], unit: 'skips',
    blurb: 'Feet together, hopping a few centimetres side to side like a slalom skier.',
    cues: ['Feet stay glued together.', 'Move only 5 to 10 cm each side.', 'Upper body stays in the middle.'],
    faults: ['Travelling too far sideways.', 'Twisting the knees instead of moving the feet.'],
    knee: 'Sideways load can irritate a sensitive knee. Keep it very small and skip this one on caution days.',
    fig: { feet: 'skier', rope: 'fwd', h: 7, bpm: 120 },
  },
  {
    id: 'scissor', name: 'Scissors', row: 3, x: 2, impact: 2, pre: [['straddle', 1]], th: [10, 30, 60], unit: 'skips',
    blurb: 'One foot forward, one back, switching every turn.',
    cues: ['Feet split front to back by one foot length.', 'Switch in the air.', 'Weight stays centred between the feet.'],
    faults: ['Splitting too far.', 'Landing heavy on the front foot.'],
    knee: 'Keep the split short so the front knee is never loaded deep.',
    fig: { feet: 'scissor', rope: 'fwd', h: 7, bpm: 120 },
  },
  {
    id: 'swingjump', name: 'Side swing to jump', row: 2, x: 0, impact: 2, pre: [['sideswing', 2], ['basic', 2]], th: [5, 15, 30], unit: 'entries',
    blurb: 'Swing left, swing right, open the hands and jump through. The connector that makes freestyle possible.',
    cues: ['Count it: swing, swing, open, jump.', 'Open your hands wide at hip height as the rope comes down.', 'Jump on the first open turn.', 'Go back to a side swing whenever you need a breather.'],
    faults: ['Opening the hands late.', 'Stopping the rhythm between swing and jump.'],
    knee: 'Half of this move has no jumping. A good way to stretch a round without more impact.',
    fig: { feet: 'both', rope: 'sidejump', h: 7, bpm: 112 },
  },
  {
    id: 'highknee', name: 'High knees', row: 3, x: 1, impact: 3, pre: [['alt', 2]], th: [20, 50, 100], unit: 'skips',
    blurb: 'The alternate foot step with the knees driving up to hip height. A power and speed tool.',
    cues: ['Drive the knee up, not the foot back.', 'Stay tall, core tight.', 'Fast turnover, light contacts.'],
    faults: ['Leaning back.', 'Landing heavy.'],
    knee: 'High impact. Only on green days, in short sets.',
    fig: { feet: 'knees', rope: 'fwd', h: 8, bpm: 132 },
  },
  {
    id: 'cross', name: 'Criss cross', row: 3, x: 0, impact: 2, pre: [['swingjump', 1], ['basic', 2]], th: [3, 10, 25], unit: 'crosses',
    blurb: 'Cross your arms at the hips, jump through the loop, then open again.',
    cues: ['Cross low, at hip height, forearms touching.', 'Push the handles out past your hips so the loop stays wide.', 'Jump, then uncross on the next turn.', 'Practise the arm motion without jumping first.'],
    faults: ['Crossing at chest height, which makes the loop too small.', 'Bending forward to look at the hands.'],
    knee: 'Same load as the basic bounce.',
    fig: { feet: 'both', rope: 'cross', h: 7, bpm: 110 },
  },
  {
    id: 'double', name: 'Double under', row: 3, x: 3, impact: 3, pre: [['basic', 3]], minStage: 6, th: [1, 10, 30], unit: 'doubles',
    blurb: 'The rope passes twice under one jump. Your first real power skill.',
    cues: ['Jump a little higher, stay straight like a pencil.', 'Flick the wrists fast twice.', 'Land soft, go back to single bounces.', 'Start with: single, single, single, double.'],
    faults: ['Tucking the knees or piking.', 'Swinging from the arms instead of the wrists.'],
    knee: 'High landing force. Only on green days with a quiet knee, and only a few sets.',
    fig: { feet: 'both', rope: 'double', h: 16, bpm: 80 },
  },
  {
    id: 'sscross', name: 'Side swing cross', row: 4, x: 0, impact: 2, pre: [['cross', 1], ['swingjump', 2]], th: [3, 10, 20], unit: 'reps',
    blurb: 'Side swing straight into a crossed jump. A classic freestyle combination.',
    cues: ['Swing to one side.', 'The top hand crosses over as the rope comes down.', 'Jump the cross, open, swing to the other side.'],
    faults: ['Rushing the cross.', 'Crossing too high.'],
    knee: 'Same load as the basic bounce.',
    fig: { feet: 'both', rope: 'sscross', h: 7, bpm: 104 },
  },
  {
    id: 'flow', name: 'Freestyle flow', row: 4, x: 1.5, impact: 2, pre: [['swingjump', 1], ['boxer', 1], ['cross', 1], ['straddle', 1]], th: [30, 60, 120], unit: 'seconds',
    blurb: 'Link any four skills without stopping. No set order. This is where skipping becomes play.',
    cues: ['Pick four skills you own.', 'Change skill every 4 or 8 turns.', 'Use side swings to reset and breathe.', 'Stay relaxed. Smooth beats fast.'],
    faults: ['Planning too far ahead. Feel the rhythm instead.', 'Speeding up when a trick gets hard.'],
    knee: 'You choose the steps, so you control the load. Mix in boxer skip and side swings.',
    fig: { feet: 'boxer', rope: 'sidejump', h: 6, bpm: 116 },
  },
];

export const SKILL_BY_ID = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

// Conditioning stages. work and rest are seconds. cadence is rope turns per minute.
// Total work per session grows by about a third per stage at most.
export const STAGES = [
  { n: 1, name: 'First contact', rounds: 8, work: 20, rest: 40, cadence: 110 },
  { n: 2, name: 'Finding feet', rounds: 8, work: 30, rest: 40, cadence: 112 },
  { n: 3, name: 'Even split', rounds: 10, work: 30, rest: 30, cadence: 114 },
  { n: 4, name: 'Tipping point', rounds: 10, work: 40, rest: 30, cadence: 116 },
  { n: 5, name: 'Full minutes', rounds: 9, work: 60, rest: 40, cadence: 118 },
  { n: 6, name: 'Minute and a half', rounds: 8, work: 90, rest: 45, cadence: 120 },
  { n: 7, name: 'Two minute rounds', rounds: 6, work: 120, rest: 60, cadence: 120 },
  { n: 8, name: 'Three minute rounds', rounds: 5, work: 180, rest: 60, cadence: 120 },
  { n: 9, name: 'Fives', rounds: 4, work: 300, rest: 90, cadence: 122 },
  { n: 10, name: 'Eights', rounds: 3, work: 480, rest: 120, cadence: 122 },
  { n: 11, name: 'Twelves', rounds: 2, work: 720, rest: 120, cadence: 124 },
  { n: 12, name: 'Twenty unbroken', rounds: 1, work: 1200, rest: 0, cadence: 124 },
];

// Faster interval work. Unlocked only after stage 8 and a quiet knee.
export const INTERVAL_LEVELS = [
  { n: 1, name: 'Tempo 45s', rounds: 6, work: 45, rest: 135, cadence: 136 },
  { n: 2, name: 'Tempo 60s', rounds: 8, work: 60, rest: 120, cadence: 138 },
  { n: 3, name: 'One on, one off', rounds: 10, work: 60, rest: 60, cadence: 140 },
];

export const WARMUP = [
  { name: 'Ankle rocks and calf raises', cue: 'Rise onto your toes, lower slowly. Rock the ankles forward and back.', dur: 45 },
  { name: 'Hip hinge and easy squat', cue: 'Sit back to a depth your knee likes. No pain, no forcing.', dur: 45 },
  { name: 'Arm circles and wrist rolls', cue: 'Loosen the shoulders, then roll the wrists both ways.', dur: 30 },
  { name: 'March to shadow bounce', cue: 'March on the spot, then tiny bounces with no rope.', dur: 45 },
  { name: 'Side swings', cue: 'Both handles in one hand or together. Find the rhythm of the rope.', dur: 45 },
];

export const COOLDOWN = [
  { name: 'Easy walk', cue: 'Walk around slowly. Breathe through your nose.', dur: 60 },
  { name: 'Calf stretch, straight knee', cue: 'Heel down, knee straight. 30 seconds each side.', dur: 60 },
  { name: 'Calf stretch, bent knee', cue: 'Heel down, knee bent, for the lower calf and Achilles. 30 seconds each side.', dur: 60 },
];

export const RECOVERY_FLOW = [
  { name: 'Easy march', cue: 'March on the spot or walk around the room. Relaxed arms.', dur: 120 },
  { name: 'Calf stretch, straight knee', cue: 'Heel down, back knee straight. Switch sides at the halfway beep.', dur: 80 },
  { name: 'Calf stretch, bent knee', cue: 'Same position with the back knee bent. Switch sides at halfway.', dur: 80 },
  { name: 'Ankle circles', cue: 'Slow full circles, both directions, both ankles.', dur: 60 },
  { name: 'Shin raises', cue: 'Lean your back on a wall, heels out, lift your toes toward your shins. Slow reps.', dur: 60 },
  { name: 'Glute bridge', cue: 'On your back, feet flat. Lift the hips, squeeze, lower slowly.', dur: 60 },
  { name: 'Shallow wall sit', cue: 'Slide down a wall only as far as the knee is comfortable. Hold. Rest whenever you need.', dur: 60 },
  { name: 'Hip flexor stretch', cue: 'Half kneeling, tuck the pelvis, lean gently. Switch sides at halfway.', dur: 80 },
  { name: 'Slow breathing', cue: 'Sit or lie down. In through the nose for 4, out for 6. Watch your heart rate settle.', dur: 120 },
];

export const LOW_IMPACT_MOVES = [
  { name: 'Fast march, big arms', cue: 'Drive the arms. Feet stay low and quiet.' },
  { name: 'Shadow boxing', cue: 'Light feet, straight punches. Stay loose.' },
  { name: 'Side swings', cue: 'Figure of eight with the rope. Knees bounce, feet stay down.' },
  { name: 'Step jacks', cue: 'Jumping jack arms, but step one foot out at a time.' },
  { name: 'Heel digs with punches', cue: 'Tap a heel in front, punch the opposite hand.' },
];

export const FOCUS_CUES = [
  { title: 'Quiet feet', text: 'If you can hear your landings, jump lower. Aim for silent contacts.' },
  { title: 'Wrists, not arms', text: 'Keep the elbows near your ribs. Only the wrists turn the rope.' },
  { title: 'Small jump', text: 'One to two centimetres is enough. Height is wasted energy and extra knee load.' },
  { title: 'Tall and loose', text: 'Eyes forward, shoulders down, jaw relaxed.' },
  { title: 'Even rhythm', text: 'Lock to the beat. Every turn should sound the same.' },
  { title: 'Breathe through the nose', text: 'If you must mouth breathe in an easy round, slow the rope a little.' },
];

export const CHAPTERS = [
  { id: 'c1', name: 'First contact', line: 'Learn to bounce without hurting anything.' },
  { id: 'c2', name: 'Find the rhythm', line: 'Make the rope feel easy and find your cruising step.' },
  { id: 'c3', name: 'Build the engine', line: 'Turn short rounds into real aerobic work.' },
  { id: 'c4', name: 'Flow', line: 'Link skills and hold long, relaxed efforts.' },
  { id: 'c5', name: 'Power', line: 'Add speed and spring on top of a wide base.' },
];
