import { canCraft } from '../core/crafting';
import type { Inventory } from '../core/inventory';
import { stackName, type StackId } from '../core/items';
import { RECIPES, owns, type Recipe } from '../core/recipes';
import type { Action } from '../input/mapping';
import { createDebouncer } from '../input/tap';
import { stackPicture } from './picture';

export interface CraftRow {
  recipe: Recipe;
  can: boolean;
  /** A once-only recipe (a weapon) he already has. */
  owned: boolean;
  missing: StackId[];
}

/** Pure view model: which recipes can be made, and which inputs are short. */
export function craftRows(inv: Inventory): CraftRow[] {
  return RECIPES.map(recipe => ({
    recipe,
    can: canCraft(inv, recipe),
    owned: owns(inv, recipe),
    missing: recipe.inputs.filter(i => inv.count(i.id) < i.n).map(i => i.id),
  }));
}

export interface CraftDeps {
  inventory: Inventory;
  tryCraft(recipeId: string): boolean;
  iconFor(id: StackId): string;
  say(text: string): void;
  /** Speaks a 'craftNeedMore' line. */
  sayNeedMore(): void;
  /** Speaks a 'full' line (output stack is full). */
  sayFull?(): void;
  /** Clock in ms; injectable for tests. */
  now?: () => number;
  sfxTap(): void;
  sfxCraft(): void;
  onOpenChange(open: boolean): void;
}

const MAX_DOTS = 20;

export class CraftScreen {
  private readonly el = document.createElement('div');
  private readonly list = document.createElement('div');
  private readonly detail = document.createElement('div');
  private readonly result = document.createElement('div');
  private readonly materials = document.createElement('div');
  private readonly backButton = document.createElement('button');
  private readonly makeButton = document.createElement('button');
  private open_ = false;
  private showingRecipe = false;
  private selected = 0;
  private padX = 0;
  private returnFocus: HTMLElement | null = null;
  private readonly allow = createDebouncer(150);

