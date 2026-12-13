let liveInterval;

window.startLiveUpdates = function (callback, delay = 45000) {
  if (liveInterval) clearInterval(liveInterval);

  liveInterval = setInterval(() => {
    try {
      callback();
    } catch (e) {
      console.error('Live update error:', e);
    }
  }, delay);
};
