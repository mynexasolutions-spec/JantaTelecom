create table public.razorpay_orders (
  application_order_id text primary key references public.service_applications(order_id),
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  status text not null default 'creating' check (status in ('creating', 'created', 'paid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.razorpay_orders enable row level security;
revoke all on public.razorpay_orders from public, anon, authenticated;
grant all on public.razorpay_orders to service_role;

create or replace function public.confirm_razorpay_payment(
  p_gateway_order_id text, p_payment_id text, p_amount bigint, p_currency text
) returns text language plpgsql security invoker set search_path = public as $$
declare v_order public.razorpay_orders%rowtype;
begin
  select * into v_order from public.razorpay_orders where razorpay_order_id = p_gateway_order_id for update;
  if not found or v_order.amount_paise <> p_amount or v_order.currency <> p_currency then
    raise exception 'Payment does not match a recorded order';
  end if;
  if v_order.status = 'paid' and v_order.razorpay_payment_id <> p_payment_id then
    raise exception 'Order already has a different payment';
  end if;
  update public.razorpay_orders set status = 'paid', razorpay_payment_id = p_payment_id, updated_at = now()
    where application_order_id = v_order.application_order_id;
  update public.service_applications set payment_status = 'PAID', payment_method = 'Razorpay',
    payment_txn_id = p_payment_id,
    status = case when status = 'PENDING_PAYMENT' then 'PAID_PENDING_VERIFICATION' else status end,
    updated_at = now() where order_id = v_order.application_order_id;
  return v_order.application_order_id;
end;
$$;
revoke all on function public.confirm_razorpay_payment(text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.confirm_razorpay_payment(text, text, bigint, text) to service_role;