  constructor(root: HTMLElement, private readonly deps: CraftDeps) {
    this.el.className = 'craft-screen';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Workbench');
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
      this.el.addEventListener(type, e => e.stopPropagation());

    const header = document.createElement('header');
    header.className = 'craft-header';
    const hammer = document.createElement('span');
    hammer.className = 'craft-hammer';
    hammer.textContent = '🔨';
    hammer.setAttribute('aria-hidden', 'true');
    this.backButton.className = 'craft-close';
    this.backButton.type = 'button';
    this.backButton.addEventListener('click', () => this.goBack());
    header.append(this.backButton, hammer);

    this.list.className = 'craft-list';
    this.detail.className = 'craft-detail';
    this.result.className = 'craft-result';
    this.materials.className = 'craft-materials';
    this.makeButton.className = 'craft-make';
    this.makeButton.type = 'button';
    this.makeButton.textContent = '🔨';
    this.makeButton.addEventListener('click', () => this.make());
    this.detail.append(this.result, this.materials, this.makeButton);
    const bench = document.createElement('div');
    bench.className = 'craft-bench';
    bench.append(header, this.list, this.detail);
    this.el.append(bench);
    this.el.addEventListener('keydown', e => {
      if (e.key === 'Escape') this.goBack();
      else if (!this.showingRecipe && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))
        this.move(e.key === 'ArrowLeft' ? -1 : 1);
      else return;
      e.preventDefault();
    });
    root.appendChild(this.el);
  }

  get isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    if (this.open_) return;
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.open_ = true;
    this.padX = 0;
    const rows = craftRows(this.deps.inventory);
    this.selected = Math.max(0, rows.findIndex(r => r.can));
    this.el.hidden = false;
    this.renderList(rows);
    this.showList();
    this.deps.onOpenChange(true);
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.el.hidden = true;
    this.deps.onOpenChange(false);
    this.returnFocus?.focus({ preventScroll: true });
  }

  /** Left/right browse, collect opens a recipe or makes it, place goes back. */
  padInput(stick: [number, number], pressed: Action[]): void {
    const dir = stick[0] > 0.5 ? 1 : stick[0] < -0.5 ? -1 : 0;
    if (!this.showingRecipe && dir !== 0 && dir !== this.padX) this.move(dir);
    this.padX = dir;
    for (const a of pressed) {
      if (a === 'place') { this.goBack(); return; }
      if (a === 'collect') {
        if (this.showingRecipe) this.make();
        else this.showRecipe(this.selected);
      }
    }
  }

  private move(dir: number): void {
    this.selected = (this.selected + dir + RECIPES.length) % RECIPES.length;
    this.deps.sfxTap();
    this.revealSelected();
  }

  private goBack(): void {
    if (this.showingRecipe) this.showList();
    else this.close();
  }

  private showList(): void {
    this.showingRecipe = false;
    this.detail.hidden = true;
    this.list.hidden = false;
    this.backButton.textContent = '✖';
    this.backButton.setAttribute('aria-label', 'Close');
    this.revealSelected();
  }

  private showRecipe(i: number): void {
    this.selected = i;
    this.showingRecipe = true;
    this.deps.sfxTap();
    this.list.hidden = true;
    this.detail.hidden = false;
    this.result.classList.remove('made');
    this.backButton.textContent = '⬅';
    this.backButton.setAttribute('aria-label', 'Back to things to make');
    this.renderDetail(craftRows(this.deps.inventory)[i]);
    this.detail.scrollTop = 0;
    this.focusRecipeAction();
  }

  private focusRecipeAction(): void {
    const action = this.makeButton.hidden ? this.backButton : this.makeButton;
    action.focus({ preventScroll: true });
  }

  private make(): void {
    if (!this.open_ || !this.showingRecipe) return;
    const now = this.deps.now ? this.deps.now() : performance.now();
    if (!this.allow('make', now)) return;
    const rows = craftRows(this.deps.inventory);
    const row = rows[this.selected];
    if (row.owned) return;
    if (!row.can) {
      this.renderDetail(row);
      if (row.missing.length === 0) {
        (this.deps.sayFull ?? this.deps.sayNeedMore)();
        this.result.firstElementChild?.classList.add('pulse');
      } else {
        this.deps.sayNeedMore();
        this.materials.querySelectorAll('.missing').forEach(item => item.classList.add('pulse'));
      }
      return;
    }
    if (this.deps.tryCraft(row.recipe.id)) {
      this.deps.sfxCraft();
      const updated = craftRows(this.deps.inventory);
      this.renderList(updated);
      this.renderDetail(updated[this.selected]);
      this.result.classList.remove('made');
      void this.result.offsetWidth;
      this.result.classList.add('made');
      this.focusRecipeAction();
    }
  }

  private revealSelected(): void {
    const tile = this.list.children[this.selected] as HTMLElement;
    this.highlightSelected();
    tile.focus({ preventScroll: true });
    tile.scrollIntoView?.({ block: 'nearest' });
  }

  private highlightSelected(): void {
    [...this.list.children].forEach((tile, i) => tile.classList.toggle('selected', i === this.selected));
  }

  private renderList(rows: CraftRow[]): void {
    this.list.replaceChildren(...rows.map(({ recipe, can, owned }, i) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'craft-choice' + (owned ? ' owned' : can ? ' ready' : ' dim');
      tile.dataset.recipe = recipe.id;
      tile.setAttribute('aria-label', `${stackName(recipe.output.id)}, ${owned ? 'owned' : can ? 'ready to make' : 'unavailable'}`);
      tile.append(stackPicture(recipe.output.id, this.deps.iconFor, 'craft-pic'));
      if (owned) tile.append(this.ownedTick());
      tile.addEventListener('focus', () => {
        this.selected = i;
        this.highlightSelected();
      });
      tile.addEventListener('click', () => this.showRecipe(i));
      return tile;
    }));
  }

  private ownedTick(): HTMLElement {
    const tick = document.createElement('span');
    tick.className = 'owned-tick';
    tick.textContent = '✓';
    tick.setAttribute('aria-label', 'Owned');
    return tick;
  }

  private renderDetail(row: CraftRow): void {
    const { output, inputs } = row.recipe;
    const result = this.item(output.id, output.n);
    if (row.owned) result.append(this.ownedTick());
    this.result.replaceChildren(result);
    this.materials.replaceChildren(...inputs.map(({ id, n }) => this.item(id, n, this.deps.inventory.count(id))));
    this.makeButton.hidden = row.owned;
    this.makeButton.classList.toggle('dim', !row.can);
    this.makeButton.setAttribute('aria-label', `Make ${stackName(output.id)}`);
  }

  private item(id: StackId, n: number, have = n): HTMLElement {
    const wrap = document.createElement('button');
    wrap.type = 'button';
    wrap.className = 'craft-item' + (have < n ? ' missing' : '');
    wrap.dataset.block = String(id);
    const word = stackName(id);
    wrap.setAttribute('aria-label', `${word}, ${n}${have < n ? `, ${n - have} missing` : ''}`);

    const digit = document.createElement('span');
    digit.className = 'craft-digit';
    digit.textContent = String(n);
    const dots = document.createElement('span');
    dots.className = 'craft-dots';
    dots.setAttribute('aria-hidden', 'true');
    for (let d = 0; d < Math.min(n, MAX_DOTS); d++) {
      const dot = document.createElement('i');
      if (d >= have) dot.className = 'short';
      dots.append(dot);
    }
    wrap.append(stackPicture(id, this.deps.iconFor, 'craft-pic'), digit, dots);
    if (have < n) {
      const missing = document.createElement('span');
      missing.className = 'craft-missing';
      missing.textContent = '!';
      missing.setAttribute('aria-hidden', 'true');
      wrap.append(missing);
    }
    wrap.addEventListener('click', () => {
      this.deps.sfxTap();
      if (word) this.deps.say(word);
    });
    return wrap;
  }
}
