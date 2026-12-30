import "server-only";
import { UserError } from "./action-result";
import { NAME_PART_MAX, shortName, tidyName, usernameFrom } from "./names";

/** Checks a first and last name and works out what follows from them: the name others see, and the username. */
export function cleanNames(first: string | null | undefined, last: string | null | undefined) {
  const firstName = tidyName(first), lastName = tidyName(last);
  if (!firstName || !lastName) throw new UserError("Enter both a first and a last name.");
  if (firstName.length > NAME_PART_MAX || lastName.length > NAME_PART_MAX) throw new UserError("Names are at most 40 characters each.");
  if (!/\p{L}/u.test(firstName) || !/^\p{L}/u.test(lastName)) throw new UserError("Names need letters, and a last name starts with one.");
  return { firstName, lastName, name: shortName(firstName, lastName), username: usernameFrom(firstName) };
}
