'use strict';

jest.mock('../src/segmentation/engine');
jest.mock('../src/vlm/descriptor');
jest.mock('../src/exporter/skill');

const { segmentSession } = require('../src/segmentation/engine');
const { describeStep } = require('../src/vlm/descriptor');
const { generateSkillMarkdown } = require('../src/exporter/skill');
const { runPipeline } = require('../src/orchestrator/index');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSession(events = []) {
  return { events, sessionId: 'session-1' };
}

const defaultOptions = {
  geminiApiKey: 'test-key',
  skillName: 'my-skill',
  skillDescription: 'Does something useful',
};

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  jest.clearAllMocks();

  // Default mock implementations
  segmentSession.mockReturnValue([
    { id: 'seg-1', start_ts: 100, end_ts: 200, events: [{ type: 'click', selector: '#btn' }] },
    { id: 'seg-2', start_ts: 300, end_ts: 400, events: [{ type: 'nav', url: 'https://example.com' }] },
  ]);

  describeStep.mockResolvedValue({
    description: 'Clicked the button',
    action_intent: 'submit form',
    ui_state_after: 'modal opened',
  });

  generateSkillMarkdown.mockReturnValue('# Generated SKILL.md\n');
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('runPipeline', () => {
  test('calls segmentSession with session events', async () => {
    const events = [{ type: 'click', selector: '#a', timestamp: 0 }];
    const session = makeSession(events);

    await runPipeline(session, defaultOptions);

    expect(segmentSession).toHaveBeenCalledWith(events, {});
  });

  test('passes segmentThresholdMs as idleThresholdMs to segmentSession', async () => {
    const session = makeSession([]);
    await runPipeline(session, { ...defaultOptions, segmentThresholdMs: 5000 });

    expect(segmentSession).toHaveBeenCalledWith([], { idleThresholdMs: 5000 });
  });

  test('calls describeStep for each segment in parallel', async () => {
    const session = makeSession([]);
    await runPipeline(session, defaultOptions);

    // Two segments → two describeStep calls
    expect(describeStep).toHaveBeenCalledTimes(2);
  });

  test('calls describeStep with the first event of each segment and the api key', async () => {
    const session = makeSession([]);
    await runPipeline(session, defaultOptions);

    // First call: first event of seg-1
    expect(describeStep).toHaveBeenCalledWith(
      { type: 'click', selector: '#btn' },
      null,
      null,
      'test-key',
    );

    // Second call: first event of seg-2
    expect(describeStep).toHaveBeenCalledWith(
      { type: 'nav', url: 'https://example.com' },
      null,
      null,
      'test-key',
    );
  });

  test('handles VLM failures gracefully — one fails, others succeed', async () => {
    describeStep
      .mockResolvedValueOnce({ description: 'Clicked button', action_intent: '', ui_state_after: '' })
      .mockRejectedValueOnce(new Error('Network error'));

    const session = makeSession([]);
    const { segments } = await runPipeline(session, defaultOptions);

    // First segment should have description from VLM
    expect(segments[0].description).toBe('Clicked button');

    // Second segment should fall back to empty string, not throw
    expect(segments[1].description).toBe('');
  });

  test('merges VLM descriptions back into the segments', async () => {
    describeStep
      .mockResolvedValueOnce({ description: 'Step A', action_intent: '', ui_state_after: '' })
      .mockResolvedValueOnce({ description: 'Step B', action_intent: '', ui_state_after: '' });

    const session = makeSession([]);
    const { segments } = await runPipeline(session, defaultOptions);

    expect(segments[0].description).toBe('Step A');
    expect(segments[1].description).toBe('Step B');
  });

  test('calls generateSkillMarkdown with merged segments', async () => {
    const session = makeSession([]);
    await runPipeline(session, defaultOptions);

    expect(generateSkillMarkdown).toHaveBeenCalledTimes(1);
    const [sessionData, exporterOptions] = generateSkillMarkdown.mock.calls[0];

    expect(sessionData).toMatchObject({
      segments: expect.arrayContaining([
        expect.objectContaining({ id: 'seg-1' }),
        expect.objectContaining({ id: 'seg-2' }),
      ]),
      name: 'my-skill',
      description: 'Does something useful',
    });

    expect(exporterOptions).toMatchObject({ skillName: 'my-skill' });
  });

  test('returns skillMarkdown from generateSkillMarkdown', async () => {
    generateSkillMarkdown.mockReturnValue('# My Skill\n');

    const session = makeSession([]);
    const result = await runPipeline(session, defaultOptions);

    expect(result.skillMarkdown).toBe('# My Skill\n');
  });

  test('returns outputPath as null', async () => {
    const session = makeSession([]);
    const result = await runPipeline(session, defaultOptions);

    expect(result.outputPath).toBeNull();
  });

  // ----- No API key tests -----

  test('skips VLM entirely when no geminiApiKey is provided', async () => {
    const session = makeSession([]);
    await runPipeline(session, { skillName: 'x' }); // no geminiApiKey

    expect(describeStep).not.toHaveBeenCalled();
  });

  test('leaves all segment descriptions empty when no geminiApiKey is provided', async () => {
    const session = makeSession([]);
    const { segments } = await runPipeline(session, { skillName: 'x' });

    segments.forEach((seg) => {
      expect(seg.description).toBe('');
    });
  });

  test('still calls generateSkillMarkdown even without geminiApiKey', async () => {
    const session = makeSession([]);
    await runPipeline(session, { skillName: 'x' });

    expect(generateSkillMarkdown).toHaveBeenCalledTimes(1);
  });
});
