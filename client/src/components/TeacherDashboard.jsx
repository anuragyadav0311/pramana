import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  GraduationCap,
  Plus,
  Users,
  BookOpen,
  BarChart3,
  Copy,
  Check,
  Trash2,
  UserPlus,
  Search,
  Award,
  AlertTriangle,
  ArrowLeft,
  Save,
  X,
  Eye,
} from 'lucide-react';
import { TILES, FEATURED_TILES } from '../features/tiles';
import './TeacherDashboard.css';

const API = import.meta.env.VITE_API_BASE_URL || '';

const ALL_MODULES = [
  ...TILES.map(t => ({ key: t.key, name: t.name, subtitle: t.subtitle, category: t.category || 'general' })),
  ...FEATURED_TILES.map(t => ({ key: t.key, name: t.name, subtitle: t.subtitle, category: 'featured' })),
];

const CATEGORY_LABELS = {
  'number-foundations': 'Number Foundations',
  algebra: 'Algebra & Sequences',
  'shape-space': 'Shape & Space',
  'everyday-maths': 'Everyday Maths',
  featured: 'Featured & Labs',
};

const TAG_CONFIG = {
  star: { label: 'Star Performer', className: 'td-badge-star' },
  'on-track': { label: 'On Track', className: 'td-badge-on-track' },
  'needs-help': { label: 'Needs Help', className: 'td-badge-needs-help' },
  inactive: { label: 'Not Started', className: 'td-badge-inactive' },
};

