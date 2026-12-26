import type { Cell } from '../core/pathfind';
import type { SkyLayout } from '../core/sky';
import type { GeneratedWorld } from '../core/worldgen';
import { DOOR_EMBLEMS, TOWNSFOLK, VILLAGERS } from '../content/villagers';
import type { EntityBox } from '../input/entityPick';
import { Beacon } from './beacon';
import { idleVillager, makeEmblem, makeVillagerModel, placeEmblem } from './characters';
import { makeDinoFolk } from './dinoFolk';
import type { GameScene } from './scene';
import { ChristmasTree } from './christmas';
import { SkyArch } from './skyArch';
import { WizardView } from './wizard';

export function visitScenery(scene: GameScene, layout: GeneratedWorld & { sky?: SkyLayout }) {
  const { village, tower, sky } = layout;
  const villagers: ReturnType<typeof makeVillagerModel>[] = [];
  const boxes: EntityBox[] = [];
  const neighbour = (model: ReturnType<typeof makeVillagerModel>, [x, y, z]: Cell, door: Cell, height: number) => {
    model.position.set(x + 0.5, y, z + 0.5);
    model.rotation.y = Math.atan2(door[0] - x, door[2] - z);
    villagers.push(model);
    boxes.push({ id: boxes.length, type: 'wizard', min: [x, y, z], max: [x + 1, y + height, z + 1] });
    scene.add(model);
  };
  for (const def of VILLAGERS) {
    const house = village.houses.find(h => h.id === def.house);
    if (house) neighbour(makeVillagerModel(def.id), house.npcSpot, house.doorInside, 2);
  }
  if (sky) for (const def of TOWNSFOLK) {
    const house = sky.town.houses.find(h => h.id === def.house);
    if (house) neighbour(makeDinoFolk(def.id), house.stand, house.door, def.id === 'mossy' ? 3 : 2);
  }
  for (const house of village.houses) {
    const emblem = makeEmblem(DOOR_EMBLEMS[house.id]);
    placeEmblem(emblem, house);
    scene.add(emblem);
  }

  const [x, y, z] = tower.wizardSpot;
  const wizard = sky ? null : new WizardView(scene.scene, { x, y, z },
    { x: tower.doorInside[0] + 0.5, z: tower.doorInside[2] + 0.5 },
    tower.floors[0] ? tower.floors[0].ceilingY - tower.floors[0].y : 3);
  const beacon = sky ? null : new Beacon(scene.scene, tower.beacon);
  const arch = new SkyArch(scene.scene);
  const christmas = sky ? null : new ChristmasTree(scene.scene);
  let archCell: Cell | null = null;
  let treeCell: Cell | null = null;
  const same = (a: Cell | null, b: Cell | null): boolean =>
    a === b || !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  let shownStars = -1;

  return {
    boxes: () => [...boxes, ...arch.boxes(), ...(wizard ? [{ ...wizard.box(), type: 'wizard' as const }] : [])],
    draw(dt: number, seconds: number, player: { x: number; y: number; z: number },
      state: { stars: number; arch: Cell | null; tree: Cell | null }): void {
      for (const villager of villagers) idleVillager(villager, seconds);
      wizard?.update(dt, seconds, player, false, scene.camera.position);
      beacon?.update(scene.camera, seconds);
      if (!same(state.arch, archCell)) arch.place(archCell = state.arch);
      if (!same(state.tree, treeCell)) christmas?.place(treeCell = state.tree);
      christmas?.update(seconds, scene.camera.position, player);
      if (state.stars !== shownStars) {
        shownStars = state.stars;
        arch.setStars(Array.from({ length: 8 }, (_, i) => !!(shownStars & (1 << i))), !!(shownStars & 256));
      }
      arch.update(seconds, scene.camera.position, player);
    },
  };
}
