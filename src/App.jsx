import { useState, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { calculateSM2, parseCardsInput } from './utils';
import { extractTextFromPDF } from './pdfHelper';
import { StudyView, QuizView } from './StudyViews';
import { LeaderboardView } from './LeaderboardView';
import { Plus, BookOpen, Brain, Trophy, Upload, ArrowLeft, Trash2, QrCode, Download, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

export default function App() {
  const [view, setView] = useState('home');
  const [activeDeck, setActiveDeck] = useState(null);
  const [selectedSubject, setSelectedSubject] = useState('All');

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [rawInput, setRawInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const fileRef = useRef(null);

  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').reverse().toArray(), []) || [];
  const scores = useLiveQuery(() => db.scores.toArray(), []) || [];
  const activeCards = useLiveQuery(
    () => (activeDeck ? db.cards.where('deckId').equals(activeDeck.id).toArray() : []),
    [activeDeck]
  ) || [];

  const subjects = useMemo(() => ['All', ...new Set(decks.map((d) => d.subject))], [decks]);
  const filteredDecks = selectedSubject === 'All' ? decks : decks.filter((d) => d.subject === selectedSubject);

  async function addXP(subj, points) {
    const existing = await db.scores.where('subject').equals(subj).first();
    if (existing) {
      await db.scores.update(existing.id, {
        xp: existing.xp + points,
        quizzesTaken: existing.quizzesTaken + 1,
        updatedAt: Date.now(),
      });
    } else {
      await db.scores.add({ subject: subj, xp: points, quizzesTaken: 1, updatedAt: Date.now() });
    }
  }

  async function handleCreateDeck(e) {
    e.preventDefault();
    setErrorMsg('');
    try {
      const parsed = parseCardsInput(rawInput);
      if (!title.trim() || !subject.trim()) return setErrorMsg('Enter a deck title and subject.');
      if (parsed.length === 0) return setErrorMsg('Add at least 1 valid card (Question | Answer, CSV, or JSON).');

      const deckId = await db.decks.add({
        title: title.trim(),
        subject: subject.trim(),
        createdAt: Date.now(),
      });

      await db.cards.bulkAdd(
        parsed.map((c) => ({
          deckId,
          question: c.question,
          answer: c.answer,
          explanation: c.explanation || "",
          type: c.type || "",
          nextReview: Date.now(),
          interval: 0,
          repetition: 0,
          easeFactor: 2.5,
        }))
      );

      setTitle('');
      setSubject('');
      setRawInput('');
      setView('home');
    } catch {
      setErrorMsg('Invalid JSON or text format. Check your syntax and try again.');
    }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');

    if (file.name.toLowerCase().endsWith(".pdf")) {
      setLoadingPdf(true);
      setRawInput("");
      try {
        const text = await extractTextFromPDF(file);
        const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
        const cards = [];
        let curTerm = "", curDef = "";
        const flush = () => {
          const firstDot = curDef.indexOf(".", 45);
          if (firstDot > 45 && curDef.length > 160) {
            curDef = curDef.slice(0, firstDot + 1);
          }
          if (curTerm && curDef.length >= 12 && !/[{};"]/.test(curTerm + curDef)) {
            cards.push(`${curTerm} | ${curDef.replace(/\s+/g, " ").replace(/\s*(\d{2}\s+Handout\s+\d+|\*Property of STI|Page\s+\d+\s+of\s+\d+|[A-Z]{2,4}\d{4}).*$/i, "").trim()}`);
          }
          curTerm = ""; curDef = "";
        };
        for (const rawLine of lines) {
          if (/(\*Property of STI|\d{2}\s+Handout\s+\d+|Page\s+\d+\s+of\s+\d+|Table\s+\d+\.|^[A-Z]{2,4}\d{4}$)/i.test(rawLine)) continue;
          const clean = rawLine.replace(/^([0-9]+\.|[a-z]\.|[•●▪➢o○-])\s+/i, "");
          const match = clean.match(/^([A-Za-z0-9()\s/-]{3,65})\s+[–—-]\s+(.+)$/);
          if (match && !/[{};"]/.test(match[1]) && !/^(PRINT|CAST|SELECT|INSERT|UPDATE|DELETE|DECLARE|SET|BEGIN|END|IF|ELSE|WHILE|EXEC)$/i.test(match[1].trim())) {
            flush();
            curTerm = match[1].trim();
            curDef = match[2].trim();
          } else if (curTerm && !/^([A-Z]\.|[0-9]+\.|[a-z]\.|[•●▪➢]|ID\s+Name|NoSQL\b)/i.test(rawLine) && !/[{};"]/.test(clean) && curDef.length < 600) {
            curDef += " " + clean;
          } else {
            flush();
          }
        }
        flush();
        setRawInput(cards.join("\n") || text);
        if (!cards.length) setErrorMsg("PDF extracted! Add \" | \" between each term and definition.");
      } catch {
        setErrorMsg("Could not read this PDF. Make sure it has selectable text.");
      } finally {
        setLoadingPdf(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => setRawInput(String(event.target?.result || ''));
    reader.readAsText(file);
  }

  async function handleExportDeck(deck) {
    const cards = await db.cards.where("deckId").equals(deck.id).toArray();
    const payload = cards.map(({ question, answer, explanation, type }) => ({ question, answer, explanation, type }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${deck.subject}_${deck.title}.json`.replace(/[^a-z0-9._-]/gi, "_");
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteDeck(id, title) {
    if (!window.confirm(`Delete "${title}" and all its cards? This cannot be undone.`)) return;
    await db.cards.where('deckId').equals(id).delete();
    await db.decks.delete(id);
  }

  async function handleRateCard(card, quality, subj, earned) {
    await db.cards.update(card.id, calculateSM2(card, quality));
    await addXP(subj, earned);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 max-w-md mx-auto">
      <header className="flex items-center justify-between mb-6 pt-2">
        <div className="flex items-center gap-2">
            <button
              onClick={() => setShowQR(true)}
              title="Share App QR"
              className="flex items-center justify-center bg-slate-900 border border-slate-800 hover:border-indigo-500 text-slate-300 p-2 rounded-xl"
            >
              <QrCode className="w-4 h-4" />
            </button>
          <Brain className="text-indigo-400 w-7 h-7" />
          <h1 className="text-xl font-bold tracking-tight">OfflineReview</h1>
        </div>
        {view === 'home' ? (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setView('leaderboard')}
              className="flex items-center gap-1 bg-slate-900 border border-slate-800 hover:border-amber-500/50 text-amber-400 px-3 py-2 rounded-xl text-sm font-semibold"
            >
              <Trophy className="w-4 h-4" /> Rankings
            </button>
            <button
              onClick={() => setView('create')}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 px-3 py-2 rounded-xl text-sm font-semibold"
            >
              <Plus className="w-4 h-4" /> New
            </button>
          </div>
        ) : (
          <button
            onClick={() => setView('home')}
            className="flex items-center gap-1 text-slate-400 hover:text-white text-sm"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
        )}
      </header>

      {showQR && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-xs w-full text-center space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">Share OfflineReview</span>
              <button onClick={() => setShowQR(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="bg-white p-4 rounded-2xl inline-block mx-auto">
              <QRCodeSVG value="https://offline-review.vercel.app" size={180} />
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Scan with your phone camera to open in Chrome/Safari, then tap <strong>Add to Home Screen</strong> to use 100% offline!
            </p>
          </div>
        </div>
      )}

      {view === 'home' && (
        <>
          {scores.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 mb-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase mb-2">
                <Trophy className="w-4 h-4" /> Local Subject XP
              </div>
              <div className="flex flex-wrap gap-2">
                {scores.map((s) => (
                  <span key={s.id} className="bg-slate-800 text-xs px-2.5 py-1 rounded-lg">
                    {s.subject}: <strong className="text-indigo-400">{s.xp} XP</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2 overflow-x-auto pb-2 mb-4">
            {subjects.map((subj) => (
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

          {filteredDecks.length === 0 ? (
            <div className="text-center py-16 bg-slate-900/50 rounded-2xl border border-dashed border-slate-800">
              <p className="text-slate-400 text-sm mb-3">No decks yet. Create one to study offline!</p>
              <button onClick={() => setView('create')} className="text-indigo-400 text-sm font-semibold">
                + Create your first deck
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDecks.map((deck) => (
                <div key={deck.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
                        {deck.subject}
                      </span>
                      <h2 className="text-base font-bold">{deck.title}</h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleExportDeck(deck)} title="Export Deck JSON" className="text-slate-500 hover:text-indigo-400">
                        <Download className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDeleteDeck(deck.id, deck.title)} title="Delete Deck" className="text-slate-600 hover:text-rose-400">
                      <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => { setActiveDeck(deck); setView('study'); }}
                      className="flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 py-2 rounded-xl text-xs font-semibold"
                    >
                      <BookOpen className="w-4 h-4 text-indigo-400" /> Flashcards
                    </button>
                    <button
                      onClick={() => { setActiveDeck(deck); setView('quiz'); }}
                      className="flex items-center justify-center gap-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 py-2 rounded-xl text-xs font-semibold"
                    >
                      <Brain className="w-4 h-4" /> Quiz Mode
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {view === 'create' && (
        <form onSubmit={handleCreateDeck} className="space-y-4">
          <h2 className="text-lg font-bold">Create or Import Deck</h2>
          {errorMsg && <p className="text-amber-300 text-xs bg-amber-950/60 border border-amber-800 p-3 rounded-xl">{errorMsg}</p>}
          <input
            type="text"
            placeholder="Subject / Category (e.g., Data Structures, Biology)"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-sm"
          />
          <input
            type="text"
            placeholder="Deck Title (e.g., Midterm Chapter 1)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-sm"
          />
          <input ref={fileRef} type="file" accept=".pdf,.csv,.txt,.json" onChange={handleFileUpload} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 bg-slate-900 border border-dashed border-slate-700 hover:border-indigo-500 rounded-xl p-3 text-xs text-slate-300"
          >
            <Upload className="w-4 h-4 text-indigo-400" />
            <span>{loadingPdf ? 'Extracting PDF text...' : 'Upload .PDF, .CSV, .TXT, or .JSON file'}</span>
          </button>
          <textarea
            rows={7}
            placeholder={'Paste notes in any format:\n1) Question | Answer\n2) CSV: Question, Answer\n3) AI JSON: [{"question":"...","answer":"..."}]'}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono"
          />
          <button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-500 py-3 rounded-xl font-semibold text-sm">
            Save Deck Offline
          </button>
        </form>
      )}

      {view === 'study' && activeDeck && (
        <StudyView
          cards={activeCards}
          subject={activeDeck.subject}
          onRate={handleRateCard}
          onFinish={() => setView('home')}
        />
      )}

      {view === 'leaderboard' && <LeaderboardView localScores={scores} />}

      {view === 'quiz' && activeDeck && (
        <QuizView
          cards={activeCards}
          subject={activeDeck.subject}
          onCorrect={addXP}
          onFinish={() => setView('home')}
        />
      )}
    </div>
  );
}
