'use client';
import { useEffect, useRef, useCallback } from 'react';

/**
 * Custom hook to synchronize dashboard tabs, views, and modals with browser history.
 *
 * Ensures:
 * 1. When a user navigates between views/tabs (e.g. Dashboard -> Attendance),
 *    the browser/mobile Back button goes back to the previous view instead of exiting to login.
 * 2. When a modal is open (e.g. Check In, Leave Apply, Review),
 *    the Back button closes the modal without leaving the page.
 * 3. When on the root dashboard, the Back button keeps the user on the dashboard.
 */
export function useDashboardNavigation({
  view,
  setView,
  defaultView,
  modal,
  setModal,
  reportModal,
  setReportModal,
}) {
  const isPoppingRef = useRef(false);
  const viewHistoryRef = useRef([view || defaultView]);

  // Initialize baseline history state on mount and listen to popstate
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Set initial history state
    if (!window.history.state || window.history.state?.essRoot !== true) {
      window.history.replaceState(
        { essRoot: true, view: defaultView, modalOpen: false, depth: 0 },
        '',
        window.location.href
      );
    }

    const onPopState = (event) => {
      isPoppingRef.current = true;

      // 1. If any modal is open, closing the modal takes priority
      if (modal || reportModal?.open) {
        if (setModal) setModal(null);
        if (setReportModal) setReportModal(null);
        setTimeout(() => { isPoppingRef.current = false; }, 40);
        return;
      }

      // 2. Pop previous view from internal stack or history state
      const targetView = event.state?.view;
      if (targetView && targetView !== view) {
        setView(targetView);
      } else if (view !== defaultView) {
        // Return to default dashboard view
        setView(defaultView);
      } else {
        // Already on root dashboard: keep user on dashboard, don't exit to login
        window.history.pushState(
          { essRoot: true, view: defaultView, modalOpen: false, depth: 0 },
          '',
          window.location.href
        );
      }

      setTimeout(() => { isPoppingRef.current = false; }, 40);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [view, defaultView, modal, reportModal, setModal, setReportModal, setView]);

  // Navigate to a new view/tab
  const navigateTo = useCallback((newView) => {
    if (newView === view) return;
    if (typeof window !== 'undefined' && !isPoppingRef.current) {
      const currentDepth = (window.history.state?.depth || 0) + 1;
      window.history.pushState(
        { essRoot: false, view: newView, modalOpen: false, depth: currentDepth },
        '',
        window.location.href
      );
    }
    viewHistoryRef.current.push(newView);
    setView(newView);
  }, [view, setView]);

  // Open modal with history tracking
  const openModal = useCallback((modalData) => {
    if (typeof window !== 'undefined' && !isPoppingRef.current) {
      const currentDepth = (window.history.state?.depth || 0) + 1;
      window.history.pushState(
        { essRoot: false, view, modalOpen: true, depth: currentDepth },
        '',
        window.location.href
      );
    }
    if (setModal) setModal(modalData);
  }, [view, setModal]);

  return {
    navigateTo,
    openModal,
  };
}
