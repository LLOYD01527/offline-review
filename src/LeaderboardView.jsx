import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import { Trophy, RefreshCw, WifiOff, UserCheck, Medal } from 'lucide-react';

export function LeaderboardView({ localScores }) {
  const [studentName, setStudentName] = useState(() => localStorage.getItem('studentName') || '');
  const [nameInput, setNameInput] = useState(studentName);
  const [selectedSubject, setSelectedSubject] = useState(localScores[0]?.subject || 'All');
  const [rankings, setRankings] = useState([]);
  const [allSubjects, setAllSubjects] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  function saveName(e) {
    e.preventDefault();
    const clean = nameInput.trim();
    if (!clean) return;
    localStorage.setItem('studentName', clean);
    setStudentName(clean);
    setStatusMsg('Saved name: ' + clean);
    syncAndFetch(selectedSubject);
  }

  async function syncAndFetch(targetSubj = selectedSubject) {
    if (!supabase) {
      setStatusMsg('Add your Supabase URL and key in .env to enable cloud rankings.');
      return;
    }
    if (!navigator.onLine) {
      setStatusMsg('You are offline. Connect to Wi-Fi or data to sync rankings.');
      return;
    }

    setSyncing(true);
    setStatusMsg('');
    try {
      if (studentName && localScores.length > 0) {
        const rows = localScores.map((s) => ({
          student_name: studentName,
          subject: s.subject.trim(),
          xp: s.xp,
          updated_at: new Date().toISOString(),
        }));
        const { error: upsertErr } = await supabase
          .from('leaderboard')
          .upsert(rows, { onConflict: 'student_name,subject' });
        if (upsertErr) throw upsertErr;
      }

      const { data: subjRows } = await supabase.from('leaderboard').select('subject');
      const mergedSubjs = [
        ...new Set([
          ...localScores.map((s) => s.subject),
          ...(subjRows || []).map((r) => r.subject),
        ]),
      ];
      setAllSubjects(mergedSubjs);

      const activeSubj = mergedSubjs.includes(targetSubj) ? targetSubj : mergedSubjs[0] || '';
      if (activeSubj && activeSubj !== selectedSubject) setSelectedSubject(activeSubj);

      if (activeSubj) {
        const { data, error } = await supabase
          .from('leaderboard')
          .select('*')
          .eq('subject', activeSubj)
          .order('xp', { ascending: false })
          .limit(25);
        if (error) throw error;
        setRankings(data || []);
      }
      setStatusMsg(studentName ? 'Synced with cloud leaderboard!' : 'Enter your name above to post your XP.');
    } catch (err) {
      setStatusMsg('Sync failed: ' + (err.message || 'Check your internet connection.'));
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    syncAndFetch(selectedSubject);
  }, [studentName, selectedSubject]);

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Trophy className="w-4 h-4" /> Subject Rankings
          </span>
          <button
            onClick={() => syncAndFetch(selectedSubject)}
            disabled={syncing}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1.5 rounded-xl text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Score'}
          </button>
        </div>

        <form onSubmit={saveName} className="flex gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Your Student Name / Nickname"
            className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs"
          />
          <button type="submit" className="bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-emerald-400" /> Save
          </button>
        </form>

        {statusMsg && (
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
            {!navigator.onLine && <WifiOff className="w-3.5 h-3.5 text-rose-400" />}
            {statusMsg}
          </p>
        )}
      </div>

      {allSubjects.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {allSubjects.map((subj) => (
            <button
              key={subj}
              onClick={() => setSelectedSubject(subj)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                selectedSubject === subj ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400'
              }`}
            >
              {subj}
            </button>
          ))}
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl divide-y divide-slate-800/80">
        {rankings.length === 0 ? (
          <p className="text-center text-xs text-slate-400 py-10">
            No rankings synced yet for this subject. Study offline and tap Sync Score!
          </p>
        ) : (
          rankings.map((row, idx) => {
            const isMe = studentName && row.student_name.toLowerCase() === studentName.toLowerCase();
            return (
              <div
                key={row.id}
                className={`flex items-center justify-between p-3.5 text-sm ${isMe ? 'bg-indigo-950/40' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <span className={`w-6 text-center font-bold text-xs ${idx < 3 ? 'text-amber-400' : 'text-slate-500'}`}>
                    {idx === 0 ? <Medal className="w-4 h-4 text-amber-400 inline" /> : `#${idx + 1}`}
                  </span>
                  <span className="font-semibold">
                    {row.student_name} {isMe && <span className="text-[10px] text-indigo-400">(You)</span>}
                  </span>
                </div>
                <span className="font-bold text-indigo-400 text-xs">{row.xp} XP</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
