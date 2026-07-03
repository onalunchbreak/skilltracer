const { segmentSession } = require('../src/segmentation/engine');

test('segments event stream on idle gaps greater than threshold', () => {
  const events = [
    { type: 'click', timestamp: 1000, selector: 'button#one' },
    { type: 'change', timestamp: 2000, selector: 'input#name', value: 'Alice' },
    // 6-second gap (exceeds default 5s threshold)
    { type: 'click', timestamp: 8000, selector: 'button#submit' },
    { type: 'click', timestamp: 9000, selector: 'button#confirm' }
  ];

  const segments = segmentSession(events, { idleThresholdMs: 5000 });
  
  expect(segments.length).toBe(2);
  expect(segments[0].events.length).toBe(2);
  expect(segments[1].events.length).toBe(2);
  expect(segments[1].events[0].selector).toBe('button#submit');
});

test('segments event stream when navigation / domain change is observed', () => {
  const events = [
    { type: 'click', timestamp: 1000, selector: 'a#login', url: 'https://site.com/home' },
    { type: 'nav', timestamp: 1500, url: 'https://auth.provider.com/login' },
    { type: 'change', timestamp: 2000, selector: 'input#username', url: 'https://auth.provider.com/login' }
  ];

  const segments = segmentSession(events, { idleThresholdMs: 5000 });
  
  expect(segments.length).toBe(2);
  expect(segments[0].events[0].selector).toBe('a#login');
  expect(segments[1].events[0].type).toBe('nav');
});

