function getDomain(urlStr) {
  try {
    return new URL(urlStr).hostname;
  } catch (e) {
    return '';
  }
}

function segmentSession(events, options = {}) {
  if (!events || events.length === 0) return [];
  
  const idleThresholdMs = options.idleThresholdMs || 10000; // default 10s
  const segments = [];
  let currentSegmentEvents = [events[0]];
  
  for (let i = 1; i < events.length; i++) {
    const prevEvent = events[i - 1];
    const currEvent = events[i];
    const timeDiff = currEvent.timestamp - prevEvent.timestamp;
    
    let triggerBoundary = false;
    
    // 1. Idle gap trigger
    if (timeDiff > idleThresholdMs) {
      triggerBoundary = true;
    }
    
    // 2. Navigation event trigger
    if (currEvent.type === 'nav') {
      triggerBoundary = true;
    }
    
    // 3. Domain switch trigger (if url changes domain)
    if (prevEvent.url && currEvent.url && getDomain(prevEvent.url) !== getDomain(currEvent.url)) {
      triggerBoundary = true;
    }
    
    if (triggerBoundary) {
      segments.push({
        id: `seg-${segments.length + 1}`,
        start_ts: currentSegmentEvents[0].timestamp,
        end_ts: currentSegmentEvents[currentSegmentEvents.length - 1].timestamp,
        events: currentSegmentEvents
      });
      currentSegmentEvents = [];
    }
    currentSegmentEvents.push(currEvent);
  }
  
  if (currentSegmentEvents.length > 0) {
    segments.push({
      id: `seg-${segments.length + 1}`,
      start_ts: currentSegmentEvents[0].timestamp,
      end_ts: currentSegmentEvents[currentSegmentEvents.length - 1].timestamp,
      events: currentSegmentEvents
    });
  }
  
  return segments;
}

module.exports = { segmentSession };
