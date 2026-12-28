import { COMPANION_IDS, type CompanionId } from '../render/companions';
import { PicturePicker } from './picturePicker';

const LABELS: Record<CompanionId, string> = {
  pip: 'Pip', puppy: 'Puppy', kitten: 'Kitten', bunny: 'Bunny', dino: 'Baby dinosaur',
};

export class CompanionPicker extends PicturePicker<CompanionId> {
  constructor(
    background: HTMLElement[],
    portrait: (id: CompanionId) => string,
    choose: (id: CompanionId) => void,
    onOpenChange: () => void,
  ) {
    super(
      { ids: COMPANION_IDS, labels: LABELS, name: 'Choose a companion', className: 'companion-picker' },
      background, portrait, choose, onOpenChange,
    );
  }
}
