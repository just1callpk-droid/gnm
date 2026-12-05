'use client';

import { useEffect, useState } from 'react';
import type { OrderFilters, OrderIndexResult } from './OrdersIndex';
import type { ProductFilters, ProductIndexResult } from './ProductsIndex';
import {
  Card, Icon, OrderStatusBadge, PageHeader, PaymentBadge, SkeletonRows, money, shortDate, todayIso, type AdminRequest, type IconName,
} from './ui';

interface Snapshot {
  orders: OrderIndexResult | null;
  deliveringToday: number | null;
  products: ProductIndexResult | null;
}

export function Overview({
  request, permissions, userName, onOrders, onProducts, onOpenOrder,
}: {
  request: AdminRequest;
  permissions: string[];
  userName: string;
  onOrders: (filters: Partial<OrderFilters>) => void;
  onProducts: (filters: Partial<ProductFilters>) => void;
  onOpenOrder: (id: string) => void;
}) {
  const canOrders = permissions.includes('orders.view');
  const canCatalog = permissions.includes('catalog.view');
  const [snapshot, setSnapshot] = useState<Snapshot>({ orders: null, deliveringToday: null, products: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const failSoft = <T,>(promise: Promise<T>) => promise.catch(() => null);
    void Promise.all([
      canOrders ? failSoft(request<OrderIndexResult>('/admin/orders/search?pageSize=8')) : Promise.resolve(null),
      canOrders ? failSoft(request<OrderIndexResult>(`/admin/orders/search?pageSize=1&deliveryDate=${todayIso()}`)) : Promise.resolve(null),
      canCatalog ? failSoft(request<ProductIndexResult>('/admin/products/search?pageSize=1')) : Promise.resolve(null),
    ]).then(([orders, today, products]) => {
      if (cancelled) return;
      setSnapshot({ orders, deliveringToday: today?.total ?? null, products });
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [canCatalog, canOrders, request]);

  const counts = snapshot.orders?.counts;
  const tiles: Array<{ label: string; value: number | null | undefined; icon: IconName; hint: string; tone?: 'critical'; onClick: () => void; show: boolean }> = [
    { label: 'Orders to fulfill', value: counts?.unfulfilled, icon: 'orders', hint: 'Confirmed or being prepared', onClick: () => onOrders({ view: 'unfulfilled' }), show: canOrders },
    { label: 'Delivering today', value: snapshot.deliveringToday, icon: 'truck', hint: 'Scheduled for today', onClick: () => onOrders({ deliveryDate: todayIso(), sort: 'delivery-asc' }), show: canOrders },
    { label: 'Awaiting payment', value: counts?.unpaid, icon: 'pricing', hint: 'Online payments not received', onClick: () => onOrders({ view: 'unpaid' }), show: canOrders },
    { label: 'Needs attention', value: counts?.attention, icon: 'alert', hint: 'Payment or stock problems', tone: 'critical', onClick: () => onOrders({ view: 'attention' }), show: canOrders },
    { label: 'Active products', value: snapshot.products?.counts.ACTIVE, icon: 'products', hint: 'Visible on the storefront', onClick: () => onProducts({ status: 'ACTIVE' }), show: canCatalog },
    { label: 'Draft products', value: snapshot.products?.counts.DRAFT, icon: 'content', hint: 'Not yet published', onClick: () => onProducts({ status: 'DRAFT' }), show: canCatalog },
  ];
  const firstName = userName.split(' ')[0];
  const hour = new Date().getHours();
  const greeting = `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}${firstName ? `, ${firstName}` : ''}`;

  return (
    <div className="adm-page wide">
      <PageHeader title={greeting} subtitle="Here's what needs your attention today." />
      <div className="adm-kpis">
        {tiles.filter((tile) => tile.show).map((tile) => (
          <button key={tile.label} type="button" className={tile.tone === 'critical' && tile.value ? 'adm-kpi is-critical' : 'adm-kpi'} onClick={tile.onClick}>
            <span className="adm-kpi-icon"><Icon name={tile.icon} size={18} /></span>
            <span className="adm-kpi-label">{tile.label}</span>
            <strong>{loading ? <span className="adm-skeleton short" /> : (tile.value ?? 0).toLocaleString('en')}</strong>
            <small>{tile.hint}</small>
          </button>
        ))}
      </div>
      {canOrders ? (
        <Card title="Recent orders" flush actions={<button type="button" className="adm-link" onClick={() => onOrders({})}>View all orders</button>}>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th className="adm-num">Total</th><th>Payment</th><th>Fulfillment</th></tr></thead>
              <tbody>
                {loading ? <SkeletonRows columns={6} rows={5} /> : null}
                {(snapshot.orders?.items ?? []).map((row) => (
                  <tr key={row.id} className="is-clickable" onClick={() => onOpenOrder(row.id)}>
                    <td><button type="button" className="adm-row-link plain" onClick={(event) => { event.stopPropagation(); onOpenOrder(row.id); }}><strong>#{row.number.replace(/^GNM-/, '')}</strong></button></td>
                    <td className="adm-subdued">{shortDate(row.createdAt, true)}</td>
                    <td>{row.customerName}</td>
                    <td className="adm-num">{money(row.totalMinor, row.currency)}</td>
                    <td><PaymentBadge status={row.paymentStatus} provider={row.paymentProvider} /></td>
                    <td><OrderStatusBadge status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && !snapshot.orders?.items.length ? <p className="adm-empty-inline">No orders yet. New storefront orders appear here.</p> : null}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
