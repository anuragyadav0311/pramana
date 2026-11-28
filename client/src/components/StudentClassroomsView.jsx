import React, { useEffect, useState, useCallback } from 'react';
import { School, KeyRound, Play, CheckCircle2, Clock, Sparkles, ArrowLeft } from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL || '';

export default function StudentClassroomsView({ user, onSelectModule, onBack, compact = false }) {
  const [classrooms, setClassrooms] = useState([]);
  const [activeClassId, setActiveClassId] = useState(null);
  const [joinCode, setJoinCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchClassrooms = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/classrooms`);
      if (!res.ok) return;
      const data = await res.json();
      const list = data.classrooms || [];
      setClassrooms(list);
      if (list.length > 0 && (!activeClassId || !list.some(c => c.id === activeClassId))) {
        setActiveClassId(list[0].id);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [user, activeClassId]);

  useEffect(() => {
    fetchClassrooms();
  }, [fetchClassrooms]);

  const handleJoin = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setJoining(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch(`${API}/api/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joinCode: code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join classroom');
      setJoinCode('');
      setSuccess(`Joined "${data.classroom.name}"!`);
      await fetchClassrooms();
      setActiveClassId(data.classroom.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setJoining(false);
    }
  };

  if (!user) return null;

  const activeClass = classrooms.find(c => c.id === activeClassId) || classrooms[0] || null;

  return (
    <section
      style={{
        margin: compact ? '0 0 24px' : '56px auto 48px',
        maxWidth: compact ? '100%' : 1080,
        padding: compact ? '18px 20px' : '24px',
        borderRadius: 16,
        background: 'var(--clr-card, rgba(255,255,255,0.04))',
        border: '1px solid var(--clr-border, rgba(255,255,255,0.14))',
        color: 'var(--clr-text)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!compact && onBack && (
            <button
              type="button"
              onClick={onBack}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 12px', borderRadius: 8, cursor: 'pointer',
                background: 'transparent', border: '1px solid var(--clr-border, rgba(255,255,255,0.18))',
                color: 'var(--clr-text)', fontWeight: 600, fontSize: '0.85rem',
              }}
            >
              <ArrowLeft size={15} /> Back
            </button>
          )}
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: 'linear-gradient(135deg, var(--clr-accent, #e8864a), #d4703a)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
          }}>
            <School size={20} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: compact ? '1.1rem' : '1.35rem' }}>My Classrooms &amp; Assigned Modules</h2>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--clr-text-soft)' }}>
              Practice modules assigned by your teacher or join a new class with a code
            </p>
          </div>
        </div>

        {/* Join Class Form */}
        <form onSubmit={handleJoin} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <KeyRound size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--clr-text-soft)' }} />
            <input
              type="text"
              placeholder="Class code (e.g. PRAM2A)"
              value={joinCode}
              onChange={e => setJoinCode(e.target.value.toUpperCase())}
              maxLength={10}
              style={{
                padding: '7px 10px 7px 30px', borderRadius: 8, fontSize: '0.85rem',
                border: '1px solid var(--clr-border, rgba(255,255,255,0.2))',
                background: 'var(--clr-surface, rgba(0,0,0,0.2))',
                color: 'var(--clr-text)', width: 175,
              }}
            />
          </div>
          <button
            type="submit"
            disabled={joining || !joinCode.trim()}
            style={{
              padding: '7px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
              background: 'var(--clr-accent, #e8864a)', color: '#fff', fontWeight: 700, fontSize: '0.85rem',
              opacity: joining || !joinCode.trim() ? 0.6 : 1,
            }}
          >
            {joining ? 'Joining...' : 'Join Class'}
          </button>
        </form>
      </div>

      {error && <div style={{ color: '#f87171', fontSize: '0.85rem', marginBottom: 10 }}>{error}</div>}
      {success && <div style={{ color: '#34d399', fontSize: '0.85rem', marginBottom: 10 }}>{success}</div>}

      {loading && classrooms.length === 0 ? (
        <p style={{ fontSize: '0.88rem', color: 'var(--clr-text-soft)', margin: 0 }}>Loading classrooms...</p>
      ) : classrooms.length === 0 ? (
        <div style={{ fontSize: '0.9rem', color: 'var(--clr-text-soft)', padding: '10px 0' }}>
          You haven&apos;t joined any classrooms yet. Enter a 6-character class code from your teacher above, or freely explore all puzzles below!
        </div>
      ) : (
        <>
          {/* Class Tabs */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            {classrooms.map(cls => {
              const isActive = activeClass && cls.id === activeClass.id;
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => setActiveClassId(cls.id)}
                  style={{
                    padding: '7px 14px', borderRadius: 999, cursor: 'pointer', fontSize: '0.86rem', fontWeight: 600,
                    border: isActive ? '1px solid var(--clr-accent, #e8864a)' : '1px solid var(--clr-border, rgba(255,255,255,0.16))',
                    background: isActive ? 'var(--clr-accent-soft, rgba(232, 134, 74, 0.18))' : 'transparent',
                    color: isActive ? 'var(--clr-accent, #e8864a)' : 'var(--clr-text)',
                  }}
                >
                  {cls.name} ({cls.gradeLevel})
                </button>
              );
            })}
          </div>

          {activeClass && (
            <div>
              <div style={{ fontSize: '0.82rem', color: 'var(--clr-text-soft)', marginBottom: 12 }}>
                Teacher: <strong>{activeClass.teacherName || activeClass.teacherUsername}</strong>
                {activeClass.description ? ` · ${activeClass.description}` : ''}
              </div>

              {(activeClass.assignedModules || []).length === 0 ? (
                <p style={{ fontSize: '0.88rem', color: 'var(--clr-text-soft)', margin: 0 }}>
                  No specific modules assigned yet for this class.
                </p>
              ) : (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                  gap: 12,
                }}>
                  {activeClass.assignedModules.map(mod => {
                    const pct = Math.min(100, Math.round(((mod.score || 0) / (mod.targetScore || 100)) * 100));
                    const isMastered = mod.status === 'mastered';
                    return (
                      <div
                        key={mod.moduleKey}
                        style={{
                          padding: 14, borderRadius: 12,
                          border: isMastered ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid var(--clr-border, rgba(255,255,255,0.12))',
                          background: 'rgba(255,255,255,0.03)',
                          display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: '0.96rem' }}>{mod.title}</strong>
                            {isMastered ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: '#34d399', fontWeight: 700 }}>
                                <CheckCircle2 size={14} /> Mastered
                              </span>
                            ) : mod.status === 'in-progress' ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: '#a5b4fc', fontWeight: 700 }}>
                                <Clock size={14} /> In Progress
                              </span>
                            ) : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--clr-text-soft)' }}>
                                <Sparkles size={13} /> New
                              </span>
                            )}
                          </div>

                          <div style={{ fontSize: '0.8rem', color: 'var(--clr-text-soft)', marginTop: 4 }}>
                            Score: {mod.score || 0} / {mod.targetScore || 100}
                            {mod.attempts > 0 ? ` · ${mod.accuracyPct}% accuracy` : ''}
                          </div>

                          <div style={{ height: 6, borderRadius: 999, background: 'rgba(148,163,184,0.2)', marginTop: 8, overflow: 'hidden' }}>
                            <div style={{
                              height: '100%', borderRadius: 999, width: `${pct}%`,
                              background: isMastered ? '#10b981' : 'linear-gradient(90deg, #6366f1, #10b981)',
                            }} />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectModule(mod.moduleKey)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                            padding: '8px 12px', borderRadius: 8, border: 'none', cursor: 'pointer',
                            background: isMastered ? 'rgba(16,185,129,0.18)' : 'var(--clr-accent, #6366f1)',
                            color: isMastered ? '#34d399' : '#fff', fontWeight: 700, fontSize: '0.85rem',
                          }}
                        >
                          <Play size={14} /> {isMastered ? 'Practice Again' : 'Start Module'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
