import { defineSite } from 'gigogne';
import { gauge } from './extensions/gauge.ts';
import { tracker } from './extensions/tracker.ts';

export default defineSite({
  title: 'The coffee machine',
  choices: { 'You are': ['drinker', 'repairer'] },
  groups: { repairers: 'outside' },
  extensions: { tracker, gauge },
  colors: [
    ['#ffcf33', '#c8951a'],
    ['#a3c8ff', '#5f86c9'],
    ['#a8e2b4', '#5a9e70'],
  ],
});
