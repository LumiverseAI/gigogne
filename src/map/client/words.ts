// The words of the map itself.
const EN = {
  search: 'Search',
  all: 'All',
  hint: 'Wheel to zoom. Click to enter, Escape to leave.',
  enter: 'Enter',
  nothing: 'Nothing found',
  open: 'Open',
  copy: 'Copy',
  copied: 'Copied',
  readOn: 'read on',
  isOld: 'the source no longer answers, read on',
  answer: 'Answer',
  more: 'more',
  said: 'Explained in',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
};
export type MapWords = typeof EN;

const WORDS: Record<string, MapWords> = {
  en: EN,
  fr: {
    search: 'Chercher',
    all: 'Tout',
    hint: 'Molette pour zoomer. Clic pour entrer, Échap pour ressortir.',
    enter: 'Entrer',
    nothing: 'Rien trouvé',
    open: 'Ouvrir',
    copy: 'Copier',
    copied: 'Copié',
    readOn: 'lu le',
    isOld: 'la source ne répond plus, lu le',
    answer: 'Réponse',
    more: 'de plus',
    said: 'Expliqué dans',
    zoomIn: 'Zoomer',
    zoomOut: 'Dézoomer',
  },
};
export const wordsIn = (language: string): MapWords => WORDS[language] ?? EN;
