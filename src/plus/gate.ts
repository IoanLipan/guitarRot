/**
 * What needs guitarRot Plus. Free for ever: the tuner, the feed, explore, free
 * practice, the easy and medium quiz, the leaderboard and accounts.
 *
 * Nothing is locked unless the status is `free`: while the answer is still
 * coming (`loading`) and in a build without a paywall (`off`), everything is
 * open. And nobody loses what they already had: a finished lesson, a played
 * song and the tone in use stay open.
 */

import { courseFor, type Lesson, type Song } from '@/content';
import { getInstrument, instrumentIdOf, type InstrumentId } from '@/music';
import type { QuizDifficulty } from '@/progress';

export type PlusStatus = 'off' | 'loading' | 'free' | 'plus';

/** The first units of each instrument's course that everybody gets. */
const FREE_UNITS = 2;

function inFreeUnit(lesson: Lesson): boolean {
  const units = [...new Set(courseFor(instrumentIdOf(lesson)).map((other) => other.unit))];
  return units.slice(0, FREE_UNITS).includes(lesson.unit);
}

export function isLessonLocked(status: PlusStatus, lesson: Lesson, lessonsDone: readonly string[]): boolean {
  return status === 'free' && !lessonsDone.includes(lesson.id) && !inFreeUnit(lesson);
}

export function isSongLocked(status: PlusStatus, song: Song, songsPlayed: readonly string[]): boolean {
  return status === 'free' && song.difficulty !== 'easy' && !songsPlayed.includes(song.id);
}

export function isQuizLocked(status: PlusStatus, difficulty: QuizDifficulty): boolean {
  return status === 'free' && difficulty === 'hard';
}

export function isToneLocked(status: PlusStatus, toneId: string, instrument: InstrumentId, activeToneId: string): boolean {
  return status === 'free' && toneId !== activeToneId && toneId !== getInstrument(instrument).defaultToneId;
}
