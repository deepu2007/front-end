// src/utils/avatarTint.js
//
// Picks one of the shared `.avatar--tN` tint classes defined in index.css.
//
// Deterministic on the name so a given patient keeps the same colour between
// visits and between screens (a patient who is blue in the list is blue in
// their appointment row too). Replaces the hardcoded six-hex palette that used
// to live in the doctor portal's private stylesheet — tints are tokens now, so
// they stay in step with the rest of the design system.

const TINT_COUNT = 5;

export default function avatarTint(name = '') {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return `avatar--t${(sum % TINT_COUNT) + 1}`;
}
