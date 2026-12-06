/**
 * Marks an English text that reaches t() later, through a variable: a table of
 * labels, a constant, a message passed as a prop. It returns the text unchanged;
 * tests/greek.test.ts finds these marked texts like t() texts and fails when one has no Greek.
 * (The name follows gettext's N_ for "translate later".)
 */
export const N_ = <T extends string>(text: T): T => text;
