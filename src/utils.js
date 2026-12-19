import Papa from 'papaparse';

export function calculateSM2(card, quality) {
  let { interval = 0, repetition = 0, easeFactor = 2.5 } = card;
  if (quality < 3) {
    repetition = 0;
    interval = 1;
  } else {
    if (repetition === 0) interval = 1;
    else if (repetition === 1) interval = 6;
    else interval = Math.round(interval * easeFactor);
    repetition += 1;
  }
  easeFactor = Math.max(1.3, easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  const nextReview = Date.now() + interval * 24 * 60 * 60 * 1000;
  return { interval, repetition, easeFactor, nextReview };
}

export function isCodeSnippet(text = "") {
  const sqlPairs = (text.match(/\b(SELECT|FROM|WHERE|INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM|CREATE TABLE|ALTER TABLE|BEGIN|END|ELSE IF|DECLARE|EXEC)\b/gi) || []).length;
  return sqlPairs >= 2 || /[{};]/.test(text);
}

export function detectCardType(card) {
  if (card.type && ['term', 'definition', 'mcq', 'true_false', 'fill_blank', 'code'].includes(card.type)) {
    return card.type;
  }
  if (isCodeSnippet(card.question) || isCodeSnippet(card.answer)) return 'code';
  if (/^(true|false)$/i.test(card.answer.trim())) return 'true_false';
  if (card.question.includes('____')) return 'fill_blank';
  return 'auto';
}

export function validateCard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const question = String(raw.question || '').trim();
  const answer = String(raw.answer || '').trim();
  if (!question || !answer || question.toLowerCase() === answer.toLowerCase()) return null;
  if (question.length < 2 || answer.length < 1) return null;

  const type = detectCardType({ ...raw, question, answer });
  const explanation = String(raw.explanation || '').trim() || `Key concept: "${question}". Review how it differs from closely related terms in this lesson.`;
  const choices = Array.isArray(raw.choices)
    ? [...new Set(raw.choices.map((c) => String(c).trim()).filter(Boolean))]
    : null;

  return { question, answer, type, explanation, choices };
}

