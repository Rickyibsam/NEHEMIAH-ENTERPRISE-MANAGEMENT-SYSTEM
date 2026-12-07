-- Run with Supabase SQL editor in a test transaction context.
-- This test uses a historical, uniquely tagged pair and deletes its fixtures.
do $$
declare
  v_tenant uuid;
  v_rate numeric;
begin
  select id into v_tenant from public.tenants order by created_at limit 1;
  if v_tenant is null then raise exception 'No tenant is available for the FX test'; end if;

  insert into public.exchange_rates(tenant_id,base_currency,quote_currency,rate_date,rate,source)
  values
    (v_tenant,'USD','EUR','1900-01-01',0.9,'automated-unit-test'),
    (v_tenant,'USD','EUR','1900-01-02',1.1,'automated-unit-test'),
    (v_tenant,'GBP','EUR','1900-01-01',0.5,'automated-unit-test'),
    (v_tenant,'GBP','EUR','1900-01-02',0.25,'automated-unit-test');

  v_rate := private.resolve_exchange_rate(v_tenant,'USD','EUR','1900-01-01','1900-01-02','average');
  if abs(v_rate-1.0)>0.00000001 then raise exception 'Direct average rate expected 1.0, got %',v_rate; end if;

  v_rate := private.resolve_exchange_rate(v_tenant,'USD','EUR','1900-01-01','1900-01-02','closing');
  if abs(v_rate-1.1)>0.00000001 then raise exception 'Direct closing rate expected 1.1, got %',v_rate; end if;

  v_rate := private.resolve_exchange_rate(v_tenant,'EUR','GBP','1900-01-01','1900-01-02','average');
  if abs(v_rate-3.0)>0.00000001 then raise exception 'Inverse average rate expected 3.0, got %',v_rate; end if;

  v_rate := private.resolve_exchange_rate(v_tenant,'EUR','USD','1900-01-01','1900-01-02','closing');
  if abs(v_rate-(1/1.1::numeric))>0.00000001 then raise exception 'Inverse closing rate mismatch: %',v_rate; end if;

  v_rate := private.resolve_exchange_rate(v_tenant,'USD','USD','1900-01-01','1900-01-02','closing');
  if v_rate<>1 then raise exception 'Same-currency rate must be 1, got %',v_rate; end if;

  delete from public.exchange_rates where tenant_id=v_tenant and source='automated-unit-test';
end $$;
