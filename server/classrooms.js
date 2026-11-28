/**
 * Classrooms & Teacher Analytics module.
 *
 * Supports both MongoDB (via Mongoose) and an automatic in-memory fallback when
 * MongoDB is not connected, so classrooms, module assignments, and student
 * performance analytics work out of the box in all environments.
 */

const express = require('express');
const mongoose = require('mongoose');
const crypto = require('crypto');
const {
  requireAuth,
  requireTeacher,
  isTeacherRole,
  isMongoConnected,
  inMemoryUserRecords,
  User,
  Progress,
} = require('./auth');
const { inMemoryProgress } = require('./progress');
const logger = require('./lib/logger');

// ─── Mongoose Schema ─────────────────────────────────────────────────────────

const AssignedModuleSchema = new mongoose.Schema({
  moduleKey: { type: String, required: true },
  title: { type: String, default: '' },
  targetScore: { type: Number, default: 100 },
  assignedAt: { type: Date, default: Date.now },
}, { _id: false });

const ClassroomSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  gradeLevel: { type: String, default: 'Class 2', trim: true },
  joinCode: { type: String, required: true, unique: true, uppercase: true, index: true },
  teacherUsername: { type: String, required: true, lowercase: true, index: true },
  teacherName: { type: String, default: '' },
  studentUsernames: { type: [String], default: [] },
  assignedModules: { type: [AssignedModuleSchema], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const Classroom = mongoose.model('Classroom', ClassroomSchema);

// ─── In-memory Store & Demo Seed ─────────────────────────────────────────────

const inMemoryClassrooms = new Map();

function generateJoinCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function seedDemoClassrooms() {
  if (process.env.NODE_ENV === 'test') return;
  if (inMemoryClassrooms.size > 0) return;

  const now = new Date().toISOString();
  const demo1 = {
    id: 'cls-math-2a',
    name: 'Class 2A — Number Explorers',
    description: 'Foundational addition, multiplication tables, and early geometry',
    gradeLevel: 'Class 2',
    joinCode: 'PRAM2A',
    teacherUsername: 'teacher',
    teacherName: 'Priya Sharma',
    studentUsernames: ['aarav', 'diya', 'kabir'],
    assignedModules: [
      { moduleKey: 'addition', title: 'Addition', targetScore: 100, assignedAt: now },
      { moduleKey: 'multiply', title: 'Multiplication', targetScore: 100, assignedAt: now },
      { moduleKey: 'fractionadd', title: 'Fractions', targetScore: 80, assignedAt: now },
      { moduleKey: 'angles', title: 'Angles', targetScore: 80, assignedAt: now },
    ],
    createdAt: now,
    updatedAt: now,
  };
  const demo2 = {
    id: 'cls-math-3b',
    name: 'Class 3B — Fractions & Decimals',
    description: 'Decimals, fractions, and applied everyday math',
    gradeLevel: 'Class 3',
    joinCode: 'PRAM3B',
    teacherUsername: 'teacher',
    teacherName: 'Priya Sharma',
    studentUsernames: ['diya', 'kabir'],
    assignedModules: [
      { moduleKey: 'fractionadd', title: 'Fractions', targetScore: 100, assignedAt: now },
      { moduleKey: 'decimals', title: 'Decimals', targetScore: 100, assignedAt: now },
      { moduleKey: 'profitloss', title: 'Profit & Loss', targetScore: 80, assignedAt: now },
    ],
    createdAt: now,
    updatedAt: now,
  };

  inMemoryClassrooms.set(demo1.id, demo1);
  inMemoryClassrooms.set(demo2.id, demo2);
}

seedDemoClassrooms();

// ─── Store Abstraction Helpers ───────────────────────────────────────────────

function serializeClassroom(doc) {
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    name: doc.name,
    description: doc.description || '',
    gradeLevel: doc.gradeLevel || 'Class 2',
    joinCode: doc.joinCode,
    teacherUsername: doc.teacherUsername,
    teacherName: doc.teacherName || doc.teacherUsername,
    studentUsernames: doc.studentUsernames || [],
    assignedModules: (doc.assignedModules || []).map(m => ({
      moduleKey: m.moduleKey,
      title: m.title || m.moduleKey,
      targetScore: m.targetScore ?? 100,
      assignedAt: m.assignedAt,
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function getProgressMapForStudents(usernames) {
  const result = {};
  for (const u of usernames) result[u] = [];

  if (!usernames.length) return result;

  if (isMongoConnected()) {
    const users = await User.find({ username: { $in: usernames } }).select('_id username displayName gradeLevel');
    const idToUsername = {};
    const userIds = [];
    const userMeta = {};
    for (const u of users) {
      const uid = u._id.toString();
      idToUsername[uid] = u.username;
      userIds.push(u._id);
      userMeta[u.username] = {
        username: u.username,
        displayName: u.displayName || u.username,
        gradeLevel: u.gradeLevel || 'Class 2',
      };
    }
    const progressDocs = await Progress.find({ userId: { $in: userIds } });
    for (const p of progressDocs) {
      const uname = idToUsername[p.userId.toString()];
      if (uname) result[uname].push(p);
    }
    return { progressByUser: result, userMeta };
  }

  const userMeta = {};
  for (const uname of usernames) {
    const rec = inMemoryUserRecords[uname];
    userMeta[uname] = {
      username: uname,
      displayName: rec?.displayName || uname,
      gradeLevel: rec?.gradeLevel || 'Class 2',
    };
    const uid = rec?.id || uname;
    result[uname] = Object.values(inMemoryProgress).filter(
      p => p.userId === uname || p.userId === uid
    );
  }
  return { progressByUser: result, userMeta };
}

function buildClassroomAnalytics(classroom, progressByUser, userMeta) {
  const students = [];
  const assignedModules = classroom.assignedModules || [];
  const moduleBuckets = {};

  for (const mod of assignedModules) {
    moduleBuckets[mod.moduleKey] = {
      moduleKey: mod.moduleKey,
      title: mod.title || mod.moduleKey,
      targetScore: mod.targetScore ?? 100,
      studentsStarted: 0,
      studentsMastered: 0,
      totalScore: 0,
      totalAttempts: 0,
      totalCorrect: 0,
    };
  }

  let classTotalAttempts = 0;
  let classTotalCorrect = 0;
  let classTotalScore = 0;
  let activeStudentCount = 0;

  const assignedKeys = new Set(assignedModules.map(m => m.moduleKey));

  for (const uname of classroom.studentUsernames || []) {
    const meta = userMeta[uname] || { username: uname, displayName: uname, gradeLevel: 'Class 2' };
    const records = progressByUser[uname] || [];
    const byTopic = {};
    for (const r of records) {
      byTopic[r.topic] = r;
    }

    // Scope student's class metrics to the modules assigned to THIS classroom
    // (or all practiced topics if the classroom has no assigned modules yet).
    const scopedRecords = assignedKeys.size > 0
      ? records.filter(r => assignedKeys.has(r.topic))
      : records;

    let studentAttempts = 0;
    let studentCorrect = 0;
    let studentScore = 0;
    let lastActive = null;

    for (const r of scopedRecords) {
      const att = r.attempts || 0;
      const cor = r.correctCount || 0;
      studentAttempts += att;
      studentCorrect += cor;
      studentScore += r.score || 0;
      if (r.updatedAt) {
        const ts = new Date(r.updatedAt).getTime();
        if (!lastActive || ts > lastActive) lastActive = ts;
      }
    }

    let modulesMastered = 0;
    const moduleProgress = assignedModules.map((mod) => {
      const rec = byTopic[mod.moduleKey];
      const target = mod.targetScore ?? 100;
      const score = rec ? (rec.score || 0) : 0;
      const attempts = rec ? (rec.attempts || 0) : 0;
      const correctCount = rec ? (rec.correctCount || 0) : 0;
      const accuracyPct = attempts > 0 ? Math.round((correctCount / attempts) * 100) : 0;
      const status = !rec || (attempts === 0 && score === 0)
        ? 'not-started'
        : score >= target
          ? 'mastered'
          : 'in-progress';

      if (status === 'mastered') modulesMastered += 1;

      const bucket = moduleBuckets[mod.moduleKey];
      if (bucket) {
        if (status !== 'not-started') bucket.studentsStarted += 1;
        if (status === 'mastered') bucket.studentsMastered += 1;
        bucket.totalScore += score;
        bucket.totalAttempts += attempts;
        bucket.totalCorrect += correctCount;
      }

      return {
        moduleKey: mod.moduleKey,
        title: mod.title || mod.moduleKey,
        targetScore: target,
        score,
        difficulty: rec?.difficulty || 'easy',
        attempts,
        correctCount,
        accuracyPct,
        status,
        updatedAt: rec?.updatedAt || null,
      };
    });

    const accuracyPct = studentAttempts > 0 ? Math.round((studentCorrect / studentAttempts) * 100) : 0;
    if (studentAttempts > 0 || studentScore > 0) activeStudentCount += 1;

    classTotalAttempts += studentAttempts;
    classTotalCorrect += studentCorrect;
    classTotalScore += studentScore;

    let performanceTag = 'inactive';
    if (studentAttempts > 0 || studentScore > 0) {
      if (accuracyPct >= 80 && modulesMastered >= Math.max(1, Math.floor(assignedModules.length / 2))) {
        performanceTag = 'star';
      } else if (accuracyPct < 60) {
        performanceTag = 'needs-help';
      } else {
        performanceTag = 'on-track';
      }
    }

    students.push({
      username: uname,
      displayName: meta.displayName,
      gradeLevel: meta.gradeLevel,
      totalAttempts: studentAttempts,
      correctCount: studentCorrect,
      accuracyPct,
      totalScore: studentScore,
      modulesMastered,
      assignedCount: assignedModules.length,
      performanceTag,
      lastActive: lastActive ? new Date(lastActive).toISOString() : null,
      moduleProgress,
      allTopicsCount: records.length,
    });
  }

  students.sort((a, b) => b.totalScore - a.totalScore || b.accuracyPct - a.accuracyPct);

  const studentCount = (classroom.studentUsernames || []).length;
  const moduleSummary = Object.values(moduleBuckets).map((b) => ({
    moduleKey: b.moduleKey,
    title: b.title,
    targetScore: b.targetScore,
    studentsStarted: b.studentsStarted,
    studentsMastered: b.studentsMastered,
    totalStudents: studentCount,
    avgScore: studentCount > 0 ? Math.round(b.totalScore / studentCount) : 0,
    avgAccuracyPct: b.totalAttempts > 0 ? Math.round((b.totalCorrect / b.totalAttempts) * 100) : 0,
  }));

  return {
    classroom,
    summary: {
      totalStudents: studentCount,
      activeStudents: activeStudentCount,
      assignedModulesCount: assignedModules.length,
      classAvgAccuracyPct: classTotalAttempts > 0 ? Math.round((classTotalCorrect / classTotalAttempts) * 100) : 0,
      classAvgScore: studentCount > 0 ? Math.round(classTotalScore / studentCount) : 0,
      totalAttempts: classTotalAttempts,
    },
    moduleSummary,
    students,
  };
}

// ─── Router ──────────────────────────────────────────────────────────────────

const router = express.Router();

// Search students (for teacher enrollment picker)
router.get('/students/search', requireAuth, requireTeacher, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (isMongoConnected()) {
      const filter = { role: { $in: ['student', 'user'] } };
      if (q) {
        filter.$or = [
          { username: { $regex: q, $options: 'i' } },
          { displayName: { $regex: q, $options: 'i' } },
        ];
      }
      const docs = await User.find(filter).select('username displayName gradeLevel role').limit(30);
      return res.json({
        students: docs.map(d => ({
          username: d.username,
          displayName: d.displayName || d.username,
          gradeLevel: d.gradeLevel || 'Class 2',
        })),
      });
    }

    const students = Object.values(inMemoryUserRecords)
      .filter(u => !isTeacherRole(u.role))
      .filter(u => !q || u.username.includes(q) || (u.displayName || '').toLowerCase().includes(q))
      .slice(0, 30)
      .map(u => ({
        username: u.username,
        displayName: u.displayName || u.username,
        gradeLevel: u.gradeLevel || 'Class 2',
      }));
    return res.json({ students });
  } catch (err) {
    logger.error(null, '[classrooms] student search error:', err);
    return res.status(500).json({ error: 'Failed to search students' });
  }
});

// List classrooms for the current user (teacher sees owned; student sees enrolled)
router.get('/', requireAuth, async (req, res) => {
  try {
    const isTeacher = isTeacherRole(req.user.role);
    let list = [];

    if (isMongoConnected()) {
      const query = isTeacher
        ? (req.user.role === 'admin' ? {} : { teacherUsername: req.user.username })
        : { studentUsernames: req.user.username };
      const docs = await Classroom.find(query).sort({ createdAt: -1 });
      list = docs.map(serializeClassroom);
    } else {
      list = Array.from(inMemoryClassrooms.values())
        .filter(c => {
          if (isTeacher) return req.user.role === 'admin' || c.teacherUsername === req.user.username;
          return (c.studentUsernames || []).includes(req.user.username);
        })
        .map(serializeClassroom);
    }

    if (!isTeacher) {
      // Attach student's own progress for each assigned module
      const { progressByUser } = await getProgressMapForStudents([req.user.username]);
      const myProg = progressByUser[req.user.username] || [];
      const byTopic = {};
      for (const p of myProg) byTopic[p.topic] = p;

      list = list.map(cls => ({
        ...cls,
        assignedModules: cls.assignedModules.map(m => {
          const rec = byTopic[m.moduleKey];
          const score = rec ? (rec.score || 0) : 0;
          const attempts = rec ? (rec.attempts || 0) : 0;
          const correctCount = rec ? (rec.correctCount || 0) : 0;
          return {
            ...m,
            score,
            attempts,
            accuracyPct: attempts > 0 ? Math.round((correctCount / attempts) * 100) : 0,
            status: !rec || (attempts === 0 && score === 0)
              ? 'not-started'
              : score >= (m.targetScore ?? 100)
                ? 'mastered'
                : 'in-progress',
          };
        }),
      }));
    }

    return res.json({ classrooms: list });
  } catch (err) {
    logger.error(null, '[classrooms] list error:', err);
    return res.status(500).json({ error: 'Failed to load classrooms' });
  }
});

// Create classroom (teacher only)
router.post('/', requireAuth, requireTeacher, async (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const gradeLevel = String(body.gradeLevel || 'Class 2').trim();
    const assignedModules = Array.isArray(body.assignedModules) ? body.assignedModules : [];

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Classroom name is required (min 2 characters)' });
    }

    const joinCode = generateJoinCode();
    const normalizedModules = assignedModules
      .filter(m => m && m.moduleKey)
      .map(m => ({
        moduleKey: String(m.moduleKey).trim(),
        title: String(m.title || m.moduleKey).trim(),
        targetScore: Number(m.targetScore) > 0 ? Number(m.targetScore) : 100,
        assignedAt: new Date(),
      }));

    if (isMongoConnected()) {
      const doc = await Classroom.create({
        name,
        description,
        gradeLevel,
        joinCode,
        teacherUsername: req.user.username,
        teacherName: req.user.displayName || req.user.username,
        studentUsernames: [],
        assignedModules: normalizedModules,
      });
      return res.status(201).json({ classroom: serializeClassroom(doc) });
    }

    const id = `cls-${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    const cls = {
      id,
      name,
      description,
      gradeLevel,
      joinCode,
      teacherUsername: req.user.username,
      teacherName: req.user.displayName || req.user.username,
      studentUsernames: [],
      assignedModules: normalizedModules,
      createdAt: now,
      updatedAt: now,
    };
    inMemoryClassrooms.set(id, cls);
    return res.status(201).json({ classroom: serializeClassroom(cls) });
  } catch (err) {
    logger.error(null, '[classrooms] create error:', err);
    return res.status(500).json({ error: 'Failed to create classroom' });
  }
});

// Student joins a classroom via joinCode
router.post('/join', requireAuth, async (req, res) => {
  try {
    const code = String((req.body || {}).joinCode || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Join code is required' });

    if (isMongoConnected()) {
      const doc = await Classroom.findOne({ joinCode: code });
      if (!doc) return res.status(404).json({ error: 'Invalid join code — classroom not found' });
      if (!doc.studentUsernames.includes(req.user.username)) {
        doc.studentUsernames.push(req.user.username);
        doc.updatedAt = new Date();
        await doc.save();
      }
      return res.json({ classroom: serializeClassroom(doc) });
    }

    const cls = Array.from(inMemoryClassrooms.values()).find(c => c.joinCode === code);
    if (!cls) return res.status(404).json({ error: 'Invalid join code — classroom not found' });
    if (!cls.studentUsernames.includes(req.user.username)) {
      cls.studentUsernames.push(req.user.username);
      cls.updatedAt = new Date().toISOString();
    }
    return res.json({ classroom: serializeClassroom(cls) });
  } catch (err) {
    logger.error(null, '[classrooms] join error:', err);
    return res.status(500).json({ error: 'Failed to join classroom' });
  }
});

async function loadOwnedClassroom(id, user) {
  if (isMongoConnected()) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await Classroom.findById(id);
    if (!doc) return null;
    if (user.role !== 'admin' && doc.teacherUsername !== user.username) return 'forbidden';
    return doc;
  }
  const cls = inMemoryClassrooms.get(id);
  if (!cls) return null;
  if (user.role !== 'admin' && cls.teacherUsername !== user.username) return 'forbidden';
  return cls;
}

// Update classroom metadata (teacher only)
router.patch('/:id', requireAuth, requireTeacher, async (req, res) => {
  try {
    const cls = await loadOwnedClassroom(req.params.id, req.user);
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (cls === 'forbidden') return res.status(403).json({ error: 'Not authorized for this classroom' });

    const { name, description, gradeLevel } = req.body || {};
    if (name !== undefined && String(name).trim()) cls.name = String(name).trim();
    if (description !== undefined) cls.description = String(description).trim();
    if (gradeLevel !== undefined && String(gradeLevel).trim()) cls.gradeLevel = String(gradeLevel).trim();
    cls.updatedAt = isMongoConnected() ? new Date() : new Date().toISOString();
    if (isMongoConnected()) await cls.save();

    return res.json({ classroom: serializeClassroom(cls) });
  } catch (err) {
    logger.error(null, '[classrooms] update error:', err);
    return res.status(500).json({ error: 'Failed to update classroom' });
  }
});

// Delete classroom (teacher only)
router.delete('/:id', requireAuth, requireTeacher, async (req, res) => {
  try {
    const cls = await loadOwnedClassroom(req.params.id, req.user);
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (cls === 'forbidden') return res.status(403).json({ error: 'Not authorized for this classroom' });

    if (isMongoConnected()) {
      await Classroom.deleteOne({ _id: cls._id });
    } else {
      inMemoryClassrooms.delete(req.params.id);
    }
    return res.json({ success: true });
  } catch (err) {
    logger.error(null, '[classrooms] delete error:', err);
    return res.status(500).json({ error: 'Failed to delete classroom' });
  }
});

// Assign/replace modules for a classroom (teacher only)
router.put('/:id/modules', requireAuth, requireTeacher, async (req, res) => {
  try {
    const cls = await loadOwnedClassroom(req.params.id, req.user);
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (cls === 'forbidden') return res.status(403).json({ error: 'Not authorized for this classroom' });

    const modules = Array.isArray((req.body || {}).modules) ? req.body.modules : [];
    const seen = new Set();
    const cleaned = [];
    for (const m of modules) {
      if (!m || !m.moduleKey) continue;
      const key = String(m.moduleKey).trim();
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push({
        moduleKey: key,
        title: String(m.title || key).trim(),
        targetScore: Number(m.targetScore) > 0 ? Number(m.targetScore) : 100,
        assignedAt: new Date(),
      });
    }

    cls.assignedModules = cleaned;
    cls.updatedAt = isMongoConnected() ? new Date() : new Date().toISOString();
    if (isMongoConnected()) await cls.save();

    return res.json({ classroom: serializeClassroom(cls) });
  } catch (err) {
    logger.error(null, '[classrooms] modules error:', err);
    return res.status(500).json({ error: 'Failed to update assigned modules' });
  }
});

// Add student(s) to classroom by username (teacher only)
router.post('/:id/students', requireAuth, requireTeacher, async (req, res) => {
  try {
    const cls = await loadOwnedClassroom(req.params.id, req.user);
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (cls === 'forbidden') return res.status(403).json({ error: 'Not authorized for this classroom' });

    const body = req.body || {};
    const requested = Array.isArray(body.usernames)
      ? body.usernames
      : (body.username ? [body.username] : []);
    const usernames = requested.map(u => String(u || '').trim().toLowerCase()).filter(Boolean);
    if (!usernames.length) return res.status(400).json({ error: 'username is required' });

    const validUsers = [];
    const notFound = [];

    for (const uname of usernames) {
      if (isMongoConnected()) {
        const u = await User.findOne({ username: uname });
        if (!u) {
          notFound.push(uname);
        } else {
          validUsers.push(u.username);
        }
      } else {
        if (!inMemoryUserRecords[uname]) {
          notFound.push(uname);
        } else {
          validUsers.push(uname);
        }
      }
    }

    if (validUsers.length === 0 && notFound.length > 0) {
      return res.status(404).json({ error: `Student not found: ${notFound.join(', ')}` });
    }

    for (const uname of validUsers) {
      if (!cls.studentUsernames.includes(uname)) {
        cls.studentUsernames.push(uname);
      }
    }
    cls.updatedAt = isMongoConnected() ? new Date() : new Date().toISOString();
    if (isMongoConnected()) await cls.save();

    return res.json({
      classroom: serializeClassroom(cls),
      added: validUsers,
      notFound,
    });
  } catch (err) {
    logger.error(null, '[classrooms] add student error:', err);
    return res.status(500).json({ error: 'Failed to add student' });
  }
});

// Remove student from classroom (teacher only)
router.delete('/:id/students/:studentUsername', requireAuth, requireTeacher, async (req, res) => {
  try {
    const cls = await loadOwnedClassroom(req.params.id, req.user);
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (cls === 'forbidden') return res.status(403).json({ error: 'Not authorized for this classroom' });

    const target = String(req.params.studentUsername || '').trim().toLowerCase();
    cls.studentUsernames = (cls.studentUsernames || []).filter(u => u !== target);
    cls.updatedAt = isMongoConnected() ? new Date() : new Date().toISOString();
    if (isMongoConnected()) await cls.save();

    return res.json({ classroom: serializeClassroom(cls) });
  } catch (err) {
    logger.error(null, '[classrooms] remove student error:', err);
    return res.status(500).json({ error: 'Failed to remove student' });
  }
});

// Classroom performance analytics (teacher only)
router.get('/:id/analytics', requireAuth, requireTeacher, async (req, res) => {
  try {
    const cls = await loadOwnedClassroom(req.params.id, req.user);
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (cls === 'forbidden') return res.status(403).json({ error: 'Not authorized for this classroom' });

    const serialized = serializeClassroom(cls);
    const { progressByUser, userMeta } = await getProgressMapForStudents(serialized.studentUsernames);
    const analytics = buildClassroomAnalytics(serialized, progressByUser, userMeta);
    return res.json(analytics);
  } catch (err) {
    logger.error(null, '[classrooms] analytics error:', err);
    return res.status(500).json({ error: 'Failed to load classroom analytics' });
  }
});

module.exports = { router, Classroom, inMemoryClassrooms };
