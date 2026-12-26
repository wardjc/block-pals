import { mouthCells } from '../core/caves';
import type { Cell } from '../core/pathfind';
import type { SkyLayout } from '../core/sky';
import type { Land } from '../core/skySave';
import { World } from '../core/world';
import type { GeneratedWorld } from '../core/worldgen';
import { GamepadInput } from '../input/gamepad';
import { GestureClassifier, type GestureEvent } from '../input/gesture';
import { loadMapping } from '../input/mapping';
import { pickEntityAlongRay } from '../input/entityPick';
import { createDebouncer } from '../input/tap';
import type { VisitorSession } from '../net/visitorSession';
import { animatePlayerWalk, makeWalkState } from '../render/characters';
import { renderHeroPortraits } from '../render/heroPortraits';
import { loadHero } from '../render/heroSetting';
import { GameScene } from '../render/scene';
import { SkyArch, archSpot, homeArchPlace, skyArchSpot } from '../render/skyArch';
import { makeHeroModel } from '../render/variants';
import { VisitCharacter } from '../render/visitCharacter';
import { WizardView } from '../render/wizard';
import { BagTray } from '../ui/bag';
import { Hud, hudStateFor } from '../ui/hud';
import type { VisitPanel } from '../ui/visitPanel';
import { isItemId, type StackId } from '../core/items';
import { sfx } from '../audio/sfx';
import { VisitorControls } from './visitorControls';

type Options = {
  session: VisitorSession;
  layout: GeneratedWorld & { sky?: SkyLayout };
  land: Land;
  storage: Storage;
  panel: VisitPanel;
};

