begin;

drop policy if exists photo_studio_packages_manager_write on public.photo_studio_packages;
create policy photo_studio_packages_manager_insert on public.photo_studio_packages
for insert to authenticated with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_packages.business_id and m.module_key='photo_studio' and m.is_enabled)
);
create policy photo_studio_packages_manager_update on public.photo_studio_packages
for update to authenticated using (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_packages.business_id and m.module_key='photo_studio' and m.is_enabled)
) with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_packages.business_id and m.module_key='photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_bookings_manager_write on public.photo_studio_bookings;
create policy photo_studio_bookings_manager_insert on public.photo_studio_bookings
for insert to authenticated with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_bookings.business_id and m.module_key='photo_studio' and m.is_enabled)
);
create policy photo_studio_bookings_manager_update on public.photo_studio_bookings
for update to authenticated using (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_bookings.business_id and m.module_key='photo_studio' and m.is_enabled)
) with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_bookings.business_id and m.module_key='photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_equipment_manager_write on public.photo_studio_equipment;
create policy photo_studio_equipment_manager_insert on public.photo_studio_equipment
for insert to authenticated with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_equipment.business_id and m.module_key='photo_studio' and m.is_enabled)
);
create policy photo_studio_equipment_manager_update on public.photo_studio_equipment
for update to authenticated using (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_equipment.business_id and m.module_key='photo_studio' and m.is_enabled)
) with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_equipment.business_id and m.module_key='photo_studio' and m.is_enabled)
);

revoke delete on public.photo_studio_packages,public.photo_studio_bookings,public.photo_studio_equipment from authenticated;

drop policy if exists photo_studio_gallery_manager_update on public.photo_studio_gallery_items;
create policy photo_studio_gallery_manager_update on public.photo_studio_gallery_items
for update to authenticated using (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_gallery_items.business_id and m.module_key='photo_studio' and m.is_enabled)
) with check (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_gallery_items.business_id and m.module_key='photo_studio' and m.is_enabled)
);
drop policy if exists photo_studio_gallery_manager_delete on public.photo_studio_gallery_items;
create policy photo_studio_gallery_manager_delete on public.photo_studio_gallery_items
for delete to authenticated using (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_gallery_items.business_id and m.module_key='photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_storage_manager_delete on storage.objects;
create policy photo_studio_storage_manager_delete on storage.objects
for delete to authenticated using (
  bucket_id='klt-photo-studio'
  and exists(
    select 1 from public.businesses b
    where b.id::text=(storage.foldername(name))[1]
      and public.has_business_role(b.id,array['owner','admin','manager']::public.business_role[])
      and exists(select 1 from public.business_industry_modules m where m.business_id=b.id and m.module_key='photo_studio' and m.is_enabled)
  )
);
commit;