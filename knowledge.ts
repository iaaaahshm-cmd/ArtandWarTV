/**
 * knowledge.ts
 * ─────────────────────────────────────────────────────────────────────────
 * Constraint-Led Training Generator — knowledge base + logic layer
 *
 * Built for the You-Jitsu AI Coach (youjitsuomaha.com/aicoachsolo) as a new
 * capability alongside technique Q&A. Instead of answering "how do I do an
 * armbar," this module turns a stated problem ("I keep losing mount") into
 * a structured, constraint-led practice game — and can also assemble a full
 * class plan from a few guided answers.
 *
 * Design intent (from the CLA / ecological dynamics coaching literature):
 *  - Games are defined by manipulating task constraints, not by describing
 *    technique steps. Skill is meant to emerge from the constraints, not be
 *    told to the student.
 *  - "Scaling" a game means exaggerating or relaxing constraints, not adding
 *    new information — the beginner and competition versions of a game teach
 *    the same underlying skill at different difficulty.
 *  - No live model call is required for the core experience: matching and
 *    plan-building are deterministic against this data set, per the original
 *    design note ("you don't necessarily need a constantly reasoning model").
 *    This file has zero external dependencies and can run entirely server-
 *    or client-side in the existing AI Coach app, or be exposed as a tool the
 *    conversational coach calls.
 *
 * Drop this file into the app (e.g. /lib/knowledge.ts) and either:
 *   (a) call buildClassPlan()/findBestGame() directly from a server action /
 *       API route, or
 *   (b) expose them as callable tools/functions to the existing AI Coach
 *       chat so it can invoke this system when it recognizes a positional
 *       complaint or a "build me a class" request.
 *
 * To extend: add a new ConstraintGame entry, list it in FOCUS_MAP if it's a
 * new focus category, and give it 1-2 warmupIds from WARMUP_GAMES (or add a
 * new warmup). Nothing else needs to change.
 * ─────────────────────────────────────────────────────────────────────────
 */

// ============================================================================
// TYPES
// ============================================================================

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'competition';

export type GiMode = 'gi' | 'nogi' | 'both';

export type Role = 'offense' | 'defense' | 'both';

export type FocusCategory =
  | 'mount'
  | 'side-control'
  | 'guard'
  | 'closed-guard'
  | 'half-guard'
  | 'back-control'
  | 'takedowns'
  | 'turtle'
  | 'scrambles'
  | 'leg-locks';

export interface ScalingByLevel {
  beginner: string;
  intermediate: string;
  advanced: string;
  competition: string;
}

export interface ConstraintGame {
  id: string;
  focus: FocusCategory;
  role: Role;
  /** Short display name, e.g. "Mount — Top Control & Retention" */
  label: string;
  /** Free-text phrases this game should match, for findBestGame() */
  keywords: string[];
  /** Short verbatim phrases (exact substrings of objective/constraints/learningGoal)
   *  worth calling out at a glance — e.g. for a coach jotting notes on a whiteboard.
   *  Rendered via markupText()/a highlight component wherever they appear. */
  highlights: string[];
  /** The single, measurable goal of the game */
  objective: string;
  /** 3-5 rules that shape the game — this is where the learning happens */
  constraints: string[];
  /** What the constraint is actually training, in plain language */
  learningGoal: string;
  /** Same game, four difficulty settings — achieved by adjusting constraints, not adding technique */
  scaling: ScalingByLevel;
  /** Short verbal cues a coach can call out live during rounds */
  coachingCues: string[];
  /** How the game changes (or doesn't) between gi and no-gi */
  giNote: string;
  /** Suggested round structure */
  duration: string;
  /** id of the complementary game that trains the other side of this position, if any */
  pairId: string | null;
  /** ids into WARMUP_GAMES that prep this specific game well */
  warmupIds: string[];
}

export interface WarmupGame {
  id: string;
  title: string;
  duration: string;
  description: string;
}

export interface ClassPlanBlock {
  name: string;
  minutes: number;
  details: string[];
  /** Phrases worth highlighting within this block's details, if any (see ConstraintGame.highlights) */
  highlightPhrases?: string[];
}

export interface ClassPlan {
  title: string;
  focusStatement: string;
  giMode: GiMode;
  level: SkillLevel;
  goal: 'competition' | 'hobbyist';
  totalMinutes: number;
  blocks: ClassPlanBlock[];
  coachingCues: string[];
  reviewPrompts: string[];
}

export interface BuildClassPlanOptions {
  focus: FocusCategory;
  role: Role;
  gi: GiMode;
  level: SkillLevel;
  goal: 'competition' | 'hobbyist';
  lengthMinutes: 60 | 90;
}

// ============================================================================
// FOCUS CATEGORY LABELS + LOOKUP
// ============================================================================

export const FOCUS_LABELS: Record<FocusCategory, string> = {
  mount: 'Mount',
  'side-control': 'Side Control',
  guard: 'Open Guard',
  'closed-guard': 'Closed Guard',
  'half-guard': 'Half Guard',
  'back-control': 'Back Control',
  takedowns: 'Takedowns',
  turtle: 'Turtle',
  scrambles: 'Scrambles',
  'leg-locks': 'Leg Locks',
};

/** Maps a focus category + role to a ConstraintGame id. Scrambles ignores role. */
export const FOCUS_MAP: Record<FocusCategory, { offense: string; defense: string }> = {
  mount: { offense: 'mount-offense', defense: 'mount-defense' },
  'side-control': { offense: 'side-control-offense', defense: 'side-control-defense' },
  guard: { offense: 'guard-passing', defense: 'guard-retention' },
  'closed-guard': { offense: 'closed-guard-offense', defense: 'closed-guard-defense' },
  'half-guard': { offense: 'half-guard-offense', defense: 'half-guard-defense' },
  'back-control': { offense: 'back-control-offense', defense: 'back-defense' },
  takedowns: { offense: 'takedowns-offense', defense: 'takedowns-defense' },
  turtle: { offense: 'turtle-offense', defense: 'turtle-defense' },
  scrambles: { offense: 'scrambles', defense: 'scrambles' },
  'leg-locks': { offense: 'leg-locks-offense', defense: 'leg-locks-defense' },
};

// ============================================================================
// WARM-UP GAMES
// ============================================================================

export const WARMUP_GAMES: WarmupGame[] = [
  {
    id: 'hip-escape-shuttle',
    title: 'Hip Escape Shuttle',
    duration: '3-4 min',
    description:
      "Partners shrimp side to side across a short lane, one chasing the other's hip without touching. Pure movement and shape, no resistance yet.",
  },
  {
    id: 'bridge-shrimp-flow',
    title: 'Bridge-and-Shrimp Flow',
    duration: '3 min',
    description:
      'Solo or light-partner flow drilling the bridge (upa) directly into a hip escape, rotating through both directions. The base movement underneath most escapes.',
  },
  {
    id: 'technical-standup-circuit',
    title: 'Technical Stand-Up Circuit',
    duration: '2-3 min',
    description:
      'Both partners drill the technical stand-up on a signal, adding a light hand-fight once the base movement is smooth.',
  },
  {
    id: 'grip-fighting-hands',
    title: 'Hands-Only Grip Fighting',
    duration: '3-4 min',
    description:
      'Standing or seated, partners battle for grips only. No feet leave the ground, no takedown attempts, just sharpening the hand-fight before the live round.',
  },
  {
    id: 'sprawl-reaction-drill',
    title: 'Sprawl Reaction Drill',
    duration: '2-3 min',
    description:
      "Coach or partner calls 'shoot' at random intervals. The defender sprawls and refaces as fast as possible, resetting to a neutral stance each time.",
  },
  {
    id: 'entanglement-hip-rotation',
    title: 'Entanglement Hip Rotation Drill',
    duration: '3-4 min',
    description:
      'Solo or very light partner drill rotating the hips and freeing the knee within a leg entanglement shape, building the specific rotational mobility leg lock defense depends on — done slow and controlled, never fast.',
  },
];

