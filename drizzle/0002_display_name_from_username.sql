-- Accounts with a login now show their username, first letter upper-cased.
-- Skips any account whose new name would collide with another person's name.
UPDATE `users`
SET `name` = upper(substr(`username`, 1, 1)) || substr(`username`, 2)
WHERE `username` IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM `users` AS `other`
    WHERE `other`.`id` <> `users`.`id` AND lower(`other`.`name`) = lower(`users`.`username`)
  );
