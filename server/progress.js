const express = require('express');
const { requireAuth, Progress, isMongoConnected } = require('./auth');
const logger = require('./lib/logger');

const router = express.Router();
const inMemoryProgress = {};

function seedDemoProgress() {
  if (process.env.NODE_ENV === 'test') return;
  const now = Date.now();
  const samples = [
    // Aarav: strong in Addition & Multiplication, working on Fractions
    { userId: 'aarav', topic: 'addition', difficulty: 'hard', score: 140, attempts: 18, correctCount: 16, updatedAt: now - 3600 * 1000 * 2 },
    { userId: 'aarav', topic: 'multiply', difficulty: 'medium', score: 95, attempts: 14, correctCount: 11, updatedAt: now - 3600 * 1000 * 5 },
    { userId: 'aarav', topic: 'fractionadd', difficulty: 'easy', score: 45, attempts: 9, correctCount: 6, updatedAt: now - 3600 * 1000 * 20 },
    { userId: 'aarav', topic: 'angles', difficulty: 'medium', score: 80, attempts: 10, correctCount: 9, updatedAt: now - 3600 * 1000 * 28 },
    // Diya: top performer across modules
    { userId: 'diya', topic: 'addition', difficulty: 'hard', score: 170, attempts: 20, correctCount: 19, updatedAt: now - 3600 * 1000 * 1 },
    { userId: 'diya', topic: 'multiply', difficulty: 'hard', score: 150, attempts: 17, correctCount: 16, updatedAt: now - 3600 * 1000 * 3 },
    { userId: 'diya', topic: 'fractionadd', difficulty: 'medium', score: 110, attempts: 14, correctCount: 12, updatedAt: now - 3600 * 1000 * 8 },
    { userId: 'diya', topic: 'decimals', difficulty: 'medium', score: 90, attempts: 11, correctCount: 10, updatedAt: now - 3600 * 1000 * 15 },
    // Kabir: needs extra help in Multiplication & Fractions
    { userId: 'kabir', topic: 'addition', difficulty: 'medium', score: 75, attempts: 12, correctCount: 9, updatedAt: now - 3600 * 1000 * 4 },
    { userId: 'kabir', topic: 'multiply', difficulty: 'easy', score: 25, attempts: 11, correctCount: 5, updatedAt: now - 3600 * 1000 * 12 },
    { userId: 'kabir', topic: 'fractionadd', difficulty: 'easy', score: 15, attempts: 8, correctCount: 3, updatedAt: now - 3600 * 1000 * 36 },
  ];
  for (const s of samples) {
    const key = `${s.userId}-${s.topic}`;
    if (!inMemoryProgress[key]) {
      inMemoryProgress[key] = { ...s, seenQuestions: [] };
    }
  }
}
seedDemoProgress();

router.get('/raw', requireAuth, async (req, res) => {
  try {
    if (!isMongoConnected()) {
      const records = Object.values(inMemoryProgress).filter(r => r.userId === req.user.id || r.userId === req.user.username);
      return res.json({ progress: records });
    }
    const records = await Progress.find({ userId: req.user.id });
    res.json({ progress: records });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch progress' });
  }
});

async function recordTopicAttempt({ userId, username, topic, difficulty, isCorrect, questionId }) {
  const cleanTopic = String(topic || '').trim().replace(/-api$/i, '').toLowerCase();
  if (!cleanTopic) return null;

  if (!isMongoConnected()) {
    const uid = userId || username;
    if (!uid) return null;
    const key = `${uid}-${cleanTopic}`;
    if (!inMemoryProgress[key]) {
      inMemoryProgress[key] = {
        userId: uid,
        topic: cleanTopic,
        difficulty: difficulty || 'easy',
        score: 0,
        attempts: 0,
        correctCount: 0,
        seenQuestions: [],
      };
    }
    const prog = inMemoryProgress[key];
    if (difficulty) prog.difficulty = difficulty;
    if (isCorrect !== undefined) {
      prog.attempts = (prog.attempts || 0) + 1;
      if (isCorrect) {
        prog.score += 10;
        prog.correctCount = (prog.correctCount || 0) + 1;
      } else {
        prog.score = Math.max(0, prog.score - 5);
      }
    }
    if (questionId && !prog.seenQuestions.includes(questionId)) {
      prog.seenQuestions.push(questionId);
      if (prog.seenQuestions.length > 50) prog.seenQuestions.shift();
    }
    prog.updatedAt = Date.now();
    return prog;
  }

  if (!userId) return null;
  const scoreDelta = isCorrect === undefined ? 0 : (isCorrect ? 10 : -5);
  const attemptDelta = isCorrect === undefined ? 0 : 1;
  const correctDelta = isCorrect === true ? 1 : 0;
  const pipeline = [
    {
      $set: {
        userId: { $ifNull: ['$userId', userId] },
        topic: { $ifNull: ['$topic', cleanTopic] },
        difficulty: difficulty ? difficulty : { $ifNull: ['$difficulty', 'easy'] },
        score: { $max: [0, { $add: [{ $ifNull: ['$score', 0] }, scoreDelta] }] },
        attempts: { $add: [{ $ifNull: ['$attempts', 0] }, attemptDelta] },
        correctCount: { $add: [{ $ifNull: ['$correctCount', 0] }, correctDelta] },
        seenQuestions: questionId
          ? {
              $cond: [
                { $in: [questionId, { $ifNull: ['$seenQuestions', []] }] },
                { $ifNull: ['$seenQuestions', []] },
                { $slice: [{ $concatArrays: [{ $ifNull: ['$seenQuestions', []] }, [questionId]] }, -50] },
              ],
            }
          : { $ifNull: ['$seenQuestions', []] },
        updatedAt: new Date(),
      },
    },
  ];

  return Progress.findOneAndUpdate(
    { userId, topic: cleanTopic },
    pipeline,
    { returnDocument: 'after', upsert: true, updatePipeline: true }
  );
}

router.post('/update', requireAuth, async (req, res) => {
  const { topic, difficulty, isCorrect, questionId } = req.body;
  if (!topic) return res.status(400).json({ error: 'topic is required' });

  try {
    const prog = await recordTopicAttempt({
      userId: req.user.id,
      username: req.user.username,
      topic,
      difficulty,
      isCorrect,
      questionId,
    });
    res.json({ success: true, progress: prog });
  } catch (err) {
    logger.error(null, '[progress] update error:', err);
    res.status(500).json({ error: 'Failed to update progress' });
  }
});

module.exports = { router, inMemoryProgress, recordTopicAttempt };