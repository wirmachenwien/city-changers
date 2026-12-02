// Keep page chrome stationary rather than remapping differently sized text
// sections. Only a toggle used in the footer anchors the footer itself.
export interface ReadingPosition {
  top: number;
  left: number;
  footerTop?: number;
}

export function captureReadingPosition(source?: Element): ReadingPosition {
  const footer = source?.closest('.site-footer')?.getBoundingClientRect();
  return { top: window.scrollY, left: window.scrollX,
    ...(footer && footer.top < window.innerHeight && window.scrollY > 0 ? { footerTop: footer.top } : {}) };
}

export function restoreReadingPosition(position: ReadingPosition): void {
  let top = position.top;
  const footer = document.querySelector('.site-footer');
  if (position.footerTop !== undefined && footer) {
    top = footer.getBoundingClientRect().top + window.scrollY - position.footerTop;
  }
  window.scrollTo({ top: Math.max(0, top), left: position.left, behavior: 'instant' });
}
