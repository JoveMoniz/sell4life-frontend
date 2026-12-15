// ======================================================
// SELL4LIFE FIRST-PARTY SITE USAGE RECORDER
// No cookies, no cross-site tracking — just an anonymous
// localStorage visitor id + a sessionStorage session id.
// Loaded as a static <script> tag on every page (not injected
// dynamically — some browser privacy tools block scripts added
// to the page after load, regardless of filename/endpoint).
// Must never break the page: everything wrapped in try/catch.
// ======================================================
(function () {
  try {
    const API = window.API_BASE;
    if (!API) return;

    const SESSION_IDLE_MS = 30 * 60 * 1000; // 30 min

    function uuid() {
      if (window.crypto?.randomUUID) return window.crypto.randomUUID();
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    }

    function getVisitorId() {
      let id = localStorage.getItem('s4l_visitor_id');
      if (!id) {
        id = uuid();
        localStorage.setItem('s4l_visitor_id', id);
      }
      return id;
    }

    function getSession() {
      const now = Date.now();
      const lastActive = Number(sessionStorage.getItem('s4l_session_last_active') || 0);
      let id = sessionStorage.getItem('s4l_session_id');
      let isNewSession = false;

      if (!id || now - lastActive > SESSION_IDLE_MS) {
        id = uuid();
        isNewSession = true;
        sessionStorage.setItem('s4l_session_id', id);
        sessionStorage.removeItem('s4l_session_utm');
        sessionStorage.removeItem('s4l_session_referrer');
      }
      sessionStorage.setItem('s4l_session_last_active', String(now));

      return { id, isNewSession };
    }

    function getUtmAndReferrer(isNewSession) {
      // Only the entry page of a session should "own" the UTM tag and
      // referrer — later internal pageviews would just report the
      // previous on-site page, which isn't useful for source attribution.
      if (!isNewSession) {
        return {
          utm: JSON.parse(sessionStorage.getItem('s4l_session_utm') || '{}'),
          referrer: sessionStorage.getItem('s4l_session_referrer') || '',
        };
      }

      const params = new URLSearchParams(location.search);
      const utm = {
        source: params.get('utm_source') || '',
        medium: params.get('utm_medium') || '',
        campaign: params.get('utm_campaign') || '',
        term: params.get('utm_term') || '',
        content: params.get('utm_content') || '',
      };
      const referrer = document.referrer || '';

      sessionStorage.setItem('s4l_session_utm', JSON.stringify(utm));
      sessionStorage.setItem('s4l_session_referrer', referrer);

      return { utm, referrer };
    }

    // Staff device mark: once an ADMIN account (owner or agent) has been
    // signed in on this browser, everything done here stays out of the
    // customer analytics — logged out, testing as a buyer, anything —
    // tagged with that admin so the live view can show who it is. Vendors
    // are not marked: a seller shopping as a buyer is real customer
    // activity, so they're staff only while signed in as a vendor.
    // 'off' = the admin chose "track this device as a customer" on the
    // analytics page (it then counts only while signed in as admin).
    const STAFF_DEVICE_KEY = 's4l_staffDevice';

    function getUserContext() {
      let userId = null;
      let isInternal = false;
      let staffUserId = null;
      try {
        const u = JSON.parse(localStorage.getItem('s4l_user') || 'null');
        if (u?.id) userId = u.id;
        if (u?.role === 'admin' || u?.role === 'vendor') { isInternal = true; staffUserId = u.id || null; }

        const raw = localStorage.getItem(STAFF_DEVICE_KEY);
        if (raw !== 'off') {
          let mark = null;
          try { mark = raw ? JSON.parse(raw) : null; } catch { mark = null; }
          if (u?.role === 'admin' && u.id && mark?.userId !== u.id) {
            mark = { userId: u.id };
            localStorage.setItem(STAFF_DEVICE_KEY, JSON.stringify(mark));
          }
          if (mark?.userId) {
            isInternal = true;
            if (!staffUserId) staffUserId = mark.userId;
          }
        }
      } catch { /* not logged in / unreadable — treat as anonymous */ }
      return { userId, isInternal, staffUserId };
    }

    function send(payload) {
      try {
        const body = JSON.stringify(payload);
        const url = `${API}/interactions/event`;
        // fetch+keepalive is the transport — goes through the exact same
        // CORS path every other API call on the site already uses.
        // keepalive:true keeps it reliable even from a pagehide/unload
        // handler in modern browsers.
        if (window.fetch) {
          fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            keepalive: true,
          }).catch(() => {});
        } else if (navigator.sendBeacon) {
          navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
        }
      } catch { /* must never throw into the page */ }
    }

    const visitorId = getVisitorId();
    const { id: sessionId, isNewSession } = getSession();
    const { utm, referrer } = getUtmAndReferrer(isNewSession);

    // Who is signed in and whether this is staff — read fresh every time,
    // not the page-load value (they may have signed in/out since, e.g.
    // guest checkout logs them in).
    function currentIdentity() {
      const { userId, isInternal, staffUserId } = getUserContext();
      return { userId, isInternal, staffUserId };
    }

    function baseEnvelope(type, extra) {
      return {
        sessionId,
        visitorId,
        ...currentIdentity(),
        type,
        path: location.pathname,
        title: document.title,
        referrer,
        utm,
        screen: { width: window.screen?.width || null, height: window.screen?.height || null },
        ...extra,
      };
    }

    // Fire the pageview immediately — never delay this to unload, so a
    // fast bounce still counts as a real visit.
    const pageLoadTime = performance.now();
    send(baseEnvelope('pageview'));

    // Best-effort time-on-page beacon. pagehide is preferred over
    // beforeunload for bfcache compatibility.
    let exitSent = false;
    function sendExit() {
      if (exitSent) return;
      exitSent = true;
      const seconds = Math.round((performance.now() - pageLoadTime) / 1000);
      send(baseEnvelope('custom', {
        metadata: { kind: 'time_on_page', seconds },
        timeOnPageSec: seconds,
      }));
    }
    window.addEventListener('pagehide', sendExit);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sendExit();
    });

    // "Still here" heartbeat for the admin live-visitors view. Without it
    // a visitor only counts as active when a page loads, so someone
    // reading one product page for a few minutes would drop off the list.
    // Only pings while the tab is visible AND the visitor has interacted
    // recently — a tab left open in the background, or untouched for
    // ages, shouldn't count as someone on the site right now. The ping
    // writes no event server-side, only refreshes the session.
    const PING_INTERVAL_MS = 30 * 1000;
    const PING_IDLE_MS = 10 * 60 * 1000;
    let lastInteraction = Date.now();
    ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'].forEach((evt) => {
      window.addEventListener(evt, () => { lastInteraction = Date.now(); }, { passive: true, capture: true });
    });

    function ping() {
      try {
        if (document.visibilityState !== 'visible') return;
        if (Date.now() - lastInteraction > PING_IDLE_MS) return;
        // Keep the client-side session alive too, so a long read on one
        // page doesn't get split into a new session on the next click.
        sessionStorage.setItem('s4l_session_last_active', String(Date.now()));
        fetch(`${API}/interactions/ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, path: location.pathname, ...currentIdentity() }),
          keepalive: true,
        }).catch(() => {});
      } catch { /* never throw */ }
    }
    if (window.fetch) {
      setInterval(ping, PING_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') { lastInteraction = Date.now(); ping(); }
      });
    }

    // Exposed for later custom-event wiring (product views, add-to-cart,
    // checkout, purchase, search, signup, etc.) — no other change needed
    // in this file when that's built.
    window.s4lTrack = function (eventType, metadata) {
      try {
        send(baseEnvelope(eventType || 'custom', { metadata: metadata || {} }));
      } catch { /* never throw */ }
    };
  } catch {
    // Must never break the page it's running on.
  }
})();
