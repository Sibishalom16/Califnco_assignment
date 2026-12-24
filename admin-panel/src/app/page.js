'use client';

import { useEffect, useState } from 'react';
import { db } from '@/lib/firebase';
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  query,
  orderBy,
} from 'firebase/firestore';
import {
  ShoppingBag,
  Users,
  Wrench,
  CheckCircle,
  XCircle,
  IndianRupee,
  RefreshCw,
} from 'lucide-react';

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [dealers, setDealers] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Real-time Orders Listener (No refresh needed!)
    const ordersQ = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const unsubOrders = onSnapshot(ordersQ, (snap) => {
      setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });

    // 2. Real-time Dealers Listener
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const allUsers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setDealers(allUsers.filter((u) => u.role === 'Dealer'));
    });

    // 3. Real-time Service Bookings Listener
    const unsubServices = onSnapshot(collection(db, 'service_bookings'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setServices(list);
    });

    return () => {
      unsubOrders();
      unsubUsers();
      unsubServices();
    };
  }, []);

  const updateOrderStatus = async (orderId, newStatus) => {
    await updateDoc(doc(db, 'orders', orderId), { status: newStatus });
  };

  const handleDealerAction = async (userId, status) => {
    await updateDoc(doc(db, 'users', userId), {
      dealerStatus: status,
      updatedAt: new Date().toISOString(),
    });
    // Trigger backend FCM push if backend is running
    try {
      const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
      if (backendUrl) {
        await fetch(`${backendUrl}/api/admin/dealer-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, status }),
        });
      }
    } catch {
      // Firestore already updated
    }
  };

  const updateServiceStatus = async (serviceId, status) => {
    await updateDoc(doc(db, 'service_bookings', serviceId), { status });
  };

  const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  const pendingDealers = dealers.filter((d) => d.dealerStatus !== 'approved' && d.dealerStatus !== 'rejected').length;
  const openServices = services.filter((s) => s.status !== 'Completed').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-cyan-400">Califnco Admin Panel</h1>
            <p className="text-xs text-slate-400">Live Firestore Sync • Water Purifier E-Commerce</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Live Sync Active
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="Total Orders" value={orders.length} icon={<ShoppingBag className="w-5 h-5 text-cyan-400" />} />
          <StatCard title="Total Revenue" value={`₹${totalRevenue.toLocaleString('en-IN')}`} icon={<IndianRupee className="w-5 h-5 text-emerald-400" />} />
          <StatCard title="Pending Dealers" value={pendingDealers} icon={<Users className="w-5 h-5 text-amber-400" />} />
          <StatCard title="Open Service Requests" value={openServices} icon={<Wrench className="w-5 h-5 text-purple-400" />} />
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-2 border-b border-slate-800 pb-3">
          <TabButton active={activeTab === 'orders'} onClick={() => setActiveTab('orders')} label={`Orders (${orders.length})`} />
          <TabButton active={activeTab === 'dealers'} onClick={() => setActiveTab('dealers')} label={`Dealers (${dealers.length})`} />
          <TabButton active={activeTab === 'services'} onClick={() => setActiveTab('services')} label={`Service Desk (${services.length})`} />
        </div>

        {/* ORDERS TAB */}
        {activeTab === 'orders' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-800/70 text-slate-300 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Customer / Dealer</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {loading ? (
                    <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-400">Loading live orders...</td></tr>
                  ) : orders.length === 0 ? (
                    <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-400">No orders yet. Place an order from the mobile app to see it appear live!</td></tr>
                  ) : (
                    orders.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono text-xs text-cyan-300">{order.orderId || order.id}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{order.userName || 'Customer'}</div>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full ${order.role === 'Dealer' ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-700 text-slate-300'}`}>
                            {order.role || 'Customer'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {order.items?.length || 0} item(s)
                        </td>
                        <td className="px-4 py-3 font-semibold text-emerald-400">
                          ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs px-2 py-1 rounded bg-emerald-500/15 text-emerald-400">
                            {order.paymentStatus || 'Paid'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={order.status || 'Confirmed'}
                            onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                            className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                          >
                            <option value="Confirmed">Confirmed</option>
                            <option value="Packed">Packed</option>
                            <option value="Shipped">Shipped</option>
                            <option value="Delivered">Delivered</option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DEALERS TAB */}
        {activeTab === 'dealers' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-800/70 text-slate-300 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {dealers.length === 0 ? (
                    <tr><td colSpan="4" className="px-4 py-8 text-center text-slate-400">No dealer applications yet.</td></tr>
                  ) : (
                    dealers.map((dealer) => (
                      <tr key={dealer.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-medium">{dealer.name || 'Dealer'}</td>
                        <td className="px-4 py-3 text-slate-300">{dealer.email}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full capitalize ${
                            dealer.dealerStatus === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : dealer.dealerStatus === 'rejected'
                              ? 'bg-rose-500/20 text-rose-400'
                              : 'bg-amber-500/20 text-amber-400'
                          }`}>
                            {dealer.dealerStatus || 'pending'}
                          </span>
                        </td>
                        <td className="px-4 py-3 flex gap-2">
                          <button
                            onClick={() => handleDealerAction(dealer.id, 'approved')}
                            className="flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-medium"
                          >
                            <CheckCircle className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            onClick={() => handleDealerAction(dealer.id, 'rejected')}
                            className="flex items-center gap-1 px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-xs font-medium"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SERVICE DESK TAB */}
        {activeTab === 'services' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-800/70 text-slate-300 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Service Type</th>
                    <th className="px-4 py-3">Date / Notes</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {services.length === 0 ? (
                    <tr><td colSpan="4" className="px-4 py-8 text-center text-slate-400">No service bookings yet.</td></tr>
                  ) : (
                    services.map((srv) => (
                      <tr key={srv.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-medium">{srv.userName || srv.userEmail}</td>
                        <td className="px-4 py-3 text-cyan-300">{srv.serviceType || 'RO Maintenance'}</td>
                        <td className="px-4 py-3 text-slate-300 text-xs">
                          <div>{srv.preferredDate}</div>
                          <div className="text-slate-400">{srv.notes}</div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={srv.status || 'Pending'}
                            onChange={(e) => updateServiceStatus(srv.id, e.target.value)}
                            className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Assigned">Assigned</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function StatCard({ title, value, icon }) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
      <div>
        <p className="text-xs text-slate-400">{title}</p>
        <p className="text-2xl font-bold mt-1">{value}</p>
      </div>
      <div className="p-3 bg-slate-800 rounded-lg">{icon}</div>
    </div>
  );
}

function TabButton({ active, onClick, label }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
        active
          ? 'bg-cyan-500 text-slate-950'
          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
      }`}
    >
      {label}
    </button>
  );
}