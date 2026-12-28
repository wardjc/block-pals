// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { questionParts } from '../../src/content/wizard';
import { DINO_BLOCKS } from '../../src/core/dino';
import { DINO_KINDS, makeDinoGame } from '../../src/core/dinoPuzzles';
import { Inventory } from '../../src/core/inventory';
import { mulberry32 } from '../../src/core/rng';
import { HELP_SECONDS, HINT2_SECONDS } from '../../src/game/puzzleSession';
import { newWizardState } from '../../src/game/wizardTrade';
import { WizardScreen } from '../../src/ui/wizard';

function setup(bones = 0) {
  document.body.replaceChildren();
  const inventory = new Inventory();
  const state = { ...newWizardState(), bones };
  const save = vi.fn(() => ({ bones: state.bones, solved: state.dino?.solved, amber: inventory.count(DINO_BLOCKS[0]) }));
  const parts = vi.fn();
  const stop = vi.fn();
  const bonesChanged = vi.fn();
  const celebrate = vi.fn();
  let now = 0;
  const screen = new WizardScreen(document.body, {
    inventory, state: () => state, save,
    iconFor: id => `/block/${id}.png`,
    speak: { line: vi.fn(), countSentence: vi.fn(), again: vi.fn(), parts },
    pipNudge: vi.fn(), rng: mulberry32(10), now: () => now += 500, celebrate, onOpenChange: vi.fn(),
    fossil: { portrait: () => '/fossil.png', bonesChanged, stop },
  });
  screen.open();
  return { screen, state, save, inventory, parts, stop, bonesChanged, celebrate };
}

const visuals = {
  story: '.dino-counter', share: '.dino-share-place', balance: '.dino-pan', clock: 'svg.dino-clock line',
  coins: '.dino-coin', tale: '.dino-tale-question', order: '.wiz-letter-slot',
  opposite: '.wiz-question', riddle: '.wiz-question', tricky: '.wiz-word-picture',
};

describe('Professor Fossil’s screen', () => {
  it('opens straight into his track and replays the entire question', () => {
    const { screen, parts, stop } = setup();
    expect(DINO_KINDS).toContain(screen.session?.puzzle.kind);
    expect(screen.element.querySelector('img.wiz-fossil-portrait')?.getAttribute('src')).toBe('/fossil.png');
    expect(screen.element.querySelector('.wiz-tab, .wiz-door, .wiz-switch')).toBeNull();
    screen.tab('trade');
    expect(screen.currentTab).toBe('puzzle');
    const tale = makeDinoGame('tale', 9, mulberry32(4));
    screen.play(tale);
    screen.element.querySelector<HTMLButtonElement>('.wiz-speak')!.click();
    expect(parts).toHaveBeenLastCalledWith(questionParts(tale));
    expect(parts.mock.calls.slice(-2)).toEqual([[questionParts(tale)], [questionParts(tale)]]);
    screen.close();
    expect(stop).toHaveBeenCalledOnce();
  });

  for (const kind of DINO_KINDS) {
    it.each(['touch', 'pad'])(`shows and solves ${kind} by %s`, input => {
      const { screen, state, save } = setup();
      const puzzle = makeDinoGame(kind, 9, mulberry32(3));
      screen.play(puzzle);
      expect(screen.element.querySelector(`.kind-${kind} ${visuals[kind]}`)).not.toBeNull();
      const session = screen.session!;
      const n = puzzle.kind === 'order' ? puzzle.words.length : 1;
      for (let i = 0; i < n; i++) {
        const index = 'answer' in puzzle ? puzzle.answer : session.nextLetter();
        const option = screen.element.querySelector<HTMLButtonElement>(`[data-option="${index}"]`)!;
        if (input === 'touch') option.click();
        else {
          for (let step = 0; step < puzzle.options.length + 2 && !option.classList.contains('focus'); step++) {
            screen.padInput([1, 0], []);
            screen.padInput([0, 0], []);
          }
          expect(option.classList.contains('focus')).toBe(true);
          screen.padInput([0, 0], ['collect']);
        }
      }
      expect(session.solved).toBe(true);
      if (puzzle.kind === 'order') {
        expect([...screen.element.querySelectorAll('.wiz-letter-slot')].map(slot => slot.textContent)).toEqual(puzzle.words);
      }
      expect(state.dino).toEqual({ solved: 1, clean: 1 });
      expect(save).toHaveBeenCalledOnce();
    });
  }

  it('saves an assisted solve once and shows the prize and completed skeleton together', () => {
    const { screen, state, save, bonesChanged, celebrate } = setup(5);
    screen.play(makeDinoGame('order', 0, mulberry32(2)));
    screen.update(HINT2_SECONDS);
    expect(screen.element.querySelector('.wiz-option.faded')).not.toBeNull();
    expect(screen.element.querySelector('.wiz-option.glow')).not.toBeNull();
    screen.update(HELP_SECONDS);
    screen.pick(0);
    screen.update(0.05);
    expect(screen.session?.helped).toBe(true);
    expect(state.dino).toEqual({ solved: 1, clean: 0 });
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.results[0].value).toEqual({ bones: 6, solved: 1, amber: 2 });
    expect(bonesChanged).toHaveBeenCalledOnce();
    expect(celebrate).toHaveBeenCalledWith(true);
    expect(screen.element.querySelector('.wiz-dino-prize')?.textContent).toContain('×2 amber');
    expect(screen.element.querySelector('.wiz-dino-bone.complete')?.textContent).toContain('three-horn complete');
  });

  it('keeps awarding blocks after the last bone', () => {
    const { screen, state, inventory, bonesChanged } = setup(18);
    const puzzle = makeDinoGame('story', 0, mulberry32(2));
    screen.play(puzzle);
    screen.pick('answer' in puzzle ? puzzle.answer : -1);
    expect(state.bones).toBe(18);
    expect(inventory.count(DINO_BLOCKS[0])).toBe(2);
    expect(bonesChanged).not.toHaveBeenCalled();
    expect(screen.element.querySelector('.wiz-dino-prize')?.textContent).toBe('×2 amber');
  });
});
