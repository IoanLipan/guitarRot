import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fakeProgressHandle, returningState } from '@/app/testkit';
import type { ProgressHandle } from '@/app/useProgress';
import { getToneProfile, type AudioEngine } from '@/audio';
import { courseFor, songsFor } from '@/content';
import { PlusContext, type PlusApi } from './PlusProvider';
import { fakePlus } from './testkit';

// The shell, gating the ways in that do not go through a list.
const world = vi.hoisted(() => ({
  progress: null as unknown as ProgressHandle,
  engine: null as unknown as AudioEngine,
  sheetImports: 0,
}));

vi.mock('./PaywallSheet', async (importOriginal) => {
  world.sheetImports += 1;
  return importOriginal<typeof import('./PaywallSheet')>();
});
vi.mock('@/audio', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/audio')>()), wakeAudio: vi.fn() }));
vi.mock('@/app/useProgress', () => ({ useProgress: () => world.progress }));
vi.mock('@/app/useAudioEngine', async () => {
  const { useState } = await import('react');
  return {
    useAudioEngine: () => {
      const [engine, setEngine] = useState<AudioEngine | null>(null);
      return { ready: engine !== null, engine, loading: false, failed: false, start: async () => setEngine(world.engine) };
    },
  };
});
// The player needs a real audio engine; which song it was asked for is what matters here.
vi.mock('@/songs/SongPlayer', () => ({
  SongPlayer: ({ song }: { song: { title: string } }) => <h1>{song.title}</h1>,
}));
vi.mock('@/feed/Feed', () => ({ Feed: () => <div data-testid="feed-screen" /> }));

const { AppShell } = await import('@/app/AppShell');

const lessons = courseFor('guitar');
const units = [...new Set(lessons.map((lesson) => lesson.unit))];
const firstPaid = lessons.findIndex((lesson) => units.indexOf(lesson.unit) >= 2);
const hardSong = songsFor('guitar').find((song) => song.difficulty === 'hard')!;

async function open(plus: PlusApi | null, button: 'start-feed' | 'start-learn' = 'start-feed') {
  const ui = plus === null ? <AppShell /> : (
    <PlusContext.Provider value={plus}>
      <AppShell />
    </PlusContext.Provider>
  );
  render(ui);
  await act(async () => void fireEvent.click(screen.getByTestId(button)));
  await act(() => vi.dynamicImportSettled());
}

describe('the app shell and Plus', () => {
  beforeEach(() => {
    world.engine = {
      backend: 'synth',
      unlocked: true,
      tone: getToneProfile('acoustic'),
      setTone: vi.fn(),
      init: vi.fn(),
      unlock: vi.fn(),
      playNote: vi.fn(),
      strum: vi.fn(),
      stopAll: vi.fn(),
      dispose: vi.fn(),
    };
    const state = returningState();
    // Everything free is done, so "continue" points at the first lesson that needs Plus.
    state.lessonsDone = lessons.slice(0, firstPaid).map((lesson) => lesson.id);
    world.progress = fakeProgressHandle({ state });
    window.history.replaceState(null, '', '/');
  });
  afterEach(cleanup);

  it('changes nothing with the paywall off, and never asks for the sheet', async () => {
    window.history.replaceState(null, '', `/?p=song:${hardSong.id}`);
    await open(null);
    expect(screen.getByRole('heading', { name: hardSong.title })).toBeInTheDocument();
    expect(screen.queryByTestId('paywall-sheet')).toBeNull();
    expect(world.sheetImports).toBe(0);
  });

  it('keeps a shared link to a Plus song at the list, with the paywall over it', async () => {
    window.history.replaceState(null, '', `/?p=song:${hardSong.id}`);
    const plus = fakePlus();
    await open(plus);
    expect(plus.openPaywall).toHaveBeenCalledWith('song');
    expect(screen.getByTestId('song-list')).toBeInTheDocument();
  });

  it('opens a shared Plus song that has been played before', async () => {
    window.history.replaceState(null, '', `/?p=song:${hardSong.id}`);
    world.progress.state.songsPlayed = [hardSong.id];
    const plus = fakePlus();
    await open(plus);
    expect(plus.openPaywall).not.toHaveBeenCalled();
    expect(screen.queryByTestId('song-list')).toBeNull();
  });

  it('stops the start screen’s continue at a Plus lesson', async () => {
    const plus = fakePlus();
    await open(plus, 'start-learn');
    expect(plus.openPaywall).toHaveBeenCalledWith('lesson');
    expect(screen.getByTestId('course')).toBeInTheDocument();
  });

  it('stops a tap in the lesson list too', async () => {
    const plus = fakePlus();
    await open(plus);
    fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
    fireEvent.click(screen.getByTestId(`lesson-row-${lessons[firstPaid]!.id}`));
    expect(plus.openPaywall).toHaveBeenCalledWith('lesson');
    expect(screen.getByTestId('course')).toBeInTheDocument();
  });

  it('lets a lesson through while the answer is still coming', async () => {
    const plus = fakePlus({ status: 'loading' });
    await open(plus, 'start-learn');
    expect(plus.openPaywall).not.toHaveBeenCalled();
    expect(screen.queryByTestId('course')).toBeNull();
  });

  it('draws the sheet when the paywall is open, and keeps Settings’ Escape to it', async () => {
    const plus = fakePlus({ paywallSource: 'settings', canBuy: false });
    await open(plus);
    expect(screen.getByTestId('paywall-sheet')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('open-settings'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(plus.closePaywall).toHaveBeenCalled();
    expect(screen.getByTestId('settings-sheet')).toHaveAttribute('data-state', 'open');
  });
});
