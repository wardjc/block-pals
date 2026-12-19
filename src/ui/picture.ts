import { isItemId, type StackId } from '../core/items';
import { itemIcons } from './icons';

/** Only pass markup from the local icon definitions. */
export function svgPicture(icon: string, cls: string): HTMLElement {
  const picture = document.createElement('span');
  picture.className = cls;
  picture.innerHTML = icon;
  return picture;
}

/**
 * A block uses its atlas tile. Each item has its own SVG, including the crop on seed packets.
 */
export function stackPicture(id: StackId, iconFor: (id: StackId) => string, cls = 'pic'): HTMLElement {
  if (isItemId(id)) {
    const wrap = svgPicture(itemIcons[id], `${cls} pic-item`);
    wrap.dataset.item = String(id);
    return wrap;
  }
  const img = document.createElement('img');
  img.className = cls;
  img.src = iconFor(id);
  img.alt = '';
  img.draggable = false;
  return img;
}
