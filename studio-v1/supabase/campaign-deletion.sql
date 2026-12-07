-- Allow workspace administrators to permanently delete campaign plans.
-- Linked posts are preserved and unlinked by the existing ON DELETE SET NULL
-- foreign key in workspace.sql.

grant delete on public.studio_campaigns to authenticated;

drop policy if exists "Admins can delete campaigns" on public.studio_campaigns;
create policy "Admins can delete campaigns"
on public.studio_campaigns
for delete
to authenticated
using (studio_private.studio_role() = 'admin');