export default function TeacherDashboard({ user, onBack, onOpenAuth }) {
  const [classrooms, setClassrooms] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [activeTab, setActiveTab] = useState('analytics'); // 'analytics' | 'modules' | 'students'
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Create Classroom modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGrade, setNewGrade] = useState('Class 2');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  // Module assignment draft
  const [draftModules, setDraftModules] = useState([]);
  const [moduleSearch, setModuleSearch] = useState('');
  const [savingModules, setSavingModules] = useState(false);

  // Student management
  const [studentSearch, setStudentSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [addUsername, setAddUsername] = useState('');
  const [studentFilter, setStudentFilter] = useState('');
  const [selectedStudentDetail, setSelectedStudentDetail] = useState(null);

  // Copy join code feedback
  const [copiedCode, setCopiedCode] = useState('');

  const isTeacher = user && (user.role === 'teacher' || user.role === 'admin');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const fetchClassrooms = useCallback(async () => {
    if (!isTeacher) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`${API}/api/classrooms`);
      if (!res.ok) throw new Error('Failed to load classrooms');
      const data = await res.json();
      const list = data.classrooms || [];
      setClassrooms(list);
      if (list.length > 0 && (!selectedId || !list.some(c => c.id === selectedId))) {
        setSelectedId(list[0].id);
      } else if (list.length === 0) {
        setSelectedId(null);
        setAnalytics(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isTeacher, selectedId]);

  const fetchAnalytics = useCallback(async (clsId) => {
    if (!clsId || !isTeacher) return;
    try {
      setAnalyticsLoading(true);
      const res = await fetch(`${API}/api/classrooms/${clsId}/analytics`);
      if (!res.ok) throw new Error('Failed to load classroom analytics');
      const data = await res.json();
      setAnalytics(data);
      setDraftModules((data.classroom?.assignedModules || []).map(m => ({ ...m })));
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [isTeacher]);

  useEffect(() => {
    fetchClassrooms();
  }, [fetchClassrooms]);

  useEffect(() => {
    if (selectedId) {
      fetchAnalytics(selectedId);
    }
  }, [selectedId, fetchAnalytics]);

  // Search registered students for enrollment
  useEffect(() => {
    if (!isTeacher || activeTab !== 'students') return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${API}/api/classrooms/students/search?q=${encodeURIComponent(studentSearch)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (active) setSearchResults(data.students || []);
      } catch {}
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [studentSearch, activeTab, isTeacher]);

  const selectedClassroom = useMemo(
    () => classrooms.find(c => c.id === selectedId) || analytics?.classroom || null,
    [classrooms, selectedId, analytics]
  );

  const handleCopyCode = (code) => {
    try {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 2000);
    } catch {}
  };

  const handleCreateClassroom = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/classrooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          gradeLevel: newGrade,
          description: newDesc.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create classroom');
      setShowCreate(false);
      setNewName('');
      setNewDesc('');
      await fetchClassrooms();
      setSelectedId(data.classroom.id);
      showToast(`Created "${data.classroom.name}" (Code: ${data.classroom.joinCode})`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteClassroom = async (clsId) => {
    if (!window.confirm('Delete this classroom? Students will keep their personal progress.')) return;
    try {
      const res = await fetch(`${API}/api/classrooms/${clsId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete classroom');
      showToast('Classroom deleted');
      setSelectedId(null);
      await fetchClassrooms();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleDraftModule = (mod) => {
    setDraftModules(prev => {
      const exists = prev.some(m => m.moduleKey === mod.key);
      if (exists) return prev.filter(m => m.moduleKey !== mod.key);
      return [...prev, { moduleKey: mod.key, title: mod.name, targetScore: 100 }];
    });
  };

  const updateDraftTargetScore = (moduleKey, val) => {
    const score = Math.max(10, Math.min(1000, Number(val) || 100));
    setDraftModules(prev => prev.map(m => (m.moduleKey === moduleKey ? { ...m, targetScore: score } : m)));
  };

  const handleSaveModules = async () => {
    if (!selectedId) return;
    setSavingModules(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/classrooms/${selectedId}/modules`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modules: draftModules }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save modules');
      showToast(`Saved ${draftModules.length} assigned modules`);
      await fetchClassrooms();
      await fetchAnalytics(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingModules(false);
    }
  };

  const handleAddStudent = async (username) => {
    const uname = (username || addUsername).trim().toLowerCase();
    if (!uname || !selectedId) return;
    setError('');
    try {
      const res = await fetch(`${API}/api/classrooms/${selectedId}/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: uname }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add student');
      setAddUsername('');
      showToast(`Added ${uname} to classroom`);
      await fetchClassrooms();
      await fetchAnalytics(selectedId);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemoveStudent = async (uname) => {
    if (!selectedId) return;
    try {
      const res = await fetch(`${API}/api/classrooms/${selectedId}/students/${encodeURIComponent(uname)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to remove student');
      showToast(`Removed ${uname}`);
      await fetchClassrooms();
      await fetchAnalytics(selectedId);
    } catch (err) {
      setError(err.message);
    }
  };

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return ALL_MODULES;
    return ALL_MODULES.filter(
      m => m.name.toLowerCase().includes(q) || m.subtitle.toLowerCase().includes(q) || m.key.toLowerCase().includes(q)
    );
  }, [moduleSearch]);

  const filteredStudents = useMemo(() => {
    const list = analytics?.students || [];
    const q = studentFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      s => s.username.toLowerCase().includes(q) || (s.displayName || '').toLowerCase().includes(q)
    );
  }, [analytics, studentFilter]);

  if (!user || !isTeacher) {
    return (
      <div className="td-shell" style={{ maxWidth: 560, textAlign: 'center', marginTop: 48 }}>
        <div className="td-panel" style={{ padding: 36 }}>
          <GraduationCap size={48} style={{ color: 'var(--clr-accent, #e8864a)', marginBottom: 12 }} />
          <h1 style={{ marginTop: 0 }}>Teacher Dashboard</h1>
          <p style={{ color: 'var(--clr-text-soft)', lineHeight: 1.6 }}>
            {user
              ? `You are currently signed in as "${user.username}" (${user.role}). Sign in with a Teacher account to create classrooms, assign modules, and view student performance.`
              : 'Sign in with a Teacher account to create classrooms, organize students, assign modules, and track class-wise performance.'}
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
            <button type="button" className="td-btn" onClick={onBack}>
              <ArrowLeft size={16} /> Back to Home
            </button>
            <button
              type="button"
              className="td-btn td-btn-primary"
              onClick={() => {
                if (onOpenAuth) onOpenAuth();
                else window.dispatchEvent(new CustomEvent('pramana:openAuth'));
              }}
            >
              Sign in as Teacher
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="td-shell">
      {/* Top Bar */}
      <div className="td-topbar">
        <div className="td-title-group">
          <div className="td-title-icon">
            <GraduationCap size={26} />
          </div>
          <div>
            <h1>Teacher Command Center</h1>
            <p className="td-subtitle">
              Welcome, <strong>{user.displayName || user.username}</strong> · Organize classrooms, assign modules &amp; track student mastery
            </p>
          </div>
        </div>

        <div className="td-topbar-actions">
          <button type="button" className="td-btn" onClick={onBack}>
            <ArrowLeft size={16} /> Puzzles &amp; Home
          </button>
          <button type="button" className="td-btn td-btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> New Classroom
          </button>
        </div>
      </div>

      {toast && (
        <div style={{
          marginBottom: 16, padding: '10px 16px', borderRadius: 10,
          background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(16, 185, 129, 0.4)',
          color: '#34d399', fontWeight: 600, fontSize: '0.9rem',
        }}>
          {toast}
        </div>
      )}

      {error && (
        <div style={{
          marginBottom: 16, padding: '10px 16px', borderRadius: 10,
          background: 'rgba(248, 113, 113, 0.14)', border: '1px solid rgba(248, 113, 113, 0.4)',
          color: '#f87171', fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      <div className="td-layout">
        {/* Left Sidebar: Classrooms */}
        <aside className="td-sidebar">
          <div className="td-sidebar-header">
            <h2>Classrooms ({classrooms.length})</h2>
            <button type="button" className="td-btn" style={{ padding: '4px 10px', fontSize: '0.8rem' }} onClick={() => setShowCreate(true)}>
              <Plus size={14} /> Add
            </button>
          </div>

          {loading ? (
            <p style={{ color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>Loading classrooms...</p>
          ) : classrooms.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px 8px', color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>
              <p>No classrooms yet.</p>
              <button type="button" className="td-btn td-btn-primary" style={{ marginTop: 8 }} onClick={() => setShowCreate(true)}>
                Create your first class
              </button>
            </div>
          ) : (
            <div className="td-class-list">
              {classrooms.map(cls => (
                <button
                  key={cls.id}
                  type="button"
                  className={`td-class-item ${cls.id === selectedId ? 'active' : ''}`}
                  onClick={() => setSelectedId(cls.id)}
                >
                  <div className="td-class-name">{cls.name}</div>
                  <div className="td-class-meta">
                    <span>{cls.gradeLevel} · {(cls.studentUsernames || []).length} students</span>
                    <span className="td-code-pill">{cls.joinCode}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <main className="td-main">
          {!selectedClassroom ? (
            <div className="td-panel" style={{ textAlign: 'center', padding: 48 }}>
              <h3>Select or create a classroom to get started</h3>
              <p style={{ color: 'var(--clr-text-soft)' }}>
                Group students into classes, assign specific math modules, and monitor class-wise performance.
              </p>
            </div>
          ) : (
            <>
              {/* Classroom Header Banner */}
              <div className="td-class-banner">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: '1.3rem' }}>{selectedClassroom.name}</h2>
                    <span className="td-badge td-badge-on-track">{selectedClassroom.gradeLevel}</span>
                    <button
                      type="button"
                      className="td-code-pill"
                      onClick={() => handleCopyCode(selectedClassroom.joinCode)}
                      title="Click to copy join code"
                      style={{ cursor: 'pointer' }}
                    >
                      Code: {selectedClassroom.joinCode}
                      {copiedCode === selectedClassroom.joinCode ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </div>
                  {selectedClassroom.description && (
                    <p style={{ margin: '6px 0 0', color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>
                      {selectedClassroom.description}
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="td-btn td-btn-danger"
                    onClick={() => handleDeleteClassroom(selectedClassroom.id)}
                    title="Delete classroom"
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                </div>
              </div>

              {/* Tabs */}
              <div className="td-tabs">
                <button
                  type="button"
                  className={`td-tab ${activeTab === 'analytics' ? 'active' : ''}`}
                  onClick={() => setActiveTab('analytics')}
                >
                  <BarChart3 size={16} /> Performance &amp; Analytics
                </button>
                <button
                  type="button"
                  className={`td-tab ${activeTab === 'modules' ? 'active' : ''}`}
                  onClick={() => setActiveTab('modules')}
                >
                  <BookOpen size={16} /> Assigned Modules ({(selectedClassroom.assignedModules || []).length})
                </button>
                <button
                  type="button"
                  className={`td-tab ${activeTab === 'students' ? 'active' : ''}`}
                  onClick={() => setActiveTab('students')}
                >
                  <Users size={16} /> Students ({(selectedClassroom.studentUsernames || []).length})
                </button>
              </div>

              {/* TAB 1: ANALYTICS */}
              {activeTab === 'analytics' && (
                <>
                  {analyticsLoading || !analytics ? (
                    <div className="td-panel">Loading class analytics...</div>
                  ) : (
                    <>
                      <div className="td-kpi-grid">
                        <div className="td-kpi-card">
                          <div className="td-kpi-label">Enrolled Students</div>
                          <div className="td-kpi-value">{analytics.summary.totalStudents}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                            {analytics.summary.activeStudents} active learners
                          </div>
                        </div>
                        <div className="td-kpi-card">
                          <div className="td-kpi-label">Class Avg Accuracy</div>
                          <div className="td-kpi-value" style={{ color: analytics.summary.classAvgAccuracyPct >= 75 ? '#34d399' : '#fbbf24' }}>
                            {analytics.summary.classAvgAccuracyPct}%
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                            Across {analytics.summary.totalAttempts} attempts
                          </div>
                        </div>
                        <div className="td-kpi-card">
                          <div className="td-kpi-label">Class Avg Score</div>
                          <div className="td-kpi-value">{analytics.summary.classAvgScore}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                            Total points per student
                          </div>
                        </div>
                        <div className="td-kpi-card">
                          <div className="td-kpi-label">Assigned Modules</div>
                          <div className="td-kpi-value">{analytics.summary.assignedModulesCount}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                            Curriculum targets
                          </div>
                        </div>
                      </div>

                      {/* Module-wise Breakdown */}
                      <div className="td-panel">
                        <h3>Module-wise Class Mastery</h3>
                        {analytics.moduleSummary.length === 0 ? (
                          <p style={{ color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>
                            No modules assigned yet. Go to the <strong>Assigned Modules</strong> tab to assign topics to this class.
                          </p>
                        ) : (
                          <div className="td-module-bars">
                            {analytics.moduleSummary.map(m => {
                              const masteredPct = m.totalStudents > 0 ? Math.round((m.studentsMastered / m.totalStudents) * 100) : 0;
                              return (
                                <div key={m.moduleKey} className="td-module-stat-card">
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                    <strong>{m.title}</strong>
                                    <span style={{ fontSize: '0.82rem', color: 'var(--clr-accent, #e8864a)', fontWeight: 700 }}>
                                      {m.avgAccuracyPct}% acc
                                    </span>
                                  </div>
                                  <div style={{ fontSize: '0.8rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                                    {m.studentsMastered}/{m.totalStudents} mastered · Avg score {m.avgScore}/{m.targetScore}
                                  </div>
                                  <div className="td-progress-track">
                                    <div className="td-progress-fill" style={{ width: `${masteredPct}%` }} />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Student Leaderboard / Performance Table */}
                      <div className="td-panel">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                          <h3 style={{ margin: 0 }}>Student Performance</h3>
                          <div style={{ position: 'relative', minWidth: 220 }}>
                            <Search size={15} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--clr-text-soft)' }} />
                            <input
                              type="text"
                              className="td-input"
                              placeholder="Filter students..."
                              value={studentFilter}
                              onChange={e => setStudentFilter(e.target.value)}
                              style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
                            />
                          </div>
                        </div>

                        {filteredStudents.length === 0 ? (
                          <p style={{ color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>
                            No students enrolled in this class yet. Add students in the <strong>Students</strong> tab or share join code <strong>{selectedClassroom.joinCode}</strong>.
                          </p>
                        ) : (
                          <div className="td-table-wrap">
                            <table className="td-table">
                              <thead>
                                <tr>
                                  <th>Student</th>
                                  <th>Status</th>
                                  <th>Accuracy</th>
                                  <th>Score</th>
                                  <th>Modules Mastered</th>
                                  <th>Attempts</th>
                                  <th></th>
                                </tr>
                              </thead>
                              <tbody>
                                {filteredStudents.map(st => {
                                  const tag = TAG_CONFIG[st.performanceTag] || TAG_CONFIG.inactive;
                                  return (
                                    <tr key={st.username}>
                                      <td>
                                        <div style={{ fontWeight: 700 }}>{st.displayName}</div>
                                        <div style={{ fontSize: '0.78rem', color: 'var(--clr-text-soft)' }}>@{st.username} · {st.gradeLevel}</div>
                                      </td>
                                      <td>
                                        <span className={`td-badge ${tag.className}`}>
                                          {st.performanceTag === 'star' && <Award size={12} />}
                                          {st.performanceTag === 'needs-help' && <AlertTriangle size={12} />}
                                          {tag.label}
                                        </span>
                                      </td>
                                      <td>
                                        <div style={{ fontWeight: 700 }}>{st.accuracyPct}%</div>
                                        <div className="td-progress-track" style={{ width: 80, marginTop: 4 }}>
                                          <div className="td-progress-fill" style={{ width: `${st.accuracyPct}%` }} />
                                        </div>
                                      </td>
                                      <td style={{ fontWeight: 700 }}>{st.totalScore}</td>
                                      <td>{st.modulesMastered} / {st.assignedCount}</td>
                                      <td>{st.totalAttempts}</td>
                                      <td>
                                        <button
                                          type="button"
                                          className="td-btn"
                                          style={{ padding: '5px 10px', fontSize: '0.8rem' }}
                                          onClick={() => setSelectedStudentDetail(st)}
                                        >
                                          <Eye size={14} /> Details
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}

              {/* TAB 2: ASSIGNED MODULES */}
              {activeTab === 'modules' && (
                <div className="td-panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                    <div>
                      <h3 style={{ margin: 0 }}>Assign Modules to {selectedClassroom.name}</h3>
                      <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--clr-text-soft)' }}>
                        Select the math modules students in this class should complete and set target scores.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="td-btn td-btn-primary"
                      disabled={savingModules}
                      onClick={handleSaveModules}
                    >
                      <Save size={15} /> {savingModules ? 'Saving...' : `Save (${draftModules.length} selected)`}
                    </button>
                  </div>

                  <div style={{ marginBottom: 16 }}>
                    <input
                      type="text"
                      className="td-input"
                      placeholder="Search modules (e.g., Addition, Fractions, Angles)..."
                      value={moduleSearch}
                      onChange={e => setModuleSearch(e.target.value)}
                    />
                  </div>

                  <div className="td-module-picker-grid">
                    {filteredModules.map(mod => {
                      const picked = draftModules.find(m => m.moduleKey === mod.key);
                      return (
                        <div
                          key={mod.key}
                          className={`td-module-pick-card ${picked ? 'selected' : ''}`}
                          onClick={() => toggleDraftModule(mod)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: '0.94rem' }}>{mod.name}</strong>
                            <input
                              type="checkbox"
                              checked={!!picked}
                              onChange={() => {}}
                              style={{ width: 16, height: 16, accentColor: 'var(--clr-accent, #e8864a)' }}
                            />
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--clr-text-soft)' }}>{mod.subtitle}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--clr-accent, #e8864a)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            {CATEGORY_LABELS[mod.category] || mod.category}
                          </div>
                          {picked && (
                            <div
                              style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}
                              onClick={e => e.stopPropagation()}
                            >
                              <span style={{ color: 'var(--clr-text-soft)' }}>Target Score:</span>
                              <input
                                type="number"
                                min={10}
                                max={1000}
                                step={10}
                                value={picked.targetScore}
                                onChange={e => updateDraftTargetScore(mod.key, e.target.value)}
                                className="td-input"
                                style={{ width: 76, padding: '4px 8px', fontSize: '0.82rem' }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: STUDENTS */}
              {activeTab === 'students' && (
                <div className="td-panel">
                  <h3>Manage Enrolled Students</h3>
                  <div style={{
                    padding: 14, borderRadius: 12, marginBottom: 18,
                    background: 'var(--clr-accent-soft, rgba(232, 134, 74, 0.14))', border: '1px solid rgba(232, 134, 74, 0.35)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10,
                  }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>Share Class Join Code</div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--clr-text-soft)' }}>
                        Students can join this class themselves from "My Classrooms" using code <strong>{selectedClassroom.joinCode}</strong>.
                      </div>
                    </div>
                    <button type="button" className="td-btn" onClick={() => handleCopyCode(selectedClassroom.joinCode)}>
                      {copiedCode === selectedClassroom.joinCode ? <Check size={15} /> : <Copy size={15} />}
                      {copiedCode === selectedClassroom.joinCode ? 'Copied!' : 'Copy Code'}
                    </button>
                  </div>

                  {/* Direct add by username */}
                  <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      className="td-input"
                      placeholder="Add student by username (e.g., aarav)..."
                      value={addUsername}
                      onChange={e => setAddUsername(e.target.value)}
                      style={{ flex: 1, minWidth: 220 }}
                    />
                    <button type="button" className="td-btn td-btn-primary" onClick={() => handleAddStudent()}>
                      <UserPlus size={16} /> Enroll Student
                    </button>
                  </div>

                  {/* Search directory */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: 8, color: 'var(--clr-text-soft)' }}>
                      Quick-Add from Registered Students
                    </div>
                    <input
                      type="text"
                      className="td-input"
                      placeholder="Search registered students..."
                      value={studentSearch}
                      onChange={e => setStudentSearch(e.target.value)}
                      style={{ marginBottom: 10 }}
                    />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {searchResults.map(st => {
                        const already = (selectedClassroom.studentUsernames || []).includes(st.username);
                        return (
                          <button
                            key={st.username}
                            type="button"
                            className="td-btn"
                            disabled={already}
                            onClick={() => handleAddStudent(st.username)}
                            style={{ fontSize: '0.82rem', padding: '6px 12px' }}
                          >
                            {already ? <Check size={13} /> : <Plus size={13} />}
                            {st.displayName} (@{st.username})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Currently enrolled */}
                  <h4 style={{ marginBottom: 10 }}>Enrolled ({(selectedClassroom.studentUsernames || []).length})</h4>
                  {(selectedClassroom.studentUsernames || []).length === 0 ? (
                    <p style={{ color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>No students enrolled yet.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {(analytics?.students || selectedClassroom.studentUsernames.map(u => ({ username: u, displayName: u, gradeLevel: '' }))).map(st => (
                        <div
                          key={st.username}
                          style={{
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                            padding: '10px 14px', borderRadius: 10,
                            border: '1px solid var(--clr-border, rgba(255,255,255,0.1))',
                          }}
                        >
                          <div>
                            <strong>{st.displayName || st.username}</strong>{' '}
                            <span style={{ color: 'var(--clr-text-soft)', fontSize: '0.85rem' }}>@{st.username}</span>
                          </div>
                          <button
                            type="button"
                            className="td-btn td-btn-danger"
                            style={{ padding: '5px 10px', fontSize: '0.8rem' }}
                            onClick={() => handleRemoveStudent(st.username)}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Create Classroom Modal */}
      {showCreate && (
        <div className="td-modal-backdrop" onClick={() => setShowCreate(false)}>
          <form className="td-modal" onClick={e => e.stopPropagation()} onSubmit={handleCreateClassroom}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0 }}>Create New Classroom</h2>
              <button type="button" onClick={() => setShowCreate(false)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <div style={{ fontSize: '0.85rem', marginBottom: 5, fontWeight: 600 }}>Classroom Name</div>
              <input
                type="text"
                className="td-input"
                placeholder="e.g., Class 2B — Morning Batch"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                required
                autoFocus
              />
            </label>
            <label style={{ display: 'block', marginBottom: 12 }}>
              <div style={{ fontSize: '0.85rem', marginBottom: 5, fontWeight: 600 }}>Grade / Class Level</div>
              <select className="td-input" value={newGrade} onChange={e => setNewGrade(e.target.value)}>
                <option value="Class 1">Class 1</option>
                <option value="Class 2">Class 2</option>
                <option value="Class 3">Class 3</option>
                <option value="Class 4">Class 4</option>
                <option value="Class 5">Class 5</option>
                <option value="Mixed">Mixed</option>
              </select>
            </label>
            <label style={{ display: 'block', marginBottom: 16 }}>
              <div style={{ fontSize: '0.85rem', marginBottom: 5, fontWeight: 600 }}>Description (optional)</div>
              <input
                type="text"
                className="td-input"
                placeholder="Focus topics or batch notes..."
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="td-btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="td-btn td-btn-primary" disabled={creating}>
                {creating ? 'Creating...' : 'Create Classroom'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student Detail Modal */}
      {selectedStudentDetail && (
        <div className="td-modal-backdrop" onClick={() => setSelectedStudentDetail(null)}>
          <div className="td-modal" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ margin: 0 }}>{selectedStudentDetail.displayName}</h2>
                <div style={{ fontSize: '0.85rem', color: 'var(--clr-text-soft)' }}>
                  @{selectedStudentDetail.username} · {selectedStudentDetail.gradeLevel}
                </div>
              </div>
              <button type="button" onClick={() => setSelectedStudentDetail(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div className="td-kpi-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 18 }}>
              <div className="td-kpi-card" style={{ padding: 12 }}>
                <div className="td-kpi-label">Accuracy</div>
                <div className="td-kpi-value" style={{ fontSize: '1.3rem' }}>{selectedStudentDetail.accuracyPct}%</div>
              </div>
              <div className="td-kpi-card" style={{ padding: 12 }}>
                <div className="td-kpi-label">Total Score</div>
                <div className="td-kpi-value" style={{ fontSize: '1.3rem' }}>{selectedStudentDetail.totalScore}</div>
              </div>
              <div className="td-kpi-card" style={{ padding: 12 }}>
                <div className="td-kpi-label">Attempts</div>
                <div className="td-kpi-value" style={{ fontSize: '1.3rem' }}>{selectedStudentDetail.totalAttempts}</div>
              </div>
            </div>

            <h4 style={{ margin: '0 0 10px' }}>Assigned Module Breakdown</h4>
            {(selectedStudentDetail.moduleProgress || []).length === 0 ? (
              <p style={{ color: 'var(--clr-text-soft)', fontSize: '0.9rem' }}>No modules assigned to this class yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedStudentDetail.moduleProgress.map(mp => {
                  const pct = Math.min(100, Math.round((mp.score / (mp.targetScore || 100)) * 100));
                  return (
                    <div key={mp.moduleKey} className="td-module-stat-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{mp.title}</strong>
                        <span className={`td-badge ${
                          mp.status === 'mastered' ? 'td-badge-star'
                            : mp.status === 'in-progress' ? 'td-badge-on-track'
                            : 'td-badge-inactive'
                        }`}>
                          {mp.status === 'mastered' ? 'Mastered' : mp.status === 'in-progress' ? 'In Progress' : 'Not Started'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                        Score: {mp.score} / {mp.targetScore} · Accuracy: {mp.accuracyPct}% ({mp.correctCount}/{mp.attempts} correct) · Level: {mp.difficulty}
                      </div>
                      <div className="td-progress-track">
                        <div className="td-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
