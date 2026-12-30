import "server-only";
import { UserError } from "./action-result";
import { lastNameRequired } from "./settings";
import { NAME_PART_MAX, shortName, tidyName, usernameFrom } from "./names";

/**
 * Checks a first and last name and works out what follows from them: the name others see, and the username.
 * Whether the last name may be left out is an admin's choice; someone without one has null there.
 */
export function cleanNames(first: string | null | undefined, last: string | null | undefined, needLast = lastNameRequired()) {
  const firstName = tidyName(first), lastName = tidyName(last);
  if (needLast && (!firstName || !lastName)) throw new UserError("Enter both a first and a last name.");
  if (!firstName) throw new UserError("Enter a first name.");
  if (firstName.length > NAME_PART_MAX || lastName.length > NAME_PART_MAX) throw new UserError("Names are at most 40 characters each.");
  if (!/\p{L}/u.test(firstName) || (lastName && !/^\p{L}/u.test(lastName))) throw new UserError("Names need letters, and a last name starts with one.");
  return { firstName, lastName: lastName || null, name: shortName(firstName, lastName), username: usernameFrom(firstName) };
}
