import { speakableText, splitForSpeech } from './useSpeech';

test('speakableText drops markdown marks and link targets', () => {
  expect(speakableText('**Your LDL** is `high`. See [the report](https://x.y/z).'))
    .toBe('Your LDL is high. See the report.');
});

test('splitForSpeech keeps a short reply whole', () => {
  expect(splitForSpeech('Please rest. Drink water.')).toEqual(['Please rest. Drink water.']);
});

test('splitForSpeech breaks a long reply at sentences, each piece within the 1,500-character limit', () => {
  const sentence = 'This is one sentence of the reply. ';
  const chunks = splitForSpeech(sentence.repeat(120).trim());
  expect(chunks.length).toBeGreaterThan(1);
  chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(1400));
  expect(chunks.join(' ').split('. ').length).toBe(120);
});

test('splitForSpeech splits one endless sentence rather than exceed the limit', () => {
  const chunks = splitForSpeech('a'.repeat(3000));
  expect(chunks.every((c) => c.length <= 1400)).toBe(true);
  expect(chunks.join('').length).toBe(3000);
});
