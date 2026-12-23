-- Execute as a single DDL statement in the retained schema. A restricted
-- definer needs SELECT and DELETE on inquiries and INSERT on removals and
-- EXECUTE on this routine.
-- The maintenance connection gets EXECUTE on this routine only.
CREATE PROCEDURE expire_sms(IN target BINARY(32))
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  DELETE FROM sms_inquiries
    WHERE messageKey=target AND
      UNIX_TIMESTAMP(receivedAt) <= UNIX_TIMESTAMP(CURRENT_TIMESTAMP(6)) - 2592000;
  IF ROW_COUNT()=1 THEN
    INSERT INTO sms_removed(messageKey) VALUES (target);
  END IF;
  COMMIT;
END
