import { useEffect, useRef, useState } from 'react';

// Track total open modals globally so nested modals restore scroll cleanly
let openModalCount = 0;

/**
 * Provides unified mobile-friendly modal/drawer behavior:
 * 1. Pressing Escape closes the dialog (unless disabled, e.g., while saving).
 * 2. Locks background body scroll while at least one modal is open.
 */
export const useModalClose = (isOpen, onClose, disabled = false) => {
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    onCloseRef.current = onClose;
    disabledRef.current = disabled;
  }, [onClose, disabled]);

  useEffect(() => {
    if (!isOpen) return;

    openModalCount += 1;
    const prevOverflow = document.body.style.overflow;
    if (openModalCount === 1) {
      document.body.style.overflow = 'hidden';
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !disabledRef.current && onCloseRef.current) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = prevOverflow || '';
      }
    };
  }, [isOpen]);
};

/**
 * Reactive media query hook so mobile doesn't mount duplicate desktop tables
 * and desktop doesn't mount mobile card lists.
 */
export const useIsMobile = (breakpoint = 768) => {
  const getInitial = () =>
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false;
  const [isMobile, setIsMobile] = useState(getInitial);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, [breakpoint]);

  return isMobile;
};