// ============================================================================
// REVIEW / REFLECTION PROMPTS (cool-down)
// ============================================================================

export const REVIEW_PROMPTS: string[] = [
  "What did you notice about your partner's weight or balance right before the position changed?",
  "At what exact moment did you feel 'stuck,' and what was the first thing you tried?",
  "What's one adjustment you'll make the next time you're in this exact spot?",
  'Did you rely on strength or speed anywhere you could have used position or timing instead?',
  "What cue from today would you give a training partner who's stuck in this same spot?",
  "What did the constraint — the extra rule — force you to feel that free rolling wouldn't have?",
  "Which scaling level felt closest to 'productive struggle' — hard, but not hopeless?",
  "If you only kept one detail from today's class, what would it be?",
];

// ============================================================================
// CONSTRAINT GAMES — the core knowledge base
// ============================================================================

export const CONSTRAINT_GAMES: ConstraintGame[] = [
  // ── MOUNT ──────────────────────────────────────────────────────────────
  {
    id: 'mount-offense',
    focus: 'mount',
    role: 'offense',
    label: 'Mount — Top Control & Retention',
    keywords: [
      'losing mount', 'keep mount', 'hold mount', 'maintain mount', 'top mount',
      'mount retention', 'lose top position', 'people escape my mount',
    ],
    highlights: ['Maintain mount for 30-60 seconds', 'elbows tight', 'may not cross-face', 'No submissions', 'Reset immediately', 'hip pressure', 'staying heavy and centered', 're-center hips after every movement', 'one underhook already secured', '2-minute round'],
    objective: 'Maintain mount for 30-60 seconds without being swept or having your guard recovered.',
    constraints: [
      'Bottom starts with elbows tight and both hands framing on your hips or biceps.',
      'Top may not cross-face or control the head with the hands.',
      'No submissions — this round is about position only.',
      "Reset immediately the moment bottom recovers guard or reverses you.",
    ],
    learningGoal:
      "Builds hip pressure, weight distribution, and the ability to read and follow the bottom player's hips instead of relying on upper-body grips.",
    scaling: {
      beginner: 'Bottom may only bridge (upa) — no hip escapes yet. Top focuses purely on staying heavy and centered.',
      intermediate: 'Bottom can bridge and hip escape freely. Top must actively re-center hips after every movement.',
      advanced: 'Bottom starts with one underhook already secured. Top must control the far side before it develops.',
      competition: 'Full resistance both directions, 2-minute round, scored like a match — point to bottom for escape or reversal.',
    },
    coachingCues: [
      'Heavy hips, not heavy hands',
      'Chase the hip, not the far-away limb',
      'Stay low and connected the whole round',
      "Match their movement before you try to stop it",
    ],
    giNote: 'Gi: bottom may frame with grips on the collar or sleeve. No-Gi: bottom frames on wrists and biceps only.',
    duration: '4-6 rounds x 45-60 sec, switch top/bottom each round',
    pairId: 'mount-defense',
    warmupIds: ['bridge-shrimp-flow', 'hip-escape-shuttle'],
  },
  {
    id: 'mount-defense',
    focus: 'mount',
    role: 'defense',
    label: 'Mount — Escape & Recovery',
    keywords: [
      'escape mount', 'stuck under mount', "can't get out of mount", 'mount escape',
      'trapped in mount', "can't escape mount",
    ],
    highlights: ['Escape to guard or half guard', 'no posturing up', 'one arm already trapped', 'control must come from weight, not grabbing', 'Reset if bottom is fully controlled', 'framing under pressure', 'build a frame and get one knee back in', "doesn't hunt submissions", 'chases the choke or armbar', 'survive 60 seconds'],
    objective: 'Escape to guard or half guard, or reverse the position, before the round ends.',
    constraints: [
      'Top must keep weight low and chest-connected — no posturing up.',
      'Bottom starts with one arm already trapped across the body, simulating a rough scramble entry.',
      "Top cannot pin bottom's hips flat with the hands — control must come from weight, not grabbing.",
      'Reset if bottom is fully controlled and stalls, with no attempt to move, for 5 seconds.',
    ],
    learningGoal:
      'Develops framing under pressure, hip movement while compromised, and the patience to create one small space before exploding.',
    scaling: {
      beginner: "Top stays completely static (a 'dead weight' mount). Bottom's only job is to build a frame and get one knee back in.",
      intermediate: "Top follows the escape attempt but doesn't hunt submissions.",
      advanced: 'Top actively chases the choke or armbar if bottom slips, forcing bottom to escape and defend at once.',
      competition: 'Full live mount. Bottom must escape or survive 60 seconds; top scores for maintaining or submitting.',
    },
    coachingCues: [
      'Elbow to knee before knee to elbow',
      'Frame first, then move — never move without a frame',
      'Small space, big explosion',
      'Protect your neck on the way out',
    ],
    giNote: 'Gi: watch for collar chokes while you frame. No-Gi: watch for the far-side arm getting isolated.',
    duration: '4-6 rounds x 45-60 sec, switch each round',
    pairId: 'mount-offense',
    warmupIds: ['hip-escape-shuttle', 'technical-standup-circuit'],
  },

  // ── SIDE CONTROL ───────────────────────────────────────────────────────
  {
    id: 'side-control-offense',
    focus: 'side-control',
    role: 'offense',
    label: 'Side Control — Top Retention',
    keywords: [
      'hold side control', 'maintain side control', 'people escape my side control',
      'keep side control', 'side control retention', "can't hold side control",
    ],
    highlights: ['Control side control for a full round', 'framing on your hip and near shoulder', 'head or shoulder pressure only', 'knees off the mat for the first 15 seconds', 'comes to their knees, or stands', 'moving pressure', 'respond to hip escapes with hips, not hands', 'no hip escapes', 're-establish pressure after every hip movement', 'underhooking one arm', 'advancing to mount or back'],
    objective: 'Control side control for a full round without the bottom player escaping to guard or standing.',
    constraints: [
      'Bottom starts with both hands framing on your hip and near shoulder.',
      'Top may not use a cross-face grip with the hands — head or shoulder pressure only.',
      'Top must keep both knees off the mat for the first 15 seconds of every round.',
      'Reset if bottom recovers guard, comes to their knees, or stands.',
    ],
    learningGoal:
      "Builds connected, moving pressure and teaches the top player to respond to hip escapes with hips, not hands.",
    scaling: {
      beginner: 'Bottom may only push and frame — no hip escapes.',
      intermediate: 'Bottom escapes freely; top must re-establish pressure after every hip movement.',
      advanced: 'Bottom starts already underhooking one arm.',
      competition: 'Live round — point to bottom for standing or recovering guard, point to top for advancing to mount or back.',
    },
    coachingCues: [
      'Pressure travels through your chest, not your hands',
      'Chase the hip escape with your hip, not your arm',
      'Stay heavy, stay moving',
      'Control the near-side hip before anything else',
    ],
    giNote: "Gi: bottom may grip your far collar or sleeve to frame. No-Gi: underhook and cross-face pressure only.",
    duration: '4 rounds x 60 sec',
    pairId: 'side-control-defense',
    warmupIds: ['bridge-shrimp-flow'],
  },
  {
    id: 'side-control-defense',
    focus: 'side-control',
    role: 'defense',
    label: 'Side Control — Escapes',
    keywords: [
      'stuck in side control', "can't escape side control", 'side control escape',
      'pinned side control', 'trapped side control', 'get stuck in side control',
    ],
    highlights: ['Recover guard, get to your knees, or stand up', 'chest-to-chest connection at all times', 'frame already built', 'No submissions from the top', 'hips are completely flat with no frame', 'move the hips before the hands', 'get one knee inside the frame', 'repositions to maintain pressure', 'knee-on-belly or north-south', 'scores for standing or recovering guard'],
    objective: 'Recover guard, get to your knees, or stand up within the round.',
    constraints: [
      'Top must maintain chest-to-chest connection at all times — no sitting up to build separation.',
      'Bottom starts with a frame already built, forearm across the hip or collarbone.',
      'No submissions from the top this round — pure positional escape practice.',
      "Reset the moment bottom's hips are completely flat with no frame for 5 seconds.",
    ],
    learningGoal:
      'Teaches the bottom player to create a frame-made space, then move the hips before the hands, and to turn toward the top player rather than away.',
    scaling: {
      beginner: "Top stays static; bottom's only task is to get one knee inside the frame.",
      intermediate: 'Top actively repositions to maintain pressure as bottom moves.',
      advanced: 'Top may transition to knee-on-belly or north-south to test the reframe.',
      competition: 'Live round — bottom scores for standing or recovering guard, top scores for advancing to mount or back.',
    },
    coachingCues: [
      'Frame before you move, always',
      'Turn into them, not away',
      'Elbow connects to knee — close the door',
      'Small hip shift creates the space for the big one',
    ],
    giNote: 'Gi: use the collar and far sleeve to frame and off-balance. No-Gi: underhook the far arm when it appears.',
    duration: '4 rounds x 60 sec',
    pairId: 'side-control-offense',
    warmupIds: ['hip-escape-shuttle', 'bridge-shrimp-flow'],
  },

  // ── GUARD (open guard passing / retention) ────────────────────────────
  {
    id: 'guard-passing',
    focus: 'guard',
    role: 'offense',
    label: 'Guard Passing',
    keywords: [
      "can't pass guard", 'guard passing', 'pass guard', 'passing is a nightmare',
      "can't get past guard", 'struggle passing', 'no passing game',
    ],
    highlights: ['Pass to side control, mount, or knee-on-belly', 'no submission attempts, no grips above the belt', "control at least one of bottom's legs", 'resets to open guard, not closed guard', 'posture is broken flat', 'read leg position and hip angle', 'no active retention movement', 'retracts the hips and resets frames and hooks', 'De La Riva or half guard', 'live legs and off-balancing'],
    objective: 'Pass to side control, mount, or knee-on-belly before the round ends.',
    constraints: [
      'Bottom may only use legs and hips to defend — no submission attempts, no grips above the belt.',
      "Top must control at least one of bottom's legs at all times.",
      'Bottom resets to open guard, not closed guard, at the start of every round.',
      "If top's posture is broken flat onto bottom's chest for more than 3 seconds, reset the round.",
    ],
    learningGoal:
      'Builds pressure-based passing sequences and teaches the top player to read leg position and hip angle instead of rushing one technique.',
    scaling: {
      beginner: 'Bottom stays seated and static, only recovering guard with the legs — no active retention movement.',
      intermediate: 'Bottom actively retracts the hips and resets frames and hooks.',
      advanced: 'Bottom is allowed one specific guard (e.g. De La Riva or half guard) to specialize the problem.',
      competition: 'Full open guard passing, live legs and off-balancing. Bottom scores for sweeps, top scores for the pass.',
    },
    coachingCues: [
      'Kill the connection before you try to pass',
      'Pressure first, technique second',
      'Chase the hip, not the foot',
      "Stay heavy through the pass, don't rush the last step",
    ],
    giNote: 'Gi: bottom may use collar and sleeve grips to retain. No-Gi: overhooks and underhooks replace the grips.',
    duration: '4 rounds x 90 sec',
    pairId: 'guard-retention',
    warmupIds: ['grip-fighting-hands', 'hip-escape-shuttle'],
  },
  {
    id: 'guard-retention',
    focus: 'guard',
    role: 'defense',
    label: 'Guard Retention (Open Guard)',
    keywords: [
      'guard gets passed', "can't keep guard", 'guard retention', 'guard keeps getting passed',
      'retain guard', 'people pass my guard easily', 'my guard gets passed too easily',
    ],
    highlights: ['Prevent the top player from reaching side control, mount, or knee-on-belly', 'one foot or shin connected', 'knee-cut or over-under pass in the first 20 seconds', 'pure retention focus', 'completes any positional pass', 'hip mobility', 're-guarding reflexes', 'telegraphs direction', 'moderate speed and live resistance', 'butterfly or De La Riva', 'Full-speed passing'],
    objective: 'Prevent the top player from reaching side control, mount, or knee-on-belly for the full round.',
    constraints: [
      'Bottom must keep at least one foot or shin connected to the top player at all times.',
      'Top may not use a knee-cut or over-under pass in the first 20 seconds.',
      'No submissions attempted by bottom this round — pure retention focus.',
      'Reset when the top completes any positional pass.',
    ],
    learningGoal:
      'Trains hip mobility, distance management, and re-guarding reflexes instead of relying on a single guard style.',
    scaling: {
      beginner: 'Top passes slowly and telegraphs direction; bottom practices re-establishing frames and angle.',
      intermediate: 'Top passes at moderate speed and live resistance.',
      advanced: 'Bottom must retain from a single guard (e.g. butterfly or De La Riva) against a specializing passer.',
      competition: 'Full-speed passing. Bottom scores for sweeps or submissions, top scores for the pass.',
    },
    coachingCues: [
      'Hips off the mat, always moving',
      'Reconnect your feet before your hands',
      "Angle away, don't just retreat",
      'Never let both hips be flat and square at once',
    ],
    giNote: 'Gi: use collar and sleeve grips to control distance and angle. No-Gi: use underhooks and frames on the biceps and head.',
    duration: '4 rounds x 90 sec',
    pairId: 'guard-passing',
    warmupIds: ['grip-fighting-hands'],
  },

  // ── CLOSED GUARD ───────────────────────────────────────────────────────
  {
    id: 'closed-guard-offense',
    focus: 'closed-guard',
    role: 'offense',
    label: 'Closed Guard — Attacks & Sweeps',
    keywords: [
      "can't sweep from guard", 'closed guard offense', 'no offense from bottom',
      "can't attack from guard", 'closed guard sweeps', "can't finish my sweeps",
    ],
    highlights: ["Break the top player's posture", 'no standing or passing attempts yet', "break at least one of the top's grips before attacking", 'one arm may be used to control', 'successfully stands to their feet', 'grip-breaking, off-balancing, and finishing', 'light, predictable posture', 'resists and postures back up', 'adding time pressure', 'sweep or submission'],
    objective: "Break the top player's posture and complete a sweep or submission entry within the round.",
    constraints: [
      'Top may only posture and defend grips — no standing or passing attempts yet.',
      "Bottom must break at least one of the top's grips before attacking.",
      "Only one arm may be used to control the top's sleeve or wrist at a time.",
      'Reset if the top successfully stands to their feet.',
    ],
    learningGoal:
      'Connects grip-breaking, off-balancing, and finishing into one sequence instead of isolated sweep attempts.',
    scaling: {
      beginner: 'Top offers only light, predictable posture — bottom focuses purely on breaking it down.',
      intermediate: 'Top actively resists and postures back up after being broken down.',
      advanced: 'Top is allowed to stand and try to open the guard, adding time pressure.',
      competition: 'Live round — top scores for standing, opening, or passing, bottom scores for the sweep or submission.',
    },
    coachingCues: [
      'Break the posture before you attack',
      'Off-balance first, technique second',
      "Use your legs to do what your arms can't",
      'Chain your attacks — one grip break sets up the next',
    ],
    giNote: 'Gi: lapel and sleeve control drive most sweeps. No-Gi: overhooks, wrist control, and angle replace the grips.',
    duration: '4 rounds x 90 sec',
    pairId: 'closed-guard-defense',
    warmupIds: ['grip-fighting-hands'],
  },
  {
    id: 'closed-guard-defense',
    focus: 'closed-guard',
    role: 'defense',
    label: 'Closed Guard — Posture & Opening',
    keywords: [
      'stuck in closed guard', "can't open guard", 'get swept every time', 'posture in guard',
      'closed guard defense', "can't break guard", "people sweep me from closed guard",
    ],
    highlights: ['Maintain safe posture and open the guard', 'may not lock in a submission for the first 20 seconds', 'one hand on the belt or hip line', 'must solve it on the knees first', 'successfully opens and begins a pass', 'control the hips and posture simultaneously', 'every grip break as a small win', 'posture and base shape', 'attacks grips and balance', 'triangle / armbar / omoplata family', 'standing allowed after 30 seconds'],
    objective: 'Maintain safe posture and open the guard without being swept or submitted.',
    constraints: [
      'Bottom may attack grips and off-balance, but may not lock in a submission for the first 20 seconds.',
      'Top must keep at least one hand on the belt or hip line at all times.',
      'Top may not stand up to escape for the first 30 seconds — must solve it on the knees first.',
      'Reset if bottom completes a sweep, or top successfully opens and begins a pass.',
    ],
    learningGoal:
      'Builds the instinct to control the hips and posture simultaneously, treating every grip break as a small win instead of panicking about the whole guard.',
    scaling: {
      beginner: 'Bottom stays passive with grips; top only practices the posture and base shape.',
      intermediate: 'Bottom actively attacks grips and balance.',
      advanced: 'Bottom is allowed a specific submission chain (e.g. triangle / armbar / omoplata family) to defend against.',
      competition: 'Live round with standing allowed after 30 seconds. Top scores for the pass, bottom for sweep or submission.',
    },
    coachingCues: [
      'One hand on the hip, always',
      'Posture up before you push down',
      'Break one grip completely before fighting the next',
      'Standing is a tool, not a rescue',
    ],
    giNote: 'Gi: control the collar and sleeve early to limit their grips. No-Gi: control the wrists and biceps.',
    duration: '4 rounds x 90 sec',
    pairId: 'closed-guard-offense',
    warmupIds: ['grip-fighting-hands', 'technical-standup-circuit'],
  },

  // ── HALF GUARD ─────────────────────────────────────────────────────────
  {
    id: 'half-guard-offense',
    focus: 'half-guard',
    role: 'offense',
    label: 'Half Guard — Passing & Completion',
    keywords: [
      "can't pass half guard", 'stuck in half guard on top', 'half guard passing',
      "can't finish the pass", "can't complete half guard pass",
    ],
    highlights: ['Complete the pass to side control or mount', 'underhook already secured', 'must stay on hip or knee base', 'using pressure and framing', 'sweeps or recovers full guard', 'fight the underhook and free the leg', 'no active sweeping', "feel the top's weight shift", 'head-and-arm (whizzer) battle', 'top for the pass or mount'],
    objective: 'Complete the pass to side control or mount from top half guard.',
    constraints: [
      'Bottom starts with an underhook already secured.',
      "Top may not flatten out face-down onto bottom's chest — must stay on hip or knee base.",
      'Top must free the trapped leg using pressure and framing before attempting to finish the pass.',
      'Reset if bottom sweeps or recovers full guard.',
    ],
    learningGoal:
      'Builds the ability to fight the underhook and free the leg under pressure — the two most common failure points in half guard passing.',
    scaling: {
      beginner: 'Bottom holds the underhook passively, no active sweeping.',
      intermediate: "Bottom actively hunts sweeps once they feel the top's weight shift.",
      advanced: 'Bottom starts with an underhook and an active head-and-arm (whizzer) battle.',
      competition: 'Live round from half guard. Bottom scores for the sweep, top for the pass or mount.',
    },
    coachingCues: [
      'Kill the underhook before you chase the leg',
      'Heavy knee, light hands',
      'Free your leg with pressure, not speed',
      "Don't flatten out — stay on your hip",
    ],
    giNote: 'Gi: use the collar tie to flatten the upper body. No-Gi: control the head and near shoulder instead.',
    duration: '4 rounds x 90 sec',
    pairId: 'half-guard-defense',
    warmupIds: ['hip-escape-shuttle'],
  },
  {
    id: 'half-guard-defense',
    focus: 'half-guard',
    role: 'defense',
    label: 'Half Guard — Recovery & Sweeps',
    keywords: [
      'stuck in half guard', "can't do anything from half guard", 'half guard bottom',
      'half guard sweeps', "can't escape half guard",
    ],
    highlights: ['Recover full guard or complete a sweep', 'underhook or head control within the first 10 seconds', 'may not use a cross-face for the first 20 seconds', 'off-balancing must come from the legs and underhook', 'completes the pass to side control or mount', 'underhook-or-head-control as the first priority', 'telegraphs weight shifts', 'resists the underhook', 'fight from a worse starting point', 'scores for sweep or recovery'],
    objective: 'Recover full guard or complete a sweep before the top passes.',
    constraints: [
      'Bottom must secure an underhook or head control within the first 10 seconds of every round.',
      'Top may not use a cross-face for the first 20 seconds.',
      "Bottom may not use hands to push the top's hips away — off-balancing must come from the legs and underhook.",
      'Reset if the top completes the pass to side control or mount.',
    ],
    learningGoal:
      'Establishes underhook-or-head-control as the first priority, then connects that control to a specific sweep or guard recovery.',
    scaling: {
      beginner: 'Top passes slowly and telegraphs weight shifts, giving bottom time to feel the underhook.',
      intermediate: 'Top passes at live speed and resists the underhook.',
      advanced: 'Top starts already cross-facing, forcing bottom to fight from a worse starting point.',
      competition: 'Live round. Bottom scores for sweep or recovery, top for completing the pass.',
    },
    coachingCues: [
      'Underhook or head control — pick one and commit',
      'Off-balance with your legs, not your hands',
      'Frame the cross-face immediately',
      'Small shoulder movements create big hip openings',
    ],
    giNote: 'Gi: use the collar to control posture once you have the underhook. No-Gi: control the far wrist to prevent the cross-face.',
    duration: '4 rounds x 90 sec',
    pairId: 'half-guard-offense',
    warmupIds: ['hip-escape-shuttle', 'bridge-shrimp-flow'],
  },

  // ── BACK CONTROL ───────────────────────────────────────────────────────
  {
    id: 'back-control-offense',
    focus: 'back-control',
    role: 'offense',
    label: 'Back Control — Maintain & Finish',
    keywords: [
      "can't finish the back", "can't control back mount", 'back control retention',
      'lose back control', 'keep the back', "can't finish once i get someone's back",
    ],
    highlights: ['Maintain both hooks', 'seatbelt grip', 'chin tucked, defending the far arm', 'must stay committed to the back attack', 'at least one hook in at all times', 'fully turns in to face the top', 'stay attached through defensive turns', 'seatbelt-and-hooks connection', 'fights the choking arm', 'hunt the near-side hook', 'escaping to guard or neutral'],
    objective: 'Maintain both hooks (or a body triangle) and the seatbelt grip for the full round, finishing if the chance appears.',
    constraints: [
      'Bottom starts turned in, chin tucked, defending the far arm.',
      'Top may not switch to an armbar or other position for the first 15 seconds — must stay committed to the back attack.',
      'Top must keep at least one hook in at all times; losing both hooks ends the round.',
      'Reset if bottom fully turns in to face the top, or removes both hooks.',
    ],
    learningGoal:
      'Builds the patience to stay attached through defensive turns instead of abandoning the back for a quicker-looking option.',
    scaling: {
      beginner: 'Bottom defends passively; top focuses purely on the seatbelt-and-hooks connection.',
      intermediate: 'Bottom actively turns and fights the choking arm.',
      advanced: 'Bottom is a skilled back-escaper allowed to actively hunt the near-side hook.',
      competition: 'Live round on the clock. Top scores for a finish, bottom for escaping to guard or neutral.',
    },
    coachingCues: [
      'Seatbelt tight before hooks deep',
      'Chase the far shoulder, not the near hand',
      'Stay heavy and attached through every turn',
      'Patience — the choke comes to you',
    ],
    giNote: 'Gi: lapel chokes become available once the seatbelt is secure. No-Gi: control the far wrist to isolate the choking arm.',
    duration: '4 rounds x 60-75 sec',
    pairId: 'back-defense',
    warmupIds: ['bridge-shrimp-flow'],
  },
  {
    id: 'back-defense',
    focus: 'back-control',
    role: 'defense',
    label: 'Back Escapes — Defense',
    keywords: [
      'always get my back taken', "can't escape back control", 'back taken',
      'back control defense', 'panic when my back is taken', "can't defend chokes from the back",
    ],
    highlights: ['Remove both hooks, turn to face the top player', 'realistic worst-case start', 'pure control only', 'control the choking-side wrist and protect the chin', 'fully clears to a neutral position', 'defending the neck first', 'clearing hooks one at a time', 'chin-and-wrist sequence', 'resists the hook clears', 'hunt the choke after 15 seconds', 'back-taken start'],
    objective: 'Remove both hooks, turn to face the top player, and reach a neutral or dominant position.',
    constraints: [
      'Bottom starts with both hooks already in and the seatbelt secured — a realistic worst-case start.',
      'Top may not attack the choke for the first 15 seconds — pure control only.',
      'Bottom must control the choking-side wrist and protect the chin before attempting to remove a hook.',
      'Reset if top secures a finish, or bottom fully clears to a neutral position.',
    ],
    learningGoal:
      'Builds the habit of defending the neck first, then systematically clearing hooks one at a time instead of thrashing.',
    scaling: {
      beginner: 'Top stays static with hooks in, no choke hunting; bottom practices the chin-and-wrist sequence.',
      intermediate: 'Top actively resists the hook clears and repositions.',
      advanced: 'Top is allowed to hunt the choke after 15 seconds, forcing bottom to defend and escape together.',
      competition: 'Live round from a back-taken start. Bottom scores for escaping to neutral or top, top scores for a finish.',
    },
    coachingCues: [
      'Chin down and wrist controlled before anything else',
      'One hook at a time, not both at once',
      'Turn into the choking arm, not away from it',
      'Get an ear on the mat and start clearing',
    ],
    giNote: 'Gi: watch for the lapel once your chin is exposed. No-Gi: control the choking wrist early and often.',
    duration: '4 rounds x 60-75 sec',
    pairId: 'back-control-offense',
    warmupIds: ['bridge-shrimp-flow', 'hip-escape-shuttle'],
  },

  // ── TAKEDOWNS ──────────────────────────────────────────────────────────
  {
    id: 'takedowns-offense',
    focus: 'takedowns',
    role: 'offense',
    label: 'Takedowns — Entries & Finishes',
    keywords: [
      "takedowns aren't working", "can't get takedowns", 'takedown offense',
      "can't take people down", 'wrestling offense', 'my takedowns are weak',
    ],
    highlights: ['Score a clean takedown', 'grips already engaged', 'change levels before every entry attempt', 'Only one takedown type may be attempted', 'standing engagement is the whole point', 'level change, penetration step, and finish', 'groove the entry', 'sprawls and circles live', 'whizzer or snap-down', 'first clean takedown or submission wins'],
    objective: 'Score a clean takedown (2+ points of control on the mat) before the round ends.',
    constraints: [
      'Both start standing with grips already engaged — no cold start.',
      'The shooter must change levels before every entry attempt.',
      'Only one takedown type may be attempted per round.',
      'Round resets if either player pulls guard — standing engagement is the whole point.',
    ],
    learningGoal:
      'Connects level change, penetration step, and finish into one committed sequence rather than isolated leg grabs.',
    scaling: {
      beginner: 'Defender stays mostly static, offering light resistance so the shooter can groove the entry.',
      intermediate: 'Defender sprawls and circles live.',
      advanced: 'Defender is allowed one specific counter (e.g. whizzer or snap-down) to solve.',
      competition: 'Live standing exchange — first clean takedown or submission wins the round.',
    },
    coachingCues: [
      'Change levels before you change position',
      'Penetrate through them, not at them',
      "Drive through the hips, finish don't reach",
      'Commit to one shot completely',
    ],
    giNote: 'Gi: grips can control the setup (sleeve/collar). No-Gi: underhooks and collar ties replace the grips.',
    duration: '4-5 rounds x 45-60 sec',
    pairId: 'takedowns-defense',
    warmupIds: ['sprawl-reaction-drill', 'grip-fighting-hands'],
  },
  {
    id: 'takedowns-defense',
    focus: 'takedowns',
    role: 'defense',
    label: 'Takedown Defense — Sprawling & Base',
    keywords: [
      'keep getting taken down', 'takedown defense', "can't stop takedowns",
      'sprawl defense', 'always get taken down',
    ],
    highlights: ['Stop the shot and return to a neutral standing position', 'commit fully to one takedown type', 'must sprawl and reface', 'reestablish head or wrist control within 5 seconds', 'fully back to a neutral stance', 'sprawl-and-reface reflex', 'immediate follow-up control', 'sprawl shape and hip position', 'follows up if the sprawl is incomplete', 'front headlock or a back take', 'clean stuff or counter-takedown'],
    objective: 'Stop the shot and return to a neutral standing position, or a dominant top position such as front headlock.',
    constraints: [
      'Attacker must commit fully to one takedown type per round.',
      'Defender may not simply sit down or pull guard to escape — must sprawl and reface.',
      'Defender must reestablish head or wrist control within 5 seconds of the sprawl.',
      'Reset once either player is fully back to a neutral stance, or the takedown is completed.',
    ],
    learningGoal:
      'Builds the sprawl-and-reface reflex and immediate follow-up control, instead of stopping the shot and doing nothing with it.',
    scaling: {
      beginner: 'Attacker shoots slowly and telegraphs, defender practices the sprawl shape and hip position.',
      intermediate: 'Attacker shoots live and follows up if the sprawl is incomplete.',
      advanced: 'Defender must convert the sprawl into a specific control, such as front headlock or a back take.',
      competition: 'Live standing exchange. Defender scores for a clean stuff or counter-takedown, attacker for the finish.',
    },
    coachingCues: [
      "Hips back, chest down — don't just drop straight down",
      'Sprawl and immediately reface',
      'Heavy on the back, hands active',
      "Turn a stuffed shot into control, don't waste it",
    ],
    giNote: 'Gi and no-gi are nearly identical here — the main difference is denying collar ties before the shot.',
    duration: '4-5 rounds x 45-60 sec',
    pairId: 'takedowns-offense',
    warmupIds: ['sprawl-reaction-drill'],
  },

  // ── TURTLE ─────────────────────────────────────────────────────────────
  {
    id: 'turtle-offense',
    focus: 'turtle',
    role: 'offense',
    label: 'Turtle — Attacking & Breakdowns',
    keywords: [
      "can't finish from turtle", 'attacking turtle', 'turtle top',
      "can't break down turtle", 'opponent turtles up',
    ],
    highlights: ['Break the turtled player down', 'elbows tucked', 'must stay in constant contact and pressure', 'hook or seatbelt for back control', 'control the far-side hip or far arm', 'stands up or rolls through to guard', 'break it down efficiently', 'far-hip/far-arm control habit', 'shifts weight and looks for exits', 'roll or shoot back to their feet', 'standing or rolling to guard'],
    objective: 'Break the turtled player down to their back, or secure a hook or seatbelt for back control.',
    constraints: [
      'Bottom starts fully turtled, both knees and forearms on the mat, elbows tucked.',
      'Top may not sit to the side and wait — must stay in constant contact and pressure.',
      "Top must control the far-side hip or far arm before attempting to insert a hook.",
      'Reset if bottom stands up or rolls through to guard.',
    ],
    learningGoal:
      "Builds the ability to read which direction the turtle is 'giving' and break it down efficiently instead of forcing a single entry.",
    scaling: {
      beginner: 'Bottom stays static and low; top focuses purely on the far-hip/far-arm control habit.',
      intermediate: 'Bottom actively shifts weight and looks for exits.',
      advanced: 'Bottom is a skilled scrambler allowed to roll or shoot back to their feet.',
      competition: 'Live round — top scores for the hook, seatbelt, or finish, bottom for standing or rolling to guard.',
    },
    coachingCues: [
      'Control the far side before you insert a hook',
      "Stay heavy and connected — don't float",
      "Read where they're giving space and go there",
      'Seatbelt before hooks, always',
    ],
    giNote: 'Gi: a lapel grip can help flatten and control. No-Gi: control the far wrist or far hip directly.',
    duration: '4 rounds x 60 sec',
    pairId: 'turtle-defense',
    warmupIds: ['bridge-shrimp-flow'],
  },
  {
    id: 'turtle-defense',
    focus: 'turtle',
    role: 'defense',
    label: 'Turtle — Escapes & Recomposing',
    keywords: ['stuck in turtle', 'turtle escape', "can't get out of turtle", 'defending turtle'],
    highlights: ['Stand up, roll to guard, or recover a neutral position', 'seatbelt or one hook threatening', 'sloppy scramble', 'protect the far arm', 'secures both hooks or a finish', 'panicking and giving up the back', 'choose a specific exit', 'far-arm-first habit', 'hunts the seatbelt and hooks', 'granby roll or sit-out', 'back take or finish'],
    objective: 'Stand up, roll to guard, or recover a neutral position from turtle.',
    constraints: [
      'Top starts already attached with a seatbelt or one hook threatening.',
      "Bottom must protect the far arm — tucking it or controlling the top's wrist — before attempting any escape movement.",
      'Bottom may not simply sit through into a sloppy scramble without controlling that far arm first.',
      'Reset if top secures both hooks or a finish.',
    ],
    learningGoal:
      'Builds the reflex to protect the far arm first, then choose a specific exit (stand, roll, or sit-out) rather than panicking and giving up the back.',
    scaling: {
      beginner: 'Top stays static with light contact; bottom practices the far-arm-first habit and a single exit.',
      intermediate: 'Top actively hunts the seatbelt and hooks.',
      advanced: 'Bottom must choose and execute a specific counter, such as a granby roll or sit-out, live.',
      competition: 'Live round from turtle. Bottom scores for standing or rolling to neutral/top, top scores for the back take or finish.',
    },
    coachingCues: [
      'Protect the far arm before you move anything else',
      "Pick one exit and commit — don't waffle",
      'Keep your base wide and low',
      'A slow, protected escape beats a fast, exposed one',
    ],
    giNote: "Gi: watch for the lapel wrapping under your chin as you're broken down. No-Gi: watch for the far wrist getting isolated.",
    duration: '4 rounds x 60 sec',
    pairId: 'turtle-offense',
    warmupIds: ['bridge-shrimp-flow', 'hip-escape-shuttle'],
  },

  // ── SCRAMBLES ──────────────────────────────────────────────────────────
  {
    id: 'scrambles',
    focus: 'scrambles',
    role: 'both',
    label: 'Scrambles — Transitional Positions',
    keywords: ['scrambles', "can't scramble", 'transitions', 'lose every scramble', 'bad in scrambles'],
    highlights: ['Reach any dominant or neutral position', 'no set position to memorize', 'may pause for more than 2 seconds', 'fully stabilized for 3 seconds', '5+ second stabilization', 'keep working instead of freezing', 'reactive movement', 'hands and knees, hips connected', 'stood-up sprawl or a half-completed roll', 'say their best next option out loud', 'running score for whoever reaches a dominant position'],
    objective: 'Reach any dominant or neutral position — not necessarily a specific one — before your partner does.',
    constraints: [
      'Both start from a randomized, off-balance position (e.g. both on knees, or a rolling entry) — no set position to memorize.',
      'Neither player may pause for more than 2 seconds without initiating movement.',
      'Submissions are allowed only once a position is fully stabilized for 3 seconds.',
      'Reset after any submission, a 5+ second stabilization, or a player standing up.',
    ],
    learningGoal:
      "Builds general connectedness, reactive movement, and the instinct to keep working instead of freezing when a position doesn't match a memorized sequence.",
    scaling: {
      beginner: 'Start from simple, symmetric positions — both on hands and knees, hips connected.',
      intermediate: 'Start from a genuinely off-balance entry, such as a stood-up sprawl or a half-completed roll.',
      advanced: "Add a random 'stop' call where the coach freezes the round and both players say their best next option out loud.",
      competition: 'Live scrambles from randomized entries with a running score for whoever reaches a dominant position most often.',
    },
    coachingCues: [
      "Stay connected — a scramble you're touching is a scramble you can win",
      'Move first, evaluate second',
      'Hunt position before you hunt the finish',
      'Head up, base wide, keep moving',
    ],
    giNote: 'No major gi/no-gi distinction here beyond available grips — the emphasis stays on movement and connection.',
    duration: '5-6 rounds x 30-45 sec (short and explosive)',
    pairId: null,
    warmupIds: ['grip-fighting-hands', 'sprawl-reaction-drill'],
  },

  // ── LEG LOCKS ──────────────────────────────────────────────────────────
  {
    id: 'leg-locks-offense',
    focus: 'leg-locks',
    role: 'offense',
    label: 'Leg Entanglement — Entry & Control',
    keywords: [
      "can't control leg entanglements", 'no leg lock entries', "can't advance in leg locks",
      'weak leg lock offense', "can't get on top in leg locks",
    ],
    highlights: [
      'Advance from a neutral leg entanglement', 'not a cold or disconnected position', 'no upper-body grip fighting',
      'clear their own trapped leg', 'Reset early and reset often', 'asymmetric, controlling one',
      'without live resistance', 're-centers the entanglement', 'actively fight for their own outside position',
      'scores for reaching a controlling position and holding it',
    ],
    objective:
      'Advance from a neutral leg entanglement into a controlling position (outside ashi or saddle) and hold it for 20-30 seconds without your own leg becoming entangled.',
    constraints: [
      'Both players start in a neutral, symmetric entanglement (e.g. 50/50), not a cold or disconnected position.',
      'Bottom player may only use hip movement and the entangled leg itself to contest control — no upper-body grip fighting.',
      'Top player must clear their own trapped leg before advancing toward outside ashi or saddle.',
      'No submissions attempted this round — control only. Reset early and reset often if foot or knee positioning looks awkward, even without a tap.',
    ],
    learningGoal:
      'Builds the ability to read hip and knee position under pressure, converting a neutral, symmetric entanglement into an asymmetric, controlling one — widely considered the key skill separating beginner and advanced leg lockers.',
    scaling: {
      beginner: 'Bottom player stays mostly still, allowing top to feel the mechanics of clearing the leg and advancing without live resistance.',
      intermediate: 'Bottom actively recovers hip position and re-centers the entanglement.',
      advanced: 'Bottom is a skilled leg-lock player allowed to actively fight for their own outside position.',
      competition: 'Live entanglement exchange; top scores for reaching a controlling position and holding it, bottom scores for returning to neutral or escaping entirely.',
    },
    coachingCues: [
      'Clear your own leg before you chase theirs',
      'Hips first, hands second',
      'Slow is safe — control before speed',
      "If it feels awkward, reset — don't force it",
    ],
    giNote: "Gi and no-gi leg entanglements are nearly identical mechanically — the gi adds pant-grip control options for both players, but the position and control principles don't change.",
    duration: '4 rounds x 30-45 sec, controlled pace — this is a technical category, not a speed category',
    pairId: 'leg-locks-defense',
    warmupIds: ['entanglement-hip-rotation', 'hip-escape-shuttle'],
  },
  {
    id: 'leg-locks-defense',
    focus: 'leg-locks',
    role: 'defense',
    label: 'Leg Entanglement — Escape & Hip Safety',
    keywords: [
      'keep getting leg locked', 'panic when my leg gets caught', "can't escape leg locks",
      'someone always catches my leg', "can't defend heel hooks",
    ],
    highlights: [
      'Clear your leg and return to a neutral or safe position', 'controlling the near leg', 'rotate the hips toward the pressure',
      'no striking or explosive yanking', 'knee position looks unsafe', 'rotate with pressure instead of against it',
      'practice the rotation-and-clear sequence slowly', 'resists the escape and repositions', '50/50 to saddle',
      'Speed stays moderate regardless of level',
    ],
    objective: 'Clear your leg and return to a neutral or safe position before the top player advances their control.',
    constraints: [
      'Bottom starts already in a disadvantageous entanglement, with the top player controlling the near leg.',
      'Bottom must rotate the hips toward the pressure rather than pulling the leg straight back — the core defensive habit for this category.',
      'No striking or explosive yanking to free the leg — the leg comes free through position, not force.',
      'Reset immediately on any tap, verbal stop, or if either player\'s knee position looks unsafe.',
    ],
    learningGoal:
      'Builds the instinct to rotate with pressure instead of against it, and to treat the escape as a positional problem to solve calmly rather than something to panic and yank out of.',
    scaling: {
      beginner: "Top applies only light, static control with no submission threat — bottom's only job is to practice the rotation-and-clear sequence slowly.",
      intermediate: 'Top actively resists the escape and repositions to maintain the entanglement.',
      advanced: 'Top is allowed to transition between entanglements (e.g. 50/50 to saddle) as bottom escapes, testing awareness under changing pressure.',
      competition: 'Live round at a controlled, technical pace — bottom scores for reaching a neutral or standing position, top scores for advancing control. Speed stays moderate regardless of level.',
    },
    coachingCues: [
      'Rotate with the pressure, not against it',
      'Calm hips solve this — panic makes it worse',
      'Clear position before you clear speed',
      'Tap early, reset, go again',
    ],
    giNote: "Gi and no-gi are mechanically similar here — the gi's pant fabric can slow an escape slightly by giving the top player extra grip, but the defensive principle doesn't change.",
    duration: '4 rounds x 30-45 sec, controlled pace throughout',
    pairId: 'leg-locks-offense',
    warmupIds: ['entanglement-hip-rotation', 'bridge-shrimp-flow'],
  },
  {
    id: 'leg-locks-fifty-fifty',
    focus: 'leg-locks',
    role: 'both',
    label: 'The 50/50 Dilemma — Breaking Symmetry',
    keywords: [
      'stuck in 50 50', '50 50 stalemate', "can't escape 50 50", 'leg lock stalemate', 'sit in 50 50 forever',
    ],
    highlights: [
      'Break the symmetry', "each controlling one of the other's legs equally", 'both must attempt to advance or improve',
      'the goal is reaching the advantage, not cranking it', 'Whoever breaks symmetry first', 'a puzzle to solve rather than a safe place to rest',
      'telegraph intentions out loud', 'no verbal telegraphing', 'shot clock', 'speed still stays moderate, not a scramble race',
    ],
    objective: "Break the symmetry — advance to a dominant leg entanglement (outside position) or a clean submission entry before your partner does.",
    constraints: [
      "Both players start locked in a true 50/50 — each controlling one of the other's legs equally.",
      'Neither player may simply hold position and wait; both must attempt to advance or improve within the round.',
      'No submissions finished this round — the goal is reaching the advantage, not cranking it. Tap and reset if anything gets tight.',
      'Whoever breaks symmetry first (a clean outside position on either side) wins the round, even without a submission.',
    ],
    learningGoal:
      "Trains the instinct to treat 50/50 as a puzzle to solve rather than a safe place to rest — most lower-belt leg lockers get stuck here precisely because both options, attack or improve, feel equally risky.",
    scaling: {
      beginner: "Both players move slowly and telegraph intentions out loud ('I'm going to try to free my leg now') so the pattern becomes visible before it becomes fast.",
      intermediate: 'Live movement, moderate speed, no verbal telegraphing.',
      advanced: 'Add a shot clock — if neither player breaks symmetry in 20 seconds, the coach calls a reset and both must try a different exit.',
      competition: 'Live round at a controlled, technical pace with a running win count — first to a clean outside position scores; speed still stays moderate, not a scramble race.',
    },
    coachingCues: [
      'Symmetry favors nobody — someone has to move first',
      'Small hip shift, not a big scramble',
      'Attack and improve position are the same decision here',
      "If you're both stuck, that's the position working as designed — solve it, don't wait it out",
    ],
    giNote: 'No-gi 50/50 relies more on hip and knee positioning alone. Gi 50/50 adds pant grips that can anchor the position longer, so escapes may need an extra beat of grip-breaking first.',
    duration: '5 rounds x 30 sec, controlled pace — short rounds keep the decision-making sharp without extending exposure time',
    pairId: null,
    warmupIds: ['entanglement-hip-rotation', 'hip-escape-shuttle'],
  },
];

