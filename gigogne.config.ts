// The documentation of Gigogne, made with it.
import { defineSite } from 'gigogne';
import { gauge } from './examples/coffee/extensions/gauge.ts';

export default defineSite({
  title: 'Gigogne',
  choices: { 'You are': ['author', 'developer'] },
  extensions: { gauge },
  colors: [
    ['#ffcf33', '#c8951a'],
    ['#a3c8ff', '#5f86c9'],
    ['#f7a8b8', '#b5657a'],
    ['#a8e2b4', '#5a9e70'],
    ['#d3bdf5', '#8a6fb8'],
    ['#ffc59a', '#b9794a'],
    ['#9fe0e0', '#4f9a9a'],
    ['#dcdcd2', '#7d7d74'],
  ],
});
