import { describe, expect, it } from 'vitest';
import { toneProfilesFor } from '@/audio';
import { ALL_SONGS, courseFor } from '@/content';
import { INSTRUMENTS } from '@/music';
import { isLessonLocked, isQuizLocked, isSongLocked, isToneLocked, type PlusStatus } from './gate';

const UNLOCKED: PlusStatus[] = ['off', 'loading', 'plus'];

describe.each(INSTRUMENTS.map((instrument) => instrument.id))('the %s course', (id) => {
  const lessons = courseFor(id);
  const units = [...new Set(lessons.map((lesson) => lesson.unit))];

  it('keeps the first two units free and locks the rest', () => {
    expect(units.length).toBeGreaterThan(2);
    for (const lesson of lessons) {
      expect(isLessonLocked('free', lesson, []), lesson.id).toBe(units.indexOf(lesson.unit) >= 2);
    }
  });

  it('never locks a finished lesson, nor anything outside the free status', () => {
    const last = lessons[lessons.length - 1]!;
    expect(isLessonLocked('free', last, [last.id])).toBe(false);
    for (const status of UNLOCKED) expect(isLessonLocked(status, last, [])).toBe(false);
  });

  it('locks every tone but the default one and the one in use', () => {
    const standard = INSTRUMENTS.find((instrument) => instrument.id === id)!.defaultToneId;
    for (const tone of toneProfilesFor(id)) {
      expect(isToneLocked('free', tone.id, id, standard)).toBe(tone.id !== standard);
      expect(isToneLocked('free', tone.id, id, tone.id)).toBe(false);
      for (const status of UNLOCKED) expect(isToneLocked(status, tone.id, id, standard)).toBe(false);
    }
  });
});

describe('songs', () => {
  it('locks what is not easy, unless it has been played', () => {
    for (const song of ALL_SONGS) {
      expect(isSongLocked('free', song, []), song.id).toBe(song.difficulty !== 'easy');
      expect(isSongLocked('free', song, [song.id])).toBe(false);
      for (const status of UNLOCKED) expect(isSongLocked(status, song, [])).toBe(false);
    }
  });
});

describe('the quiz', () => {
  it('locks the hard run only', () => {
    expect([isQuizLocked('free', 'easy'), isQuizLocked('free', 'medium'), isQuizLocked('free', 'hard')]).toEqual([
      false,
      false,
      true,
    ]);
    for (const status of UNLOCKED) expect(isQuizLocked(status, 'hard')).toBe(false);
  });
});
