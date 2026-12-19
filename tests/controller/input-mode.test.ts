import { describe, expect, it } from 'vitest';
import { chooseInputMode, classifyTouch } from '../../src/controller/input-mode.ts';

describe('chooseInputMode', () => {
  it('granted + sample -> motion', () => {
    expect(chooseInputMode({ hasMotionApi: true, permission: 'granted', sawSampleWithin1s: true })).toBe('motion');
  });
  it('denied -> touch', () => {
    expect(chooseInputMode({ hasMotionApi: true, permission: 'denied', sawSampleWithin1s: true })).toBe('touch');
  });
  it('not-needed with no sample (desktop) -> touch', () => {
    expect(chooseInputMode({ hasMotionApi: true, permission: 'not-needed', sawSampleWithin1s: false })).toBe('touch');
  });
  it('not-needed with sample (Android) -> motion', () => {
    expect(chooseInputMode({ hasMotionApi: true, permission: 'not-needed', sawSampleWithin1s: true })).toBe('motion');
  });
  it('no API -> touch', () => {
    expect(chooseInputMode({ hasMotionApi: false, permission: 'not-needed', sawSampleWithin1s: true })).toBe('touch');
  });
  it('error -> touch', () => {
    expect(chooseInputMode({ hasMotionApi: true, permission: 'error', sawSampleWithin1s: true })).toBe('touch');
  });
});

describe('classifyTouch', () => {
  it('tap is flat', () => {
    expect(classifyTouch(0, 100)).toBe('flat');
  });
  it('slow swipe up is lob', () => {
    expect(classifyTouch(-120, 400)).toBe('lob');
  });
  it('slow swipe down is slice', () => {
    expect(classifyTouch(120, 400)).toBe('slice');
  });
  it('fast swipe is topspin', () => {
    expect(classifyTouch(-300, 100)).toBe('topspin');
    expect(classifyTouch(300, 100)).toBe('topspin');
  });
});
