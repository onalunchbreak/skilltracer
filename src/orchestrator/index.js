'use strict';

const { segmentSession } = require('../segmentation/engine');
const { describeStep } = require('../vlm/descriptor');
const { generateSkillMarkdown } = require('../exporter/skill');

/**
 * Runs the full SkillTracer pipeline on a captured event session.
 * @param {Object} session - { events: [...], sessionId: string }
 * @param {Object} options - { geminiApiKey: string, segmentThresholdMs: number, skillName: string, skillDescription: string, browserSession: object }
 * @returns {Promise<Object>} - { segments: [...], skillMarkdown: string, outputPath: string|null }
 */
async function runPipeline(session, options = {}) {
  const {
    geminiApiKey,
    segmentThresholdMs,
    skillName,
    skillDescription,
    browserSession,
  } = options;

  // 1. Segment events using segmentation engine
  const segmentOptions = {};
  if (segmentThresholdMs != null) {
    segmentOptions.idleThresholdMs = segmentThresholdMs;
  }

  const segments = segmentSession(session.events || [], segmentOptions);

  // 2. For each segment in parallel: call VLM descriptor to get description
  //    Skip VLM entirely if no API key is provided
  if (geminiApiKey) {
    const vlmResults = await Promise.all(
      segments.map(async (segment) => {
        try {
          // Use the first event of the segment as the representative event
          const representativeEvent = segment.events && segment.events[0]
            ? segment.events[0]
            : {};

          const vlmResult = await describeStep(
            representativeEvent,
            null, // beforeImageBase64 – not available at orchestrator level
            null, // afterImageBase64 – not available at orchestrator level
            geminiApiKey,
          );

          return { segmentId: segment.id, description: vlmResult.description || '', vlmResult };
        } catch (err) {
          // Handle VLM failures gracefully – leave description as empty string
          return { segmentId: segment.id, description: '', error: err.message };
        }
      }),
    );

    // 3. Merge VLM descriptions back into segments
    const descriptionMap = {};
    vlmResults.forEach(({ segmentId, description }) => {
      descriptionMap[segmentId] = description;
    });

    segments.forEach((segment) => {
      segment.description = descriptionMap[segment.id] || '';
    });
  } else {
    // No API key – leave descriptions as empty strings
    segments.forEach((segment) => {
      segment.description = '';
    });
  }

  // 4. Build sessionData object for exporter
  const sessionData = {
    segments,
    name: skillName || session.sessionId || 'unnamed-skill',
    description: skillDescription || 'No description provided',
  };

  // 5. Call skill exporter to generate SKILL.md string
  const skillMarkdown = generateSkillMarkdown(sessionData, {
    skillName,
    browser_session: browserSession,
  });

  // 6. Return full result
  return {
    segments,
    skillMarkdown,
    outputPath: null,
  };
}

module.exports = { runPipeline };
