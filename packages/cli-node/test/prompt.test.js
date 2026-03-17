/**
 * Tests for the prompt builder.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../src/prompt.js';

describe('buildPrompt', () => {

  it('should build a prompt with system and user messages', () => {
    const error = 'TypeError: something went wrong';
    const detection = { language: 'unknown', framework: null };

    const result = buildPrompt(error, detection);

    assert.ok(result.system);
    assert.ok(result.user);
    assert.ok(result.system.includes('ErrPilot'));
    assert.ok(result.user.includes(error));
  });

  it('should include language context when detected', () => {
    const error = 'TypeError: bad operand';
    const detection = { language: 'python', framework: null };

    const result = buildPrompt(error, detection);

    assert.ok(result.system.includes('python'));
  });

  it('should include framework context when detected', () => {
    const error = 'django error';
    const detection = { language: 'python', framework: 'django' };

    const result = buildPrompt(error, detection);

    assert.ok(result.system.includes('python'));
    assert.ok(result.system.includes('django'));
  });

  it('should include plugin context when provided', () => {
    const error = 'TypeError: bad';
    const detection = { language: 'python', framework: null };
    const pluginContext = 'Error Type: TypeError\nDescription: A type mismatch error';

    const result = buildPrompt(error, detection, pluginContext);

    assert.ok(result.system.includes(pluginContext));
  });

  it('should not include language context for unknown', () => {
    const error = 'something broke';
    const detection = { language: 'unknown', framework: null };

    const result = buildPrompt(error, detection);

    assert.ok(!result.system.includes('The error is from'));
  });

  it('should include structured output format instructions', () => {
    const error = 'test error';
    const detection = { language: 'unknown', framework: null };

    const result = buildPrompt(error, detection);

    assert.ok(result.system.includes('❌ Error Detected:'));
    assert.ok(result.system.includes('🧠 What it means:'));
    assert.ok(result.system.includes('💡 Fix:'));
  });
});
