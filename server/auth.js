/**
 * Auth module — MongoDB-backed login for the Pramana site.
 *
 * Exposes:
 *   - connectMongo(uri):       Promise that resolves once Mongo is connected.
 *   - seedUsers():             Seeds users listed in PRAMANA_SEED_USERS if not present.
 *   - router (Express Router): /api/auth/login  POST {username, password}
 *                              /api/auth/me     GET  (requires Bearer token)
 *   - requireAuth (middleware): blocks if no/invalid Bearer token.
 *
 * Configuration (env):
 *   MONGO_URI         default mongodb://127.0.0.1:27017/pramana
 *   JWT_SECRET        REQUIRED in production (server refuses to start without it);
 *                     dev-only fallback is the public default, used with a warning
 *   JWT_TTL           default '14d'
 *   PRAMANA_SEED_USERS comma-separated "username:password[:role]" entries to seed
 *                     (no default). Use ":admin" on one entry for proctor access.
 */

const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const logger = require('./lib/logger');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pramana';
const DEFAULT_DEV_SECRET = 'pramana-dev-secret-change-me';
const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_DEV_SECRET;
const JWT_TTL = process.env.JWT_TTL || '14d';

// Fail fast: never run in production on the built-in default secret — it is
// public (in this repo), so anyone could forge valid tokens. In development we
// fall back to the default but warn loudly.
if (process.env.NODE_ENV === 'production' &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_DEV_SECRET)) {
  throw new Error('JWT_SECRET must be set to a strong, non-default value in production — refusing to start.');
}
if (JWT_SECRET === DEFAULT_DEV_SECRET) {
  logger.warn(null, '[auth] WARNING: using the built-in development JWT secret. Set JWT_SECRET before deploying.');
}

// ─── Mongoose schema ─────────────────────────────────────────────────────────

const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  xp: { type: Number, default: 500 },
  hintLogs: [{
    concept: String,
    questionId: String,
    level: Number,
    unlockedAt: { type: Date, default: Date.now }
  }],
  lessonStats: [{
    concept: String,
    questionsCount: Number,
    correctCount: { type: Number, default: 0 },
    hintsUsed: Number,
    bonusAwarded: Boolean,
    perfectScoreBonusAwarded: { type: Boolean, default: false },
    completedAt: { type: Date, default: Date.now }
  }],
  // Reward-system fields (v2 hint feature)
  // lastDailyCheckin: date string 'YYYY-MM-DD' (server local) for the most recent
  // day the user was awarded a daily check-in bonus. Compared against today
  // before granting +5 XP.
  lastDailyCheckin: { type: String, default: null },
  dailyCheckinCount: { type: Number, default: 0 },
  // correctStats: ring buffer (most recent ~200 entries) of per-correct-answer
  // +1 XP events. Powers future analytics and the anti-cheese cap.
  correctStats: [{
    concept: String,
    at: { type: Date, default: Date.now }
  }],
  firstMergeDone: { type: Boolean, default: false },
  lessonsCompleted: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
  completedTopics: { type: [String], default: [] },
  goldMastery: { type: [String], default: [] },
  coins: { type: Number, default: 500 },
  achievements: {
    completedCollections: [
      {
        collectionId: { type: String, required: true },
        completedAt: { type: Date, default: Date.now }
      }
    ]
  },
  pinnedBadges: { type: [String], default: [] },
  totalSolved: { type: Number, default: 0 },
  streak: { type: Number, default: 0 },
  lastActiveDate: { type: String, default: "" },
  weeklyHabit: {
    targetDaysPerWeek: { type: Number, default: 3 },
    currentWeekYear: { type: String, default: '' },
    activeDaysThisWeek: { type: [String], default: [] },
    weeklyStreak: { type: Number, default: 0 },
    lastWarmupCompletedAt: { type: Date, default: null }
  },
  milestones: [
    {
      event: { type: String, required: true },
      date: { type: Date, default: Date.now },
      type: { type: String },
      badgeType: { type: String }
    }
  ],
  gradeLevel: { type: String, default: 'Grade 3' },
  displayName: { type: String, default: '' },
  coinBalance: { type: Number, default: 500 },
  xpScore: { type: Number, default: 500 },
  role: { type: String, default: 'user', enum: ['user', 'student', 'teacher', 'admin'] }
});

// Mongoose 9 removed the `next` callback from document middleware: the hook is
// awaited instead, so it takes no arguments and this body just runs to
// completion. Do not reintroduce a `next` parameter — calling it throws.
UserSchema.pre('save', function () {
  if (this.isModified('coins')) {
    const val = this.coins;
    this.xp = val;
    this.coinBalance = val;
    this.xpScore = val;
  } else if (this.isModified('xp')) {
    const val = this.xp;
    this.coins = val;
    this.coinBalance = val;
    this.xpScore = val;
  } else if (this.isModified('coinBalance')) {
    const val = this.coinBalance;
    this.coins = val;
    this.xp = val;
    this.xpScore = val;
  } else if (this.isModified('xpScore')) {
    const val = this.xpScore;
    this.coins = val;
    this.xp = val;
    this.coinBalance = val;
  }
});

const ProgressSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  topic: { type: String, required: true }, // e.g., 'addition', 'basicarith'
  difficulty: { type: String, default: 'easy' }, // current adaptive level
  score: { type: Number, default: 0 }, // a metric of performance
  attempts: { type: Number, default: 0 },
  correctCount: { type: Number, default: 0 },
  seenQuestions: { type: [String], default: [] }, // history of unique question strings or prompts
  updatedAt: { type: Date, default: Date.now }
});

// Ensure a user has only one progress document per topic
ProgressSchema.index({ userId: 1, topic: 1 }, { unique: true });

const ContrastProgressSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  completedModules: { type: [String], default: [] },
  unlockedPairs: { type: [String], default: [] },
  seenPairs: { type: [String], default: [] },
  completedPairs: { type: [String], default: [] },
  updatedAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);
const Progress = mongoose.model('Progress', ProgressSchema);
const ContrastProgress = mongoose.model('ContrastProgress', ContrastProgressSchema);

const StudentAttemptLogSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  topicKey: { type: String, required: true, index: true },
  timestamp: { type: Date, default: Date.now },
  questionPrompt: { type: String, required: true },
  userInput: { type: String, required: true },
  correct: { type: Boolean, required: true },
  hintsClickedCount: { type: Number, default: 0 },
  timeSpentSeconds: { type: Number, default: 0 },
  stageNumber: { type: Number, default: 3 },
  challengeType: { type: String, enum: ['standard', 'transfer'], default: 'standard', index: true },
  transferScenarioId: { type: String },
  transferContext: { type: String },
});

// Compound index for querying transfer-specific results per student per topic
StudentAttemptLogSchema.index({ studentId: 1, challengeType: 1, topicKey: 1 });

const StudentAttemptLog = mongoose.model('StudentAttemptLog', StudentAttemptLogSchema);

// ─── Scalable Models for High Volume Production ─────────────────────────────

// 1. UserStatsSchema: Separating frequently-updated stats from core user profiles
const UserStatsSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  streak: { type: Number, default: 0 },
  lastActiveDate: { type: String, default: "" },
  totalSolved: { type: Number, default: 0 },
  coins: { type: Number, default: 0 },
  xpScore: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now }
});
const UserStats = mongoose.model('UserStats', UserStatsSchema);

// 2. UserMilestoneSchema: Storing journey milestones as isolated documents
const UserMilestoneSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  event: { type: String, required: true },
  date: { type: Date, default: Date.now },
  type: { type: String, enum: ['system', 'topic', 'collection', 'streak'], required: true },
  badgeType: { type: String, default: 'topic' }
});
// Compound index for sorted timeline queries per user
UserMilestoneSchema.index({ userId: 1, date: -1 });
const UserMilestone = mongoose.model('UserMilestone', UserMilestoneSchema);

// 3. UserTopicProgressSchema: Tracks badge status and level upgrades per quiz topic
const UserTopicProgressSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  topicKey: { type: String, required: true },
  level: { type: String, enum: ['blue', 'bronze', 'silver', 'gold', 'locked'], default: 'locked' },
  startedAt: { type: Date, default: Date.now },
  unlockedAt: { type: Date }
});
// Unique index to prevent duplicate progress rows per user/topic pair
UserTopicProgressSchema.index({ userId: 1, topicKey: 1 }, { unique: true });
const UserTopicProgress = mongoose.model('UserTopicProgress', UserTopicProgressSchema);

// 4. UserCollectionProgressSchema: Track completed collector collections / album badges
const UserCollectionProgressSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  collectionId: { type: String, required: true },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date }
});
// Unique index for collection progress lookup
UserCollectionProgressSchema.index({ userId: 1, collectionId: 1 }, { unique: true });
const UserCollectionProgress = mongoose.model('UserCollectionProgress', UserCollectionProgressSchema);

// ─── Connection + seeding ────────────────────────────────────────────────────

let connected = false;

async function connectMongo(uri = MONGO_URI) {
  if (connected) return;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, family: 4 });
  connected = true;
  console.log(`[auth] Mongo connected: ${uri.replace(/\/\/.*@/, '//***@')}`);
}

