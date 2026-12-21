-- La fonction publique ne lit que l'identité du demandeur. Le contrôle
-- privilégié reste dans agai_private.current_access().
begin;
set local lock_timeout = '2s';
alter function public.agai_notification_actor() security invoker;
commit;
