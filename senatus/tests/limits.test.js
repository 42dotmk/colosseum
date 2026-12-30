import assert from 'node:assert/strict';
import { test } from 'node:test';
import { executionLimits } from '../src/utils/limits.ts';

const language = { defaultMaxCpuTime: 3, defaultMaxMemory: 128 };

test('limits: the problem decides, each limit on its own', () => {
  assert.deepEqual(executionLimits({ maxCpuTime: 0.5, maxMemory: 64 }, language), {
    maxCpuTime: 0.5,
    maxMemory: 64,
  });
  assert.deepEqual(executionLimits({ maxCpuTime: 8, maxMemory: null }, language), {
    maxCpuTime: 8,
    maxMemory: 128,
  });
});

test('limits: without any, the defaults of the platform are sent', () => {
  assert.deepEqual(executionLimits({ maxCpuTime: null }, language), {
    maxCpuTime: 3,
    maxMemory: 128,
  });
  assert.deepEqual(executionLimits({}, {}), { maxCpuTime: 5, maxMemory: 256 });
});