export function parseCardsInput(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  let candidates = [];

  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) candidates = parsed;
  } else if (trimmed.includes('|')) {
    candidates = trimmed.split('\n').map((line) => {
      const parts = line.split('|').map((p) => p.trim());
      return {
        question: parts[0] || '',
        answer: parts[1] || '',
        explanation: parts[2] || '',
        type: parts[3] || '',
      };
    });
  } else {
    const csv = Papa.parse(trimmed, { skipEmptyLines: true });
    candidates = csv.data.map((row) => ({
      question: row[0] || '',
      answer: row[1] || '',
      explanation: row[2] || '',
      type: row[3] || '',
    }));
  }

  const seen = new Set();
  const valid = [];
  for (const item of candidates) {
    const clean = validateCard(item);
    if (!clean) continue;
    const key = `${clean.question.toLowerCase()}::${clean.answer.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      valid.push(clean);
    }
  }
  return valid;
}

function similarityScore(target, candidate, targetIdx, candidateIdx) {
  const tWords = new Set(target.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter((w) => w.length > 2));
  const cWords = new Set(candidate.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter((w) => w.length > 2));
  let score = 0;

  // Reward shared keywords (e.g., "Database" vs "Database Application" / "Database System")
  for (const w of tWords) {
    if (cWords.has(w)) score += 10;
  }
  // Reward similar formatting (both have acronyms in parentheses or similar length)
  if (/\([A-Z]+\)/.test(target) === /\([A-Z]+\)/.test(candidate)) score += 3;
  const lenDiff = Math.abs(target.length - candidate.length);
  if (lenDiff <= 15) score += 3;

  // Reward cards close together in the same section of the handout
  const distance = Math.abs(targetIdx - candidateIdx);
  if (distance > 0 && distance <= 5) score += 6 - distance;

  // Small jitter so repeated runs still vary slightly among top hard choices
  return score + Math.random() * 2.5;
}

export function buildQuestionItem(card, deckCards, modePreference = 'term') {
  const clean = validateCard(card);
  if (!clean) return null;

  const effectiveType =
    clean.type !== 'auto'
      ? clean.type
      : modePreference === 'term'
      ? 'term'
      : 'definition';

  if (effectiveType === 'true_false') {
    const isTrue = /^true$/i.test(clean.answer);
    return {
      ...clean,
      effectiveType: 'true_false',
      prompt: clean.question,
      correctAnswer: isTrue ? 'True' : 'False',
      options: ['True', 'False'],
      isCode: isCodeSnippet(clean.question),
    };
  }

  if (effectiveType === 'fill_blank') {
    const prompt = clean.question.includes('____')
      ? clean.question
      : `${clean.answer} — Complete the term: ${clean.question.replace(/\S+/, '____')}`;
    return {
      ...clean,
      effectiveType: 'fill_blank',
      prompt,
      correctAnswer: clean.question.includes('____') ? clean.answer : clean.question,
      options: [],
      isCode: isCodeSnippet(prompt),
    };
  }

  const isReverse = effectiveType === 'term';
  let prompt = isReverse ? clean.answer : clean.question;
  const correctAnswer = isReverse ? clean.question : clean.answer;
  const targetIsCode = isCodeSnippet(correctAnswer);

  // Mask the target term (and its base name/acronym) inside the definition prompt
  if (isReverse && clean.question.length >= 3) {
    const baseTerm = clean.question.replace(/\s*\([^)]*\)/g, '').trim();
    const acronymMatch = clean.question.match(/\(([A-Z0-9]{2,})\)/);
    const parts = [clean.question];
    if (baseTerm.length >= 4 && baseTerm.toLowerCase() !== clean.question.toLowerCase()) parts.push(baseTerm);
    if (acronymMatch) parts.push(acronymMatch[1]);

    const escaped = parts
      .sort((a, b) => b.length - a.length)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');
    prompt = prompt.replace(regex, '[___]');
  }

  if (clean.choices && clean.choices.length >= 2) {
    const pool = [...new Set([correctAnswer, ...clean.choices])].slice(0, 4);
    return {
      ...clean,
      effectiveType,
      prompt,
      correctAnswer,
      options: pool.sort(() => Math.random() - 0.5),
      isCode: isCodeSnippet(prompt),
    };
  }

  const targetIdx = deckCards.findIndex((c) => c.id === card.id);
  const scoredDistractors = [];
  const seenValues = new Set([correctAnswer.toLowerCase()]);

  deckCards.forEach((c, idx) => {
    if (c.id === card.id) return;
    const val = (isReverse ? String(c.question || '') : String(c.answer || '')).trim();
    if (!val || seenValues.has(val.toLowerCase())) return;
    if (isCodeSnippet(val) !== targetIsCode) return;
    const ratio = val.length / Math.max(correctAnswer.length, 1);
    if (ratio < 0.2 || ratio > 4.0) return;

    seenValues.add(val.toLowerCase());
    scoredDistractors.push({
      val,
      score: similarityScore(correctAnswer, val, targetIdx, idx),
    });
  });

  const hardDistractors = scoredDistractors
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((d) => d.val);

  if (hardDistractors.length < 3) {
    for (const c of deckCards) {
      if (hardDistractors.length >= 3) break;
      if (c.id === card.id) continue;
      const val = (isReverse ? String(c.question || "") : String(c.answer || "")).trim();
      if (val && !seenValues.has(val.toLowerCase())) {
        seenValues.add(val.toLowerCase());
        hardDistractors.push(val);
      }
    }
  }
  const options = [correctAnswer, ...hardDistractors].sort(() => Math.random() - 0.5);

  return {
    ...clean,
    effectiveType,
    prompt,
    correctAnswer,
    options,
    isCode: isCodeSnippet(prompt),
  };
}
