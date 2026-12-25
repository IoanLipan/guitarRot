import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { fakeProgressHandle } from '@/app/testkit';
import { SettingsSheet } from '@/app/SettingsSheet';
import { toneProfilesFor, type AudioEngine } from '@/audio';
import { AccountCard } from '@/cloud/AccountCard';
import { AccountContext } from '@/cloud/AccountProvider';
import type { AccountApi } from '@/cloud/types';
import { courseFor, songsFor } from '@/content';
import { Course } from '@/learn/Course';
import { Quiz } from '@/quiz/Quiz';
import { Songs } from '@/songs';
import { PlusContext, type PlusApi } from './PlusProvider';
import { fakePlus } from './testkit';

const engine = {
  backend: 'synth',
  setTone: vi.fn(),
  strum: vi.fn(),
  stopAll: vi.fn(),
  playNote: vi.fn(),
} as unknown as AudioEngine;

function withPlus(plus: PlusApi, ui: ReactNode) {
  return render(<PlusContext.Provider value={plus}>{ui}</PlusContext.Provider>);
}

const locks = () => screen.queryAllByTestId('plus-lock');

describe('the locks', () => {
  afterEach(cleanup);

  it('marks the songs that need Plus, which stay tappable', () => {
    const songs = songsFor('guitar');
    const hard = songs.find((song) => song.difficulty === 'hard')!;
    const open = vi.fn();
    withPlus(fakePlus(), <Songs engine={engine} openSongId={null} onOpenSongChange={open} songsPlayed={[hard.id]} />);
    expect(locks()).toHaveLength(songs.filter((song) => song.difficulty !== 'easy').length - 1);
    const medium = songs.find((song) => song.difficulty === 'medium')!;
    expect(screen.getByTestId(`song-row-${medium.id}`)).toHaveAccessibleName(/Plus/);
    fireEvent.click(screen.getByTestId(`song-row-${medium.id}`));
    expect(open).toHaveBeenCalledWith(medium.id);
  });

  it('marks the lessons after unit 2, and not the finished ones', () => {
    const lessons = courseFor('guitar');
    const units = [...new Set(lessons.map((lesson) => lesson.unit))];
    const locked = lessons.filter((lesson) => units.indexOf(lesson.unit) >= 2);
    withPlus(fakePlus(), <Course lessons={lessons} done={[locked[0]!.id]} onOpen={vi.fn()} />);
    expect(locks()).toHaveLength(locked.length - 1);
  });

  it('opens the paywall instead of a hard run', () => {
    const plus = fakePlus();
    withPlus(plus, <Quiz engine={engine} progress={fakeProgressHandle()} />);
    expect(screen.getByTestId('mode-hard')).toContainElement(locks()[0]!);
    expect(locks()).toHaveLength(1);
    fireEvent.click(screen.getByTestId('mode-hard'));
    expect(plus.openPaywall).toHaveBeenCalledWith('quiz');
    expect(screen.queryByTestId('quiz-run')).toBeNull();
    fireEvent.click(screen.getByTestId('mode-easy'));
    expect(screen.getByTestId('quiz-run')).toBeInTheDocument();
  });

  it('asks again when a hard run is played again', async () => {
    vi.useFakeTimers();
    const progress = fakeProgressHandle();
    const open = vi.fn();
    const view = withPlus(fakePlus({ status: 'loading', openPaywall: open }), <Quiz engine={engine} progress={progress} />);
    fireEvent.click(screen.getByTestId('mode-hard'));
    for (let question = 0; question < 10; question += 1) {
      fireEvent.click(within(screen.getByTestId('answer-grid')).getAllByRole('button')[0]!);
      const next = screen.queryByTestId('run-next');
      if (next !== null) fireEvent.click(next);
      else await act(async () => void vi.advanceTimersByTime(1100));
    }
    view.rerender(
      <PlusContext.Provider value={fakePlus({ openPaywall: open })}>
        <Quiz engine={engine} progress={progress} />
      </PlusContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('play-again'));
    expect(open).toHaveBeenCalledWith('quiz');
    expect(screen.getByTestId('run-results')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('locks every tone but the default and the one in use', () => {
    const plus = fakePlus();
    const progress = fakeProgressHandle();
    const tones = toneProfilesFor('guitar');
    progress.state.settings.toneId = tones[1]!.id;
    withPlus(plus, <SettingsSheet open onClose={vi.fn()} engine={engine} progress={progress} />);
    expect(locks()).toHaveLength(tones.length - 2);
    fireEvent.click(screen.getByTestId(`tone-${tones[2]!.id}`));
    expect(plus.openPaywall).toHaveBeenCalledWith('tone');
    expect(progress.updateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('tone-acoustic'));
    expect(progress.updateSettings).toHaveBeenCalledWith({ toneId: 'acoustic' });
  });

  it('has a Plus row in Settings for the free app', () => {
    const plus = fakePlus();
    withPlus(plus, <SettingsSheet open onClose={vi.fn()} engine={engine} progress={fakeProgressHandle()} />);
    fireEvent.click(screen.getByTestId('settings-plus-row'));
    expect(plus.openPaywall).toHaveBeenCalledWith('settings');
  });

  it('says Plus is active, with the way to manage it', async () => {
    const plus = fakePlus({ status: 'plus', manageUrl: async () => 'https://example.test/manage' });
    withPlus(plus, <SettingsSheet open onClose={vi.fn()} engine={engine} progress={fakeProgressHandle()} />);
    await act(async () => undefined);
    expect(screen.getByTestId('settings-plus')).toHaveTextContent('Active');
    expect(screen.getByTestId('manage-subscription')).toHaveAttribute('href', 'https://example.test/manage');
    expect(locks()).toHaveLength(0);
  });

  it('warns that deleting the account does not cancel a subscription', () => {
    const account = {
      status: 'signed-in',
      user: { uid: 'u1', email: 'a@example.com', displayName: 'ada', providers: ['password'], emailVerified: true },
    } as AccountApi;
    withPlus(
      fakePlus({ status: 'plus' }),
      <AccountContext.Provider value={account}>
        <AccountCard />
      </AccountContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('delete-account'));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('It does not cancel a Plus subscription');
  });

  it('changes nothing with the paywall off', () => {
    const progress = fakeProgressHandle();
    const songs = render(<Songs engine={engine} openSongId={null} onOpenSongChange={vi.fn()} />);
    expect(locks()).toHaveLength(0);
    songs.unmount();
    const course = render(<Course lessons={courseFor('guitar')} done={[]} onOpen={vi.fn()} />);
    expect(locks()).toHaveLength(0);
    course.unmount();
    const quiz = render(<Quiz engine={engine} progress={progress} />);
    expect(locks()).toHaveLength(0);
    quiz.unmount();
    render(<SettingsSheet open onClose={vi.fn()} engine={engine} progress={progress} />);
    expect(locks()).toHaveLength(0);
    expect(screen.queryByTestId('settings-plus')).toBeNull();
  });
});
