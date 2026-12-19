import { useState, useMemo, useEffect } from 'react';
import { CheckCircle, XCircle, RotateCcw, Trophy, ArrowLeftRight, ArrowLeft, ArrowRight, Clock, AlertTriangle, Code2 } from 'lucide-react';
import { buildQuestionItem, isCodeSnippet } from './utils';

function ContentBlock({ text, label }) {
  const codeMode = isCodeSnippet(text);
  return (
    <div className="w-full text-left">
      {label && (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-2">
          {codeMode && <Code2 className="w-3.5 h-3.5" />}
          {label}
        </span>
      )}
      {codeMode ? (
        <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs font-mono text-emerald-300 overflow-x-auto whitespace-pre leading-relaxed">
          <code>{text}</code>
        </pre>
      ) : (
        <p className="text-base font-medium leading-relaxed text-slate-100 whitespace-pre-line break-words">
          {text}
        </p>
      )}
    </div>
  );
}

export function StudyView({ cards, subject, onRate, onFinish }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [xp, setXp] = useState(0);
  const [reverse, setReverse] = useState(true);

  useEffect(() => {
    setIndex(0);
    setFlipped(false);
  }, [cards]);

  const current = cards[index];
  if (!current) return null;

  const frontText = reverse ? current.answer : current.question;
  const backText = reverse ? current.question : current.answer;
  const progress = Math.round(((index + 1) / cards.length) * 100);

  async function handleRate(quality) {
    const earned = quality >= 3 ? 10 : 2;
    setXp((prev) => prev + earned);
    await onRate(current, quality, subject, earned);
    if (index + 1 < cards.length) {
      setIndex(index + 1);
      setFlipped(false);
    } else {
      onFinish();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Card {index + 1} of {cards.length}</span>
        <button
          onClick={() => { setReverse(!reverse); setFlipped(false); }}
          className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 hover:border-indigo-500 px-2.5 py-1 rounded-lg text-indigo-300 font-medium"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          {reverse ? 'Def → Term' : 'Term → Def'}
        </button>
        <span className="text-amber-400 font-semibold">+{xp} XP</span>
      </div>

      <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
        <div className="bg-indigo-500 h-full transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>

      <div
        onClick={() => setFlipped(!flipped)}
        className="min-h-64 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-3xl p-6 flex flex-col justify-center cursor-pointer select-none"
      >
        <ContentBlock
          text={flipped ? backText : frontText}
          label={flipped ? (reverse ? 'Term' : 'Definition') : (reverse ? 'Definition (Tap to flip)' : 'Term (Tap to flip)')}
        />
      </div>

      {flipped && (
        <div className="grid grid-cols-4 gap-2">
          <button onClick={() => handleRate(0)} className="bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 py-3 rounded-xl text-xs font-bold">Again</button>
          <button onClick={() => handleRate(3)} className="bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 py-3 rounded-xl text-xs font-bold">Hard</button>
          <button onClick={() => handleRate(4)} className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 py-3 rounded-xl text-xs font-bold">Good</button>
          <button onClick={() => handleRate(5)} className="bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 py-3 rounded-xl text-xs font-bold">Easy</button>
        </div>
      )}
    </div>
  );
}

export function QuizView({ cards, subject, onCorrect, onFinish }) {
  const [activePool, setActivePool] = useState(cards);
  const [index, setIndex] = useState(0);
  const [answersMap, setAnswersMap] = useState({});
  const [typedInput, setTypedInput] = useState('');
  const [xp, setXp] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [modePref, setModePref] = useState('term');
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const letters = ['A', 'B', 'C', 'D'];

  useEffect(() => {
    setActivePool(cards);
    setIndex(0);
    setAnswersMap({});
    setTypedInput('');
    setShowResults(false);
    setSecondsElapsed(0);
  }, [cards]);

  useEffect(() => {
    if (showResults) return;
    const timer = setInterval(() => setSecondsElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [showResults]);

  const generatedItems = useMemo(
    () => activePool.map((c) => buildQuestionItem(c, cards, modePref)).filter(Boolean),
    [activePool, cards, modePref]
  );

  const current = generatedItems[index];
  const currentRecord = current ? answersMap[index] : null;
  const isAnswered = Boolean(currentRecord);

  async function submitAnswer(userChoice) {
    if (!current || isAnswered) return;
    const normalizedUser = String(userChoice || '').trim();
    const isCorrect = normalizedUser.toLowerCase() === current.correctAnswer.toLowerCase();

    setAnswersMap((prev) => ({
      ...prev,
      [index]: { choice: normalizedUser, isCorrect, item: current },
    }));

    if (isCorrect) {
      setXp((prev) => prev + 15);
      await onCorrect(subject, 15);
    }
  }

  function startSubset(pool) {
    setActivePool(pool);
    setIndex(0);
    setAnswersMap({});
    setTypedInput('');
    setShowResults(false);
    setSecondsElapsed(0);
  }

  const formatTime = (sec) => `${Math.floor(sec / 60)}m ${sec % 60}s`;

  if (showResults) {
    const records = Object.values(answersMap);
    const correctCount = records.filter((r) => r.isCorrect).length;
    const incorrectRecords = records.filter((r) => !r.isCorrect);
    const accuracy = generatedItems.length ? Math.round((correctCount / generatedItems.length) * 100) : 0;

    return (
      <div className="space-y-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <div>
            <h2 className="text-xl font-bold">Review Summary</h2>
            <p className="text-xs text-slate-400 flex items-center justify-center gap-1 mt-1">
              <Clock className="w-3.5 h-3.5" /> Time Spent: {formatTime(secondsElapsed)}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-slate-800/80 p-3 rounded-2xl">
              <div className="text-lg font-bold text-indigo-400">{accuracy}%</div>
              <div className="text-[11px] text-slate-400">Score</div>
            </div>
            <div className="bg-slate-800/80 p-3 rounded-2xl">
              <div className="text-lg font-bold text-emerald-400">{correctCount}</div>
              <div className="text-[11px] text-slate-400">Correct</div>
            </div>
            <div className="bg-slate-800/80 p-3 rounded-2xl">
              <div className="text-lg font-bold text-rose-400">{incorrectRecords.length}</div>
              <div className="text-[11px] text-slate-400">Incorrect</div>
            </div>
            <div className="bg-slate-800/80 p-3 rounded-2xl">
              <div className="text-lg font-bold text-amber-400">+{xp}</div>
              <div className="text-[11px] text-slate-400">XP Earned</div>
            </div>
          </div>
        </div>

        {incorrectRecords.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Needs Improvement ({incorrectRecords.length})
            </h3>
            <div className="max-h-56 overflow-y-auto space-y-2">
              {incorrectRecords.map((rec, i) => (
                <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
                  <p className="font-semibold text-slate-200">{rec.item.prompt}</p>
                  <p className="text-rose-400">Your answer: {rec.choice || '(Blank)'}</p>
                  <p className="text-emerald-400">Correct answer: {rec.item.correctAnswer}</p>
                </div>
              ))}
            </div>
            <button
              onClick={() => startSubset(incorrectRecords.map((r) => activePool.find((c) => c.id === r.item.id) || r.item))}
              className="w-full flex items-center justify-center gap-2 bg-amber-600 hover:bg-amber-500 py-3 rounded-xl font-semibold text-sm text-white"
            >
              <RotateCcw className="w-4 h-4" /> Review Incorrect Answers ({incorrectRecords.length})
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => startSubset(cards)}
            className="bg-slate-800 hover:bg-slate-700 py-3 rounded-xl font-semibold text-sm"
          >
            Retry Review
          </button>
          <button
            onClick={onFinish}
            className="bg-indigo-600 hover:bg-indigo-500 py-3 rounded-xl font-semibold text-sm"
          >
            Back to Decks
          </button>
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm text-slate-300">No valid questions could be generated from this deck.</p>
        <button onClick={onFinish} className="bg-indigo-600 px-4 py-2 rounded-xl text-xs font-semibold">
          Back to Decks
        </button>
      </div>
    );
  }

  const progress = Math.round(((index + 1) / generatedItems.length) * 100);
  const typeBadges = {
    term: 'Identify the Term',
    definition: 'Identify the Definition',
    mcq: 'Multiple Choice',
    true_false: 'True or False',
    fill_blank: 'Fill in the Blank',
    code: 'Code Identification',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Question {index + 1} of {generatedItems.length}</span>
        {Object.keys(answersMap).length === 0 && (
          <button
            onClick={() => setModePref(modePref === 'term' ? 'definition' : 'term')}
            className="flex items-center gap-1 bg-slate-900 border border-slate-800 hover:border-indigo-500 px-2.5 py-1 rounded-lg text-indigo-300"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            {modePref === 'term' ? 'Def → Term' : 'Term → Def'}
          </button>
        )}
        <span className="text-amber-400 font-semibold">+{xp} XP</span>
      </div>

      <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
        <div className="bg-indigo-500 h-full transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <ContentBlock text={current.prompt} label={typeBadges[current.effectiveType] || 'Review Question'} />
      </div>

      {current.effectiveType === 'fill_blank' ? (
        <div className="space-y-2">
          <input
            type="text"
            disabled={isAnswered}
            value={isAnswered ? currentRecord.choice : typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder="Type the missing word or phrase..."
            className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3.5 text-sm"
          />
          {!isAnswered && (
            <button
              onClick={() => submitAnswer(typedInput)}
              disabled={!typedInput.trim()}
              className="w-full bg-indigo-600 disabled:opacity-40 py-3 rounded-xl font-semibold text-sm"
            >
              Submit Answer
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {current.options.map((opt, idx) => {
            const isCorrectOpt = opt === current.correctAnswer;
            const isChosen = currentRecord?.choice === opt;
            let style = 'bg-slate-900 border-slate-800 hover:border-indigo-500';
            if (isAnswered) {
              if (isCorrectOpt) style = 'bg-emerald-950/80 border-emerald-500 text-emerald-200';
              else if (isChosen) style = 'bg-rose-950/80 border-rose-500 text-rose-200';
              else style = 'bg-slate-900/50 border-slate-800/60 text-slate-500';
            }
            return (
              <button
                key={idx}
                disabled={isAnswered}
                onClick={() => submitAnswer(opt)}
                className={`w-full text-left p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 transition-colors ${style}`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-slate-800 text-indigo-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {letters[idx] || idx + 1}
                  </span>
                  <span className="break-words">{opt}</span>
                </div>
                {isAnswered && isCorrectOpt && <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
                {isAnswered && isChosen && !isCorrectOpt && <XCircle className="w-4 h-4 text-rose-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {isAnswered && (
  <div className={"rounded-2xl p-4 border text-xs space-y-1.5 " + (currentRecord.isCorrect ? "bg-emerald-950/40 border-emerald-700 text-emerald-200" : "bg-rose-950/40 border-rose-700 text-rose-200")}>
    <p className="font-bold">
      {currentRecord.isCorrect ? "Correct! +15 XP" : "Incorrect — Correct Answer: " + current.correctAnswer}
    </p>
    <p className="opacity-90">{current.explanation}</p>
  </div>
)}
<div className="flex gap-2">
  {index > 0 && (
    <button onClick={() => { setIndex(index - 1); setTypedInput(""); }} className="flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-700 px-4 py-3 rounded-xl font-semibold text-sm">
      <ArrowLeft className="w-4 h-4" /> Prev
    </button>
  )}
  {isAnswered && (
    <button onClick={() => { setTypedInput(""); if (index + 1 < generatedItems.length) setIndex(index + 1); else setShowResults(true); }} className="flex-1 flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-500 py-3 rounded-xl font-semibold text-sm">
      {index + 1 < generatedItems.length ? <>Next Question <ArrowRight className="w-4 h-4" /></> : "See Summary"}
    </button>
  )}
</div>
</div>
);
}
