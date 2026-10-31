import { allergyState, ALLERGY_NONE_TEXT, ALLERGY_UNAVAILABLE_TEXT } from './allergyState';

describe('allergyState', () => {
  it('shows the text', () => expect(allergyState({ allergies: ' Sulfa drugs ' })).toEqual({ kind: 'text', text: 'Sulfa drugs' }));
  it.each([[null], [''], ['   ']])('none recorded for %p', v => {
    expect(allergyState({ allergies: v })).toEqual({ kind: 'none', text: ALLERGY_NONE_TEXT });
  });
  it('unavailable when the field is absent', () => {
    expect(allergyState({ firstName: 'A' })).toEqual({ kind: 'unavailable', text: ALLERGY_UNAVAILABLE_TEXT });
  });
  it('unavailable when the lookup failed', () => {
    expect(allergyState(null).kind).toBe('unavailable');
    expect(allergyState(undefined).kind).toBe('unavailable');
  });
});