export function startVisitor({ session, layout, land, storage, panel }: Options): void {
  const world = session.world!;
  const controls = new VisitorControls(session, world, session.feet!);
  const { player } = controls;
  const visual = World.fromBuffer(world.sizeX, world.sizeY, world.sizeZ, world.buffer.slice());
  const scene = new GameScene(document.getElementById('game')!, visual);
  const root = document.getElementById('ui')!;
  const canvas = scene.renderer.domElement;
  const testMode = (import.meta.env.DEV || import.meta.env.MODE === 'e2e')
    && new URLSearchParams(location.search).has('playtogether-test');
  const listeners = new AbortController();
  const listen = { signal: listeners.signal };

  scene.setMouths(mouthCells(layout.caves));
  if (land === 'sky') scene.setOpenSky();
  const hero = loadHero(storage) ?? 'A';
  const model = makeHeroModel(hero);
  scene.add(model);
  const remote = new VisitCharacter(scene);
  const walk = makeWalkState();
  const portraits = renderHeroPortraits(scene.renderer);
  session.showHero(hero);

  const { tower, towerPad, towerRoute, sky } = layout;
  const wizard = land === 'home' ? new WizardView(scene.scene,
    { x: tower.wizardSpot[0], y: tower.wizardSpot[1], z: tower.wizardSpot[2] },
    { x: tower.doorInside[0] + 0.5, z: tower.doorInside[2] + 0.5 }) : null;
  const arch = new SkyArch(scene.scene);
  const archPlace = land === 'home' ? homeArchPlace(tower, towerPad, towerRoute) : null;
  const archAt = () => sky ? skyArchSpot(world, sky.arch) : archPlace ? archSpot(world, archPlace) : null;
  let archCell = archAt();
  arch.place(archCell);

  const pad = new GamepadInput(loadMapping(storage));
  const icon = (id: StackId) => isItemId(id) ? '' : scene.atlas.iconDataUrl(id);
  const stacks = () => session.bag.slots().map(id => ({ id, count: session.bag.count(id) }));
  const bag = new BagTray(root, {
    iconFor: icon, stacks, current: () => controls.selected, onOpenChange: () => {},
    select: id => { controls.selection = id; bag.close(); },
  });
  const hud = new Hud(root, icon, {
    onSelect: i => { controls.selection = session.bag.slots()[i - 1] ?? 'hand'; },
    onBag: () => bag.open(),
    onCraft: () => {},
    onGrownUps: () => {},
  }, listen);
  root.querySelector<HTMLElement>('.grownups-hotspot')!.hidden = true;
  const blocked = () => panel.open || bag.isOpen;
  let barBag: VisitorSession['bag'] | undefined;
  let barSelected: StackId | 'hand' | undefined;

  function finish(): void {
    listeners.abort();
    stopChanges();
    sfx.digStop();
    panel.badge();
    panel.show('Visit finished', 'You can go back to your world now.');
    panel.button('Back to my world', () => location.reload());
  }
  panel.badge(portraits.get(hero), () => {
    panel.show('Play together', 'End this visit?');
    panel.button('End visit', () => void session.leave().finally(() => location.reload()));
    panel.button('Keep playing', () => panel.close());
  });

  let predicted: Cell | undefined;
  const paint = (cell: Cell): void => visual.set(...cell, session.displayBlock(cell));
  const stopChanges = world.onChange((x, y, z) => paint([x, y, z]));
  visual.onChange((x, y, z) => scene.markSectionDirty(x, y, z));
  function updatePrediction(): void {
    const next = session.predictionCell;
    if (predicted === next) return;
    if (predicted) paint(predicted);
    if (next) paint(next);
    predicted = next;
  }

  const gesture = new GestureClassifier();
  const allow = createDebouncer();
  let pressedHit: ReturnType<GameScene['pick']> = null;
  let pressedEntity = false;
  function pick(x: number, y: number) {
    const ray = scene.pickRay(x, y);
    const boxes = arch.boxes();
    if (wizard) boxes.push({ ...wizard.box(), type: 'wizard' });
    return { hit: ray.block, entity: !!pickEntityAlongRay(ray.origin, ray.dir, boxes, ray.t) };
  }
  function gestureEvents(events: GestureEvent[]): void {
    for (const event of events) {
      if (event.type === 'holdProgress' || event.type === 'holdStart') {
        if (pressedHit && controls.hold(pressedHit, pressedEntity)) {
          hud.showDigRing(event.x, event.y, event.progress);
          scene.showOutline(pressedHit.cell);
          sfx.digStart();
        }
      } else if (event.type === 'drag') {
        scene.rig.drag(event.dx, event.dy, canvas.clientWidth);
      } else {
        hud.hideDigRing();
        scene.showOutline(null);
        sfx.digStop();
        if (event.type === 'tap' && allow('tap', performance.now())) {
          const { hit, entity } = pick(event.x, event.y);
          controls.tap(hit, entity);
        } else if (event.type === 'holdComplete' && allow('hold', performance.now())) {
          controls.hold(pressedHit, pressedEntity, true);
        }
      }
    }
  }

  canvas.addEventListener('pointerdown', e => {
    if (blocked()) return;
    sfx.unlock();
    gestureEvents(gesture.down(e.pointerId, e.clientX, e.clientY, performance.now()));
    if (gesture.activeId !== e.pointerId) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* Pointer capture is optional. */ }
    ({ hit: pressedHit, entity: pressedEntity } = pick(e.clientX, e.clientY));
  }, listen);
  canvas.addEventListener('pointermove', e => {
    if (!blocked()) gestureEvents(gesture.move(e.pointerId, e.clientX, e.clientY, performance.now()));
  }, listen);
  canvas.addEventListener('pointerup', e => {
    gestureEvents(blocked() ? gesture.cancel(e.pointerId) : gesture.up(e.pointerId, e.clientX, e.clientY, performance.now()));
  }, listen);
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, e => gestureEvents(gesture.cancel(e.pointerId)), listen);
  }
  window.addEventListener('blur', () => gestureEvents(gesture.cancel()), listen);
  canvas.addEventListener('contextmenu', e => e.preventDefault(), listen);
  window.addEventListener('pagehide', () => session.close(), listen);

  let last = performance.now();
  let nextArch = 0;
  function frame(now: number): void {
    if (session.state === 'closed') { finish(); return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const { stick, look, pressed } = pad.poll(now);
    if (blocked()) {
      player.setPath(null);
      gestureEvents(gesture.cancel());
      if (bag.isOpen) bag.padInput(stick, pressed);
    } else {
      const h = scene.rig.yaw;
      player.setStick(-Math.sin(h) * stick[1] - Math.cos(h) * stick[0], -Math.cos(h) * stick[1] + Math.sin(h) * stick[0]);
      scene.rig.turn(look[0], look[1], dt);
      for (const action of pressed) controls.pad(action);
      gestureEvents(gesture.tick(now, controls.hold(pressedHit, pressedEntity)));
      controls.step(dt);
    }
    updatePrediction();
    const { x, z } = player.pos;
    const distance = Math.hypot(x - model.position.x, z - model.position.z);
    model.position.set(x, player.visualY, z);
    model.rotation.y = player.heading;
    animatePlayerWalk(model, walk, dt, distance > 2 ? 0 : distance);
    const host = session.host;
    if (host) {
      remote.draw(host, dt);
      if (testMode && canvas.dataset.remoteHero !== host.hero) canvas.dataset.remoteHero = host.hero;
    }
    scene.followTarget(model.position, dt);
    wizard?.update(dt, now / 1000, player.pos, false, scene.camera.position);
    if (now >= nextArch) {
      nextArch = now + 1000;
      const next = archAt();
      if (String(next) !== String(archCell)) arch.place(archCell = next);
    }
    arch.update(now / 1000, scene.camera.position, player.pos);
    scene.render(now / 1000);
    const selected = controls.selected;
    if (barBag !== session.bag || barSelected !== selected) {
      barBag = session.bag;
      barSelected = selected;
      hud.render(hudStateFor(stacks(), selected, false));
    }
    requestAnimationFrame(frame);
  }

  if (testMode) {
    const test = {
      feet: () => player.feetCell(),
      heroes: () => [hero, canvas.dataset.remoteHero],
      block: (cell: Cell) => world.get(...cell),
      shownBlock: (cell: Cell) => visual.get(...cell),
      request: session.request.bind(session),
      result: () => session.lastResult,
      stacks,
    };
    Object.assign(window, { __visitTest: test });
  }
  requestAnimationFrame(frame);
}
