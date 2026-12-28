import type { JobDef } from '../content/jobs';
import { ItemId, stackName, type StackId } from '../core/items';
import { controlIcons } from './icons';
import { stackPicture, svgPicture } from './picture';

/** A job as two pictures: what to do (the small one) and with what (the big one). */
export function jobPicture(job: JobDef, iconFor: (id: StackId) => string): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = 'job-picture';
  const verb = { bring: controlIcons.backpack, plant: controlIcons.arrowRight, pick: controlIcons.hand, feed: controlIcons.hand, cat: controlIcons.magnifier }[job.kind];
  const thing = job.kind === 'cat' ? svgPicture(controlIcons.catFace, 'job-thing')
    : job.kind === 'feed' ? svgPicture(controlIcons.cow, 'job-thing')
      : stackPicture(job.kind === 'plant' ? ItemId.WheatSeed : job.id!, iconFor, 'job-thing');
  wrap.append(svgPicture(verb, 'job-verb'), thing);
  return wrap;
}

export function jobLabel(job: JobDef): string {
  if (job.kind === 'cat') return 'Find the cat';
  if (job.kind === 'feed') return 'Feed animals';
  return `${job.kind === 'bring' ? 'Bring' : job.kind === 'pick' ? 'Pick' : 'Plant'} ${job.kind === 'plant' ? 'seeds' : stackName(job.id!)}`;
}
