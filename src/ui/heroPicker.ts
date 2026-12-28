import { HERO_IDS, type HeroId } from '../render/variants';
import { PicturePicker } from './picturePicker';

const LABELS: Record<HeroId, string> = {
  A: 'Yellow shirt', B: 'Purple overalls', C: 'Red shirt',
  D: 'Bear raincoat', E: 'Strawberry cap', F: 'Flying goggles',
};

export class HeroPicker extends PicturePicker<HeroId> {
  constructor(
    background: HTMLElement[],
    portrait: (id: HeroId) => string,
    choose: (id: HeroId) => void,
    onOpenChange: () => void,
  ) {
    super({ ids: HERO_IDS, labels: LABELS, name: 'Choose a character' }, background, portrait, choose, onOpenChange);
  }
}
