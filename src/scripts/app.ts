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
import { initLanguageEdition } from './language-edition';
import { initBookmarks } from './bookmarks';
import { initReadingProgress } from './reading-progress';
import { initSearchHighlight } from './search-highlight';
import { initImageTitles } from './image-titles';
import { initSpoiler } from './spoiler';
import { initDrawnSurfaces } from '../lib/drawn-surfaces.mjs';
import { initFeatureBrackets } from './feature-brackets';
import { initLinkUnderlines } from './link-underlines';
import { initSearchFocus } from './search-focus';
import { initFeedback } from './feedback';
import { navigate } from 'astro:transitions/client';

// Document listeners survive language switches; body controls are replaced.
const switchLanguage = initLanguageEdition(navigate);
const enhanced = new WeakSet<HTMLElement>();
function initPage(): void {
  if (enhanced.has(document.body)) return;
  enhanced.add(document.body);
  initScrollOffset();
  initTheme();
  initSearchFocus();
  initFeedback();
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
  initSelect(switchLanguage);
  initBookmarks();
  initReadingProgress();
  initSearchHighlight();
  initImageTitles();
  initSpoiler();
  initDrawnSurfaces();
  initFeatureBrackets();
  initLinkUnderlines();
}
document.addEventListener('astro:after-swap', initPage);
initPage();