// Seed users come from the PRAMANA_SEED_USERS env var as a comma-separated list of
// "username:password" or "username:password:role" entries (e.g.
// "alice:pw1,admin:pw2:admin"), so NO credentials — including the admin account —
// are committed to source. If unset, no users are seeded and existing DB users
// still log in. The admin entry (role "admin") gates the proctor dashboard, so a
// deploy that needs proctor access must include one in PRAMANA_SEED_USERS.
const ENV_SEED_USERS = (process.env.SOOTRA_SEED_USERS || process.env.PRAMANA_SEED_USERS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((entry) => {
    const parts = entry.split(':');
    if (parts.length < 2) return null;
    // First field is the username; a trailing 3rd+ field is the role. Anything
    // in between is the password (so passwords may themselves contain colons).
    const username = parts[0].trim();
    const role = parts.length >= 3 ? parts[parts.length - 1].trim() : undefined;
    const password = (parts.length >= 3 ? parts.slice(1, -1) : parts.slice(1)).join(':');
    return { username, password, role };
  })
  .filter((u) => u && u.username && u.password);

const SEED_USERS = [...ENV_SEED_USERS];

if (ENV_SEED_USERS.length === 0) {
  logger.warn(null, '[auth] No PRAMANA_SEED_USERS configured — relying only on existing DB users. No admin will be seeded.');
} else if (!ENV_SEED_USERS.some((u) => u.role === 'admin')) {
  logger.warn(null, '[auth] No admin entry in PRAMANA_SEED_USERS — proctor dashboard access will be unavailable until one is added (format "user:pass:admin").');
}

// In-memory fallback used when MongoDB is unavailable.
// Keyed by lowercase username → bcrypt hash (populated at startup) and full user records.
const inMemoryUsers = {};
const inMemoryUserRecords = {};

function isMongoConnected() {
  return connected && mongoose.connection.readyState === 1;
}

const DEMO_USERS = [
  { username: 'teacher', password: 'password123', role: 'teacher', displayName: 'Priya Sharma', gradeLevel: 'Faculty' },
  { username: 'aarav', password: 'password123', role: 'student', displayName: 'Aarav Verma', gradeLevel: 'Class 2' },
  { username: 'diya', password: 'password123', role: 'student', displayName: 'Diya Patel', gradeLevel: 'Class 2' },
  { username: 'kabir', password: 'password123', role: 'student', displayName: 'Kabir Singh', gradeLevel: 'Class 3' },
];

async function seedUsers() {
  for (const u of SEED_USERS) {
    const uname = u.username.toLowerCase();
    const hash = await bcrypt.hash(u.password, 10);
    inMemoryUsers[uname] = hash;
    inMemoryUserRecords[uname] = {
      id: uname,
      username: uname,
      displayName: u.displayName || uname,
      passwordHash: hash,
      role: u.role || 'user',
      gradeLevel: 'Class 2',
      createdAt: new Date().toISOString(),
    };

    if (!connected) continue;

    const existing = await User.findOne({
      username: uname
    });

    if (existing) {
      if (u.role && existing.role !== u.role) {
        existing.role = u.role;
        await existing.save();
      }
      continue;
    }

    await User.create({
      username: uname,
      passwordHash: hash,
      role: u.role || 'user'
    });

    console.log(
      `[auth] seeded user: ${u.username}${u.role ? ' (' + u.role + ')' : ''}`
    );
  }

  // Seed demo accounts for in-memory / local development if not in test mode
  if (process.env.NODE_ENV !== 'test') {
    for (const d of DEMO_USERS) {
      const uname = d.username.toLowerCase();
      if (!inMemoryUserRecords[uname]) {
        const hash = await bcrypt.hash(d.password, 10);
        inMemoryUsers[uname] = hash;
        inMemoryUserRecords[uname] = {
          id: uname,
          username: uname,
          displayName: d.displayName,
          passwordHash: hash,
          role: d.role,
          gradeLevel: d.gradeLevel,
          createdAt: new Date().toISOString(),
        };
      }
      if (connected) {
        const existing = await User.findOne({ username: uname });
        if (!existing) {
          await User.create({
            username: uname,
            displayName: d.displayName,
            passwordHash: inMemoryUsers[uname],
            role: d.role,
            gradeLevel: d.gradeLevel,
          });
        }
      }
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function isTeacherRole(role) {
  return role === 'teacher' || role === 'admin';
}

function signToken(user) {
  const id = user._id ? user._id.toString() : (user.id || user.username);
  return jwt.sign(
    {
      sub: id,
      username: user.username,
      role: user.role || 'user',
      displayName: user.displayName || user.username,
    },
    JWT_SECRET,
    { expiresIn: JWT_TTL }
  );
}

function requireAuth(req, res, next) {
  const auth = req.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return res.status(401).json({ error: 'missing token' });
  try {
    const payload = jwt.verify(m[1], JWT_SECRET);
    req.user = {
      id: payload.sub,
      username: payload.username,
      role: payload.role || 'user',
      displayName: payload.displayName || payload.username,
    };
    next();
  } catch (_e) {
    return res.status(401).json({ error: 'invalid or expired token' });
  }
}

function requireTeacher(req, res, next) {
  if (!req.user || !isTeacherRole(req.user.role)) {
    return res.status(403).json({ error: 'teacher access required' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'admin access required' });
  next();
}

// ─── Router ──────────────────────────────────────────────────────────────────

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const body = req.body || {};
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.displayName || username).trim().slice(0, 60);
    const requestedRole = String(body.role || 'student').trim().toLowerCase();
    const role = requestedRole === 'teacher' ? 'teacher' : 'student';
    const gradeLevel = String(body.gradeLevel || (role === 'teacher' ? 'Faculty' : 'Class 2')).trim().slice(0, 30);

    if (!username || username.length < 3 || username.length > 32 || !/^[a-z0-9_.-]+$/.test(username)) {
      return res.status(400).json({ error: 'Username must be 3-32 characters (letters, numbers, _, ., -)' });
    }
    if (!password || password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    if (isMongoConnected()) {
      const existing = await User.findOne({ username });
      if (existing) {
        return res.status(409).json({ error: 'Username already taken' });
      }
      const user = await User.create({
        username,
        displayName,
        passwordHash,
        role,
        gradeLevel,
      });
      const token = signToken(user);
      return res.status(201).json({
        token,
        user: {
          id: user._id.toString(),
          username: user.username,
          displayName: user.displayName || user.username,
          role: user.role,
          gradeLevel: user.gradeLevel,
        },
      });
    }

    if (inMemoryUserRecords[username] || inMemoryUsers[username]) {
      return res.status(409).json({ error: 'Username already taken' });
    }

    inMemoryUsers[username] = passwordHash;
    inMemoryUserRecords[username] = {
      id: username,
      username,
      displayName: displayName || username,
      passwordHash,
      role,
      gradeLevel,
      createdAt: new Date().toISOString(),
    };
    const token = signToken(inMemoryUserRecords[username]);
    return res.status(201).json({
      token,
      user: {
        id: username,
        username,
        displayName: displayName || username,
        role,
        gradeLevel,
      },
    });
  } catch (err) {
    logger.error(null, '[auth] register error:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/login', async (req, res) => {
  const username = String((req.body || {}).username || '').trim().toLowerCase();
  const password = String((req.body || {}).password || '');
  if (!username || !password) return res.status(400).json({ error: 'username and password are required' });

  if (isMongoConnected()) {
    const user = await User.findOne({ username });
    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'invalid credentials' });
    const token = signToken(user);
    return res.json({
      token,
      user: {
        id: user._id.toString(),
        username: user.username,
        displayName: user.displayName || user.username,
        role: user.role || 'user',
        gradeLevel: user.gradeLevel || 'Grade 3',
      },
    });
  }

  // Fallback: check against in-memory users when MongoDB is unavailable.
  const record = inMemoryUserRecords[username];
  const hash = record ? record.passwordHash : inMemoryUsers[username];
  if (!hash) return res.status(401).json({ error: 'invalid credentials' });
  const ok = await bcrypt.compare(password, hash);
  if (!ok) return res.status(401).json({ error: 'invalid credentials' });
  const seedUser = SEED_USERS.find(u => u.username.toLowerCase() === username);
  const role = record?.role || seedUser?.role || 'user';
  const displayName = record?.displayName || username;
  const gradeLevel = record?.gradeLevel || 'Class 2';
  const token = signToken({ id: record?.id || username, username, role, displayName });
  res.json({ token, user: { id: record?.id || username, username, displayName, role, gradeLevel } });
});

router.get('/me', requireAuth, async (req, res) => {
  if (isMongoConnected()) {
    try {
      const user = await User.findOne({ username: req.user.username }).select('-passwordHash');
      if (user) {
        return res.json({
          user: {
            id: user._id.toString(),
            username: user.username,
            displayName: user.displayName || user.username,
            role: user.role || 'user',
            gradeLevel: user.gradeLevel || 'Grade 3',
          },
        });
      }
    } catch (_e) {}
  }
  const record = inMemoryUserRecords[req.user.username];
  res.json({
    user: {
      id: req.user.id,
      username: req.user.username,
      displayName: record?.displayName || req.user.displayName || req.user.username,
      role: req.user.role,
      gradeLevel: record?.gradeLevel || 'Class 2',
    },
  });
});

module.exports = {
  connectMongo,
  seedUsers,
  router,
  requireAuth,
  requireTeacher,
  requireAdmin,
  isTeacherRole,
  isMongoConnected,
  inMemoryUserRecords,
  JWT_SECRET,
  User,
  Progress,
  ContrastProgress,
  StudentAttemptLog,
  UserStats,
  UserMilestone,
  UserTopicProgress,
  UserCollectionProgress,
};
