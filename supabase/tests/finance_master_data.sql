do $$
begin
  if (select count(*) from pg_policies where schemaname='public' and tablename='bank_accounts' and policyname like 'bank_accounts_scoped_%')<>4 then
    raise exception 'Bank account company-scope policies incomplete';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='exchange_rates' and policyname like 'exchange_rates_tenant_%')<>4 then
    raise exception 'Exchange rate tenant policies incomplete';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='tax_codes' and policyname like 'tax_codes_tenant_%')<>4 then
    raise exception 'Tax code tenant policies incomplete';
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.exchange_rates'::regclass and conname='exchange_rates_tenant_id_base_currency_quote_currency_rate__key') then
    raise exception 'Dated exchange rate uniqueness constraint missing';
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.tax_codes'::regclass and conname='tax_codes_tenant_id_code_key') then
    raise exception 'Tax code uniqueness constraint missing';
  end if;
end;
$$;
