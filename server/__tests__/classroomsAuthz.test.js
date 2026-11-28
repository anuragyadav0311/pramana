'use strict';

const express = require('express');
const request = require('supertest');

// Ensure we test in-memory mode cleanly without hanging on MongoDB
process.env.NODE_ENV = 'test';

const auth = require('../auth');
const progress = require('../progress');
const classrooms = require('../classrooms');

const app = express();
app.use(express.json());
app.use('/api/auth', auth.router);
app.use('/api/progress', progress.router);
app.use('/api/classrooms', classrooms.router);

describe('Role-based Auth, Classrooms & Analytics API', () => {
  let teacherToken;
  let student1Token;
  let student2Token;
  let classroomId;
  let joinCode;

  test('registers a teacher and two students with distinct roles', async () => {
    const tRes = await request(app).post('/api/auth/register').send({
      username: 'prof_ananya',
      password: 'secret',
      displayName: 'Ananya Rao',
      role: 'teacher',
    });
    expect(tRes.status).toBe(201);
    expect(tRes.body.user.role).toBe('teacher');
    teacherToken = tRes.body.token;

    const s1Res = await request(app).post('/api/auth/register').send({
      username: 'rohan_s1',
      password: 'secret',
      displayName: 'Rohan Kumar',
      role: 'student',
      gradeLevel: 'Class 2',
    });
    expect(s1Res.status).toBe(201);
    expect(s1Res.body.user.role).toBe('student');
    student1Token = s1Res.body.token;

    const s2Res = await request(app).post('/api/auth/register').send({
      username: 'meera_s2',
      password: 'secret',
      displayName: 'Meera Joshi',
      role: 'student',
      gradeLevel: 'Class 2',
    });
    expect(s2Res.status).toBe(201);
    student2Token = s2Res.body.token;
  });

  test('blocks unauthenticated and student access to teacher-only classroom endpoints', async () => {
    const unauth = await request(app).get('/api/classrooms');
    expect(unauth.status).toBe(401);

    const studentCreate = await request(app)
      .post('/api/classrooms')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ name: 'Hacker Class' });
    expect(studentCreate.status).toBe(403);
  });

  test('teacher creates classroom, assigns modules, and enrolls student', async () => {
    const createRes = await request(app)
      .post('/api/classrooms')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        name: 'Class 2 Morning',
        gradeLevel: 'Class 2',
        description: 'Arithmetic & Fractions',
      });
    expect(createRes.status).toBe(201);
    classroomId = createRes.body.classroom.id;
    joinCode = createRes.body.classroom.joinCode;
    expect(joinCode).toHaveLength(6);

    const modRes = await request(app)
      .put(`/api/classrooms/${classroomId}/modules`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        modules: [
          { moduleKey: 'addition', title: 'Addition', targetScore: 20 },
          { moduleKey: 'multiply', title: 'Multiplication', targetScore: 50 },
        ],
      });
    expect(modRes.status).toBe(200);
    expect(modRes.body.classroom.assignedModules).toHaveLength(2);

    const addRes = await request(app)
      .post(`/api/classrooms/${classroomId}/students`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ username: 'rohan_s1' });
    expect(addRes.status).toBe(200);
    expect(addRes.body.classroom.studentUsernames).toContain('rohan_s1');
  });

  test('student2 joins via joinCode and student1 cannot view teacher analytics', async () => {
    const joinRes = await request(app)
      .post('/api/classrooms/join')
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ joinCode });
    expect(joinRes.status).toBe(200);
    expect(joinRes.body.classroom.studentUsernames).toContain('meera_s2');

    const forbiddenAnalytics = await request(app)
      .get(`/api/classrooms/${classroomId}/analytics`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(forbiddenAnalytics.status).toBe(403);
  });

  test('progress updates reflect in both student classroom view and teacher analytics', async () => {
    // Student 1 answers 2 addition questions correctly (score 20 -> mastered!)
    await request(app)
      .post('/api/progress/update')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ topic: 'addition', isCorrect: true, questionId: 'q1' });
    await request(app)
      .post('/api/progress/update')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ topic: 'addition', isCorrect: true, questionId: 'q2' });

    // Student 1 answers 1 multiply question wrong
    await request(app)
      .post('/api/progress/update')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ topic: 'multiply', isCorrect: false, questionId: 'm1' });

    // Student 1 sees assigned modules with live progress
    const studentCls = await request(app)
      .get('/api/classrooms')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(studentCls.status).toBe(200);
    expect(studentCls.body.classrooms).toHaveLength(1);
    const addMod = studentCls.body.classrooms[0].assignedModules.find(m => m.moduleKey === 'addition');
    expect(addMod.status).toBe('mastered');
    expect(addMod.score).toBe(20);

    // Teacher sees full class analytics
    const analyticsRes = await request(app)
      .get(`/api/classrooms/${classroomId}/analytics`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.summary.totalStudents).toBe(2);
    expect(analyticsRes.body.summary.totalAttempts).toBe(3);

    const rohan = analyticsRes.body.students.find(s => s.username === 'rohan_s1');
    expect(rohan.totalAttempts).toBe(3);
    expect(rohan.correctCount).toBe(2);
    expect(rohan.accuracyPct).toBe(67);
    expect(rohan.modulesMastered).toBe(1);
  });
});
