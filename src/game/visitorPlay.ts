import { mouthCells } from '../core/caves';
import { Streams } from '../core/flow';
import type { Cell } from '../core/pathfind';
import type { SkyLayout } from '../core/sky';
import type { Land } from '../core/skySave';
import { World } from '../core/world';
import type { GeneratedWorld } from '../core/worldgen';
import { GamepadInput } from '../input/gamepad';
import { GestureClassifier, type GestureEvent } from '../input/gesture';
import { loadMapping } from '../input/mapping';
import { VisitKeyboard } from '../input/visitKeyboard';
import { pickEntityAlongRay } from '../input/entityPick';
import { createDebouncer } from '../input/tap';
import type { VisitorSession } from '../net/visitorSession';
import { animatePlayerWalk, makeWalkState } from '../render/characters';
import { renderHeroPortraits } from '../render/heroPortraits';
import { loadHero } from '../render/heroSetting';
import { GameScene } from '../render/scene';
import { makeHeroModel } from '../render/variants';
import { VisitCharacter } from '../render/visitCharacter';
import { VisitCreatureView } from '../render/visitCreatures';
import { visitScenery } from '../render/visitScenery';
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
  // Each device works the streams out for itself, from the springs in the world it is shown.
  const streams = new Streams(visual);
  scene.setWater(streams);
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
  const creatures = new VisitCreatureView(scene.scene);
  const portraits = renderHeroPortraits(scene.renderer);
  session.showHero(hero);

  const scenery = visitScenery(scene, layout);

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
  for (const selector of ['.grownups-hotspot', '.craft-btn']) root.querySelector<HTMLElement>(selector)!.hidden = true;
  canvas.style.touchAction = 'none';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Visited world');
  const blocked = () => panel.open || bag.isOpen || !!session.resting || document.hidden;
  const padAction = (action: Parameters<VisitorControls['pad']>[0]): void => {
    sfx.unlock();
    controls.pad(action);
  };
  const keyboard = new VisitKeyboard(listeners.signal, blocked, padAction);
  let barBag: VisitorSession['bag'] | undefined;
  let barSelected: StackId | 'hand' | undefined;

  function finish(): void {
    listeners.abort();
    stopChanges();
    sfx.digStop();
    panel.badge();
    if (session.failure === 'travel') {
      panel.travelled(() => {
        const url = new URL(location.href);
        url.searchParams.set('scan-visit', '');
        location.replace(url);
      }, portraits.get(session.host?.hero ?? hero));
    } else if (session.failure === 'connection') {
      panel.rest('Visit finished', 'The two games could not find each other again. You can try another visit.',
        portraits.get(session.host?.hero ?? hero));
    } else panel.show('Visit finished', 'You can go back to your world now.');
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
  let pressedEntity: ReturnType<typeof pickEntityAlongRay> = null;
  function pick(x: number, y: number) {
    const ray = scene.pickRay(x, y);
    const boxes = [...scenery.boxes(), ...creatures.boxes()];
    const host = remote.box();
    if (host) boxes.push(host);
    return { hit: ray.block, entity: pickEntityAlongRay(ray.origin, ray.dir, boxes, ray.t) };
  }
  function gestureEvents(events: GestureEvent[]): void {
    for (const event of events) {
      if (event.type === 'holdProgress' || event.type === 'holdStart') {
        if (pressedHit && controls.hold(pressedHit, !!pressedEntity)) {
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
          if (entity?.type === 'animal') controls.pet(entity.id);
          else controls.tap(hit, !!entity);
        } else if (event.type === 'holdComplete' && allow('hold', performance.now())) {
          controls.hold(pressedHit, !!pressedEntity, true);
        }
      }
    }
  }

  canvas.addEventListener('pointerdown', e => {
    if (blocked() || e.button !== 0) return;
    canvas.focus({ preventScroll: true });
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
  window.addEventListener('pagehide', () => void session.leave(), listen);
  const visibility = () => {
    keyboard.clear();
    player.setPath(null);
    gestureEvents(gesture.cancel());
    session.visibility(document.hidden);
  };
  document.addEventListener('visibilitychange', visibility, listen);
  visibility();

  let last = performance.now();
  let resting: VisitorSession['resting'] = null;
  function frame(now: number): void {
    if (session.state === 'closed') { finish(); return; }
    if (resting !== session.resting) {
      resting = session.resting;
      if (resting) {
        bag.close();
        panel.rest(resting === 'hidden' ? 'Taking a little rest' : 'Finding the other game',
          resting === 'hidden' ? 'You can play again when the other player comes back.' : 'Let’s give the two games a moment to find each other.',
          portraits.get(session.host?.hero ?? hero));
        panel.button('End visit', () => void session.leave().finally(() => location.reload()));
      } else panel.close();
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const { stick, look, pressed } = pad.poll(now);
    if (blocked()) {
      player.setPath(null);
      keyboard.clear();
      gestureEvents(gesture.cancel());
      if (bag.isOpen) bag.padInput(stick, pressed);
    } else {
      const h = scene.rig.yaw;
      const forward = keyboard.axis('KeyW', 'KeyS') - stick[1];
      const right = keyboard.axis('KeyD', 'KeyA') + stick[0];
      player.setStick(Math.sin(h) * forward - Math.cos(h) * right, Math.cos(h) * forward + Math.sin(h) * right);
      scene.rig.turn(look[0] + keyboard.axis('ArrowRight', 'ArrowLeft'), look[1] + keyboard.axis('ArrowDown', 'ArrowUp'), dt);
      for (const action of pressed) padAction(action);
      if (gesture.busy && !gesture.dragging) gestureEvents(gesture.tick(now, controls.hold(pressedHit, !!pressedEntity)));
      controls.step(dt);
    }
    updatePrediction();
    streams.update();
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
    model.visible = !scene.rig.modelHidden;
    scenery.draw(dt, now / 1000, player.pos, session.scenery);
    creatures.draw(session.creatures, dt, now / 1000);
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
      creatures: () => session.creatures,
      creatureScreen: (key: number) => {
        const box = creatures.boxes().find(b => b.id === key);
        if (!box) return null;
        const { min, max } = box;
        return scene.screenOf((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
      },
      screen: scene.screenOf.bind(scene),
      pick: (x: number, y: number) => pick(x, y),
      yaw: () => scene.rig.yaw,
    };
    Object.assign(window, { __visitTest: test });
  }
  requestAnimationFrame(frame);
}
