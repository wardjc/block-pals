import * as THREE from 'three';
import { COMPANION_IDS, makeCompanionModel, type CompanionId } from './companions';
import { renderPortraits } from './heroPortraits';

/** The pictures for the companion cards, framed like the character cards: each animal stands mid-picture, half turned. */
export function renderCompanionPortraits(renderer: THREE.WebGLRenderer): Map<CompanionId, string> {
  return renderPortraits(renderer, COMPANION_IDS.map(id => [id, () => {
    const stand = new THREE.Group();
    const model = makeCompanionModel(id);
    model.rotation.y = -0.3;
    stand.add(model);
    stand.scale.setScalar(1.1);
    stand.position.y = 0.25;
    return stand;
  }]));
}
