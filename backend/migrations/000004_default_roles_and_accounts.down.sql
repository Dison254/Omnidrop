-- Revert seeded default admin & rider records.
DELETE FROM riders
 WHERE user_id IN (SELECT id FROM users WHERE lower(email) = 'rider@sparkdrop.co.ke');

DELETE FROM users
 WHERE lower(email) IN ('admin@sparkdrop.co.ke', 'rider@sparkdrop.co.ke');

DELETE FROM roles
 WHERE name IN ('customer', 'admin', 'rider');
