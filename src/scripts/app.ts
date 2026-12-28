// Global progressive-enhancement bundle. Every feature guards on the
// presence of its DOM hooks and the typed settings rendered as data
// attributes by the layouts, so pages only pay for what they use.
import { initScrollOffset } from './scroll-offset';
import { initTheme } from './theme';
import { initDrawer } from './drawer';
import { initVideos } from './videos';
import { initQuestion } from './question-check';
import { initDefinitions } from './definitions';
import { initTables } from './tables';
import { initFootnotePopups } from './footnote-popups';
import { initSlides } from './slides';
import { initAccordion } from './accordion';
import { initCopy } from './copy';
import { initShare } from './share';
import { initSelect } from './select';
import { excerptFor, initBookmarks } from './bookmarks';
import { initReadingProgress } from './reading-progress';
import { initSearchHighlight } from './search-highlight';
import { initImageTitles } from './image-titles';
import { initSpoiler } from './spoiler';
import { initDrawnSurfaces } from '../lib/drawn-surfaces.mjs';
import { initFeatureBrackets } from './feature-brackets';
import { initLinkUnderlines } from './link-underlines';
import { initSearchFocus } from './search-focus';
import { initFeedback } from './feedback';

// Carry search terms across translations, but leave anchors and scroll behind.
if (location.search) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.head-language a, .language-switcher a')) {
    link.search = location.search;
  }
}

initScrollOffset();
initTheme();
initSearchFocus();
void initFeedback(excerptFor);
initDrawer();
initVideos();
initQuestion();
initDefinitions();
initTables();
initFootnotePopups();
initSlides();
initAccordion();
initCopy();
initShare();
initSelect();
initBookmarks();
initReadingProgress();
initSearchHighlight();
initImageTitles();
initSpoiler();
initDrawnSurfaces();
initFeatureBrackets();
initLinkUnderlines();