// ============================================================================
// "QUICK PROBLEM" SHORTCUTS — good default chips for a search UI
// ============================================================================

export const QUICK_PROBLEMS: { label: string; gameId: string }[] = [
  { label: 'I keep losing mount', gameId: 'mount-offense' },
  { label: "I can't escape mount", gameId: 'mount-defense' },
  { label: "I can't pass guard", gameId: 'guard-passing' },
  { label: 'My guard gets passed too easily', gameId: 'guard-retention' },
  { label: "I can't sweep from closed guard", gameId: 'closed-guard-offense' },
  { label: 'I always get my back taken', gameId: 'back-defense' },
  { label: "I can't finish once I get the back", gameId: 'back-control-offense' },
  { label: "My takedowns aren't working", gameId: 'takedowns-offense' },
  { label: 'I get stuck in side control', gameId: 'side-control-defense' },
  { label: "I can't do anything from half guard bottom", gameId: 'half-guard-defense' },
  { label: "I'm stuck in leg entanglements", gameId: 'leg-locks-defense' },
  { label: "I can't get out of 50/50", gameId: 'leg-locks-fifty-fifty' },
];

// ============================================================================
// LOOKUP + MATCHING LOGIC
// ============================================================================

export function getGameById(id: string): ConstraintGame | undefined {
  return CONSTRAINT_GAMES.find((g) => g.id === id);
}

