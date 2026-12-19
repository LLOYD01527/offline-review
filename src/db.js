import Dexie from 'dexie';

export const db = new Dexie('OfflineGizmoDB');
db.version(1).stores({
  decks: '++id, title, subject, createdAt',
  cards: '++id, deckId, question, answer, nextReview, interval, repetition, easeFactor',
  scores: '++id, subject, xp, quizzesTaken, updatedAt',
});
