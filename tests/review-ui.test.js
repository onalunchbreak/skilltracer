/**
 * @jest-environment jsdom
 */

const fs = require('fs');
const path = require('path');

// Mock chrome APIs
global.chrome = {
  storage: {
    local: {
      get: jest.fn((keys, callback) => callback({})),
      set: jest.fn()
    }
  },
  runtime: {
    sendMessage: jest.fn((msg, callback) => {
      if (callback) callback({ success: true });
    })
  }
};

// Mock alert and window.scrollTo
global.alert = jest.fn();
window.scrollTo = jest.fn();

// Load files
const htmlContent = fs.readFileSync(path.join(__dirname, '../src/extension/review.html'), 'utf8');
// Strip scripts to control evaluation in JSDOM
const htmlWithoutScripts = htmlContent.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
const jsContent = fs.readFileSync(path.join(__dirname, '../src/extension/review.js'), 'utf8');

describe('SkillTracer Review UI', () => {
  beforeEach(() => {
    // Reset DOM
    document.body.innerHTML = htmlWithoutScripts;
    jest.clearAllMocks();
    
    // Eval JS to bind it to window and setup default mock state
    eval(jsContent);
    
    // Initialize review state and DOM listeners
    window.initReview();
    
    // Clear mocks so that the startup GET_EVENTS message doesn't count towards assertions in the tests
    jest.clearAllMocks();
  });

  test('should render segments and timeline events properly', () => {
    const segmentCards = document.querySelectorAll('.segment-card');
    expect(segmentCards.length).toBe(2);

    const firstCard = segmentCards[0];
    expect(firstCard.querySelector('.segment-badge').textContent).toBe('Segment 1');
    expect(firstCard.querySelector('.segment-desc').value).toBe('Log into the application portal');
    
    const timelineItems = firstCard.querySelectorAll('.timeline-item');
    expect(timelineItems.length).toBe(5); // 5 events in first mock segment
    
    // Verify first event renders correctly
    expect(timelineItems[0].querySelector('.event-type-badge').textContent).toBe('click');
    expect(timelineItems[0].querySelector('.event-details').textContent).toBe('Click Username');
    expect(timelineItems[0].querySelector('.event-details').getAttribute('title')).toBe('Raw CSS Selector: input#username');
  });

  test('should allow toggling segment confirmation/approved status', () => {
    const firstCard = document.querySelector('.segment-card');
    const approveBtn = firstCard.querySelector('.approve-btn');
    
    expect(window.reviewState.segments[0].confirmed).toBe(false);
    expect(firstCard.classList.contains('confirmed')).toBe(false);

    // Approve
    approveBtn.click();
    expect(window.reviewState.segments[0].confirmed).toBe(true);
    
    // Re-query card to see updated DOM
    const updatedCard = document.querySelector('.segment-card');
    expect(updatedCard.classList.contains('confirmed')).toBe(true);
    expect(updatedCard.querySelector('.approve-btn').textContent.trim()).toBe('✓ Approved');

    // Un-approve
    updatedCard.querySelector('.approve-btn').click();
    expect(window.reviewState.segments[0].confirmed).toBe(false);
    expect(document.querySelector('.segment-card').classList.contains('confirmed')).toBe(false);
  });

  test('should support modifying the segment text description', () => {
    const firstCard = document.querySelector('.segment-card');
    const textarea = firstCard.querySelector('.segment-desc');
    
    expect(window.reviewState.segments[0].description).toBe('Log into the application portal');
    
    textarea.value = 'Updated description for log in';
    // Trigger input event to update state
    textarea.dispatchEvent(new Event('input'));
    
    expect(window.reviewState.segments[0].description).toBe('Updated description for log in');
  });

  test('should allow trimming/removing events from a segment', () => {
    const firstCard = document.querySelector('.segment-card');
    const timelineItemsBefore = firstCard.querySelectorAll('.timeline-item');
    expect(timelineItemsBefore.length).toBe(5);

    // Remove first event
    const removeBtn = firstCard.querySelector('.remove-event-btn');
    removeBtn.click();

    // Check state has been updated (now 4 events)
    expect(window.reviewState.segments[0].events.length).toBe(4);
    expect(window.reviewState.segments[0].events[0].selector).toBe('input#username'); // index 1 becomes index 0

    // Check DOM has updated
    const updatedCard = document.querySelector('.segment-card');
    expect(updatedCard.querySelectorAll('.timeline-item').length).toBe(4);
  });

  test('should support merging adjacent segments together', () => {
    // Initially we have 2 segments
    expect(window.reviewState.segments.length).toBe(2);

    const mergeBtn = document.querySelector('.btn-merge-adjacent');
    expect(mergeBtn).not.toBeNull();

    // Click merge
    mergeBtn.click();

    // State check
    expect(window.reviewState.segments.length).toBe(1);
    
    const mergedSeg = window.reviewState.segments[0];
    expect(mergedSeg.events.length).toBe(9); // 5 + 4 events
    expect(mergedSeg.description).toBe('Log into the application portal & Navigate to Dashboard settings and enable email notifications toggle');

    // DOM check
    const segmentCards = document.querySelectorAll('.segment-card');
    expect(segmentCards.length).toBe(1);
    expect(document.querySelector('.segment-desc').value).toContain('Log into the application portal & Navigate to');
  });

  test('should support splitting a segment at a selected event boundary', () => {
    // Initially we have 2 segments
    expect(window.reviewState.segments.length).toBe(2);

    // Let's split Segment 1 at index 2 (input#password click)
    const firstCard = document.querySelector('.segment-card');
    const splitBtns = firstCard.querySelectorAll('.split-btn');
    
    // Split at eventIdx = 2
    splitBtns[2].click();

    // Now we should have 3 segments
    expect(window.reviewState.segments.length).toBe(3);
    
    // Segment 1 events count: originally 5, split at index 2 -> first seg gets indices 0,1 (length 2)
    expect(window.reviewState.segments[0].events.length).toBe(2);
    // Segment 2 (newly created) events count: indices 2,3,4 (length 3)
    expect(window.reviewState.segments[1].events.length).toBe(3);
    expect(window.reviewState.segments[1].events[0].selector).toBe('input#password');

    // DOM check
    const segmentCards = document.querySelectorAll('.segment-card');
    expect(segmentCards.length).toBe(3);
  });

  test('should handle export flow, warning if no segments approved', () => {
    const exportBtn = document.getElementById('export-btn');
    
    // Export with zero approved segments
    exportBtn.click();
    expect(global.alert).toHaveBeenCalledWith('Please approve at least one segment before exporting.');

    // Reset mocks and approve first segment
    jest.clearAllMocks();
    document.querySelector('.approve-btn').click(); // Approve Segment 1

    // Export — with no WS connection in test environment, the modal should open with the draft skill
    exportBtn.click();
    
    // The refine modal should be visible (refine attempt falls through to offline mode)
    const refineModal = document.getElementById('refine-modal');
    expect(refineModal).not.toBeNull();
    // Modal should have been opened (display set to flex)
    expect(refineModal.style.display).toBe('flex');
    // The preview should contain valid SKILL.md content
    const preview = document.getElementById('refine-preview');
    expect(preview).not.toBeNull();
    expect(preview.value).toBeTruthy();
  });
});