export function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic keyword match — no model call required.
 * Scores every game against the free-text input and returns the best match,
 * or null if nothing clears a minimum confidence bar (caller should fall
 * back to QUICK_PROBLEMS in that case).
 */
export function findBestGame(input: string): ConstraintGame | null {
  const normInput = normalize(input);
  if (!normInput) return null;
  const inputWords = normInput.split(' ');

  let best: ConstraintGame | null = null;
  let bestScore = 0;

  for (const game of CONSTRAINT_GAMES) {
    let score = 0;
    for (const kw of game.keywords) {
      const normKw = normalize(kw);
      if (normInput.includes(normKw)) score += 4; // full phrase match
      for (const w of normKw.split(' ')) {
        if (w.length > 2 && inputWords.includes(w)) score += 1; // partial word overlap
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = game;
    }
  }

  return bestScore >= 2 ? best : null;
}

function pickReviewPrompts(seedKey: string, count = 3): string[] {
  const span = REVIEW_PROMPTS.length - count;
  const seed = seedKey.length % (span > 0 ? span : 1);
  return REVIEW_PROMPTS.slice(seed, seed + count);
}

// ============================================================================
// CLASS PLAN BUILDER — "17C: Training Objective Generator"
// ============================================================================

/**
 * Assembles a full 60 or 90 minute class plan from a handful of guided
 * answers: focus position, offense/defense, gi mode, skill level, goal
 * (competition vs hobbyist), and total length. Entirely deterministic —
 * pulls from CONSTRAINT_GAMES and WARMUP_GAMES above.
 */
export function buildClassPlan(options: BuildClassPlanOptions): ClassPlan {
  const { focus, role, gi, level, goal, lengthMinutes } = options;

  const effectiveRole: 'offense' | 'defense' = focus === 'scrambles' ? 'offense' : (role === 'defense' ? 'defense' : 'offense');
  const primaryId = FOCUS_MAP[focus][effectiveRole];
  const primary = getGameById(primaryId);
  if (!primary) throw new Error(`No game found for focus="${focus}" role="${effectiveRole}"`);
  const secondary = primary.pairId ? getGameById(primary.pairId) ?? null : null;

  const warmups: WarmupGame[] = [];
  for (const id of primary.warmupIds) {
    const w = WARMUP_GAMES.find((x) => x.id === id);
    if (w && !warmups.includes(w)) warmups.push(w);
    if (warmups.length === 2) break;
  }
  for (const w of WARMUP_GAMES) {
    if (warmups.length === 2) break;
    if (!warmups.includes(w)) warmups.push(w);
  }

  const isNinety = lengthMinutes === 90;
  const minutes = {
    warmup: isNinety ? 15 : 12,
    concept: isNinety ? 5 : 3,
    main: isNinety ? 35 : 25,
    secondary: isNinety ? 20 : 12,
    live: isNinety ? 10 : 5,
    review: isNinety ? 5 : 3,
  };

  const goalNote =
    goal === 'competition'
      ? 'Run live rounds like matches: call time, track who achieves the objective, and treat every round as scoreable.'
      : 'Keep the tone exploratory — the goal is discovering the movement, not winning the round.';

  const blocks: ClassPlanBlock[] = [
    {
      name: 'Warm-Up',
      minutes: minutes.warmup,
      details: warmups.map((w) => `${w.title} (${w.duration}) — ${w.description}`),
    },
    {
      name: 'Concept & Framing',
      minutes: minutes.concept,
      highlightPhrases: primary.highlights,
      details: [`Today's focus: ${primary.learningGoal}`, `Stated as a game: ${primary.objective}`],
    },
    {
      name: `Main Game — ${primary.label}`,
      minutes: minutes.main,
      highlightPhrases: primary.highlights,
      details: [
        `Objective: ${primary.objective}`,
        ...primary.constraints.map((c) => `Constraint: ${c}`),
        `Round structure: ${primary.duration}`,
        `At this level: ${primary.scaling[level]}`,
        `Gi/No-Gi: ${primary.giNote}`,
      ],
    },
    secondary
      ? {
          name: `Secondary Game — ${secondary.label}`,
          minutes: minutes.secondary,
          highlightPhrases: secondary.highlights,
          details: [
            `Objective: ${secondary.objective}`,
            `At this level: ${secondary.scaling[level]}`,
            `Round structure: ${secondary.duration}`,
          ],
        }
      : {
          name: 'Secondary Game — Free Flow Rounds',
          minutes: minutes.secondary,
          details: ["Open rounds starting from a neutral position, applying today's cues."],
        },
    {
      name: 'Live Application',
      minutes: minutes.live,
      highlightPhrases: primary.highlights,
      details: [goalNote, `Start every round from: ${primary.label}`],
    },
    {
      name: 'Cool-Down & Review',
      minutes: minutes.review,
      details: pickReviewPrompts(`${focus}-${effectiveRole}-${level}`),
    },
  ];

  const coachingCues = Array.from(
    new Set([...(primary.coachingCues ?? []), ...(secondary?.coachingCues ?? [])])
  ).slice(0, 6);

  const levelLabel = level.charAt(0).toUpperCase() + level.slice(1);

  return {
    title: `${primary.label} — ${levelLabel} Class Plan`,
    focusStatement: primary.learningGoal,
    giMode: gi,
    level,
    goal,
    totalMinutes: lengthMinutes,
    blocks,
    coachingCues,
    reviewPrompts: pickReviewPrompts(`${focus}-${effectiveRole}-review`),
  };
}

// ============================================================================
// COACH HIGHLIGHTS — whiteboard-note support
// ============================================================================

/**
 * Builds a case-insensitive regex matching any of the given phrases, longest
 * phrase first so overlapping phrases don't get partially matched. Returns
 * null if there's nothing to match (callers should treat that as "no-op").
 */
export function buildHighlightRegex(phrases: string[] | undefined): RegExp | null {
  if (!phrases || phrases.length === 0) return null;
  const sorted = [...phrases].sort((a, b) => b.length - a.length);
  const escaped = sorted.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(${escaped.join('|')})`, 'gi');
}

/**
 * Plain-text markup (no React/DOM dependency) — wraps matched phrases in
 * `**double asterisks**` so a coach copying a plan into notes, Slack, or a
 * whiteboard app still sees which phrases were called out as important.
 * The interactive prototype uses the same phrase list to render an actual
 * <mark> highlight instead of asterisks.
 */
export function markupText(text: string, phrases: string[] | undefined): string {
  const re = buildHighlightRegex(phrases);
  if (!re) return text;
  return text.replace(re, '**$1**');
}
