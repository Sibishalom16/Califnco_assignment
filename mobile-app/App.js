import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  Alert,
  ActivityIndicator,
  Modal,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  addDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ShoppingBag,
  ShoppingCart,
  Package,
  Wrench,
  MapPin,
  LogOut,
  Plus,
  Minus,
  Search,
} from 'lucide-react-native';
import { auth, db } from './src/firebase';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function App() {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Auth form
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Customer');

  // Navigation & Data
  const [tab, setTab] = useState('shop');
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);

  // Checkout & Address
  const [address, setAddress] = useState('');
  const [locLoading, setLocLoading] = useState(false);
  const [razorpayHtml, setRazorpayHtml] = useState(null);
  const [paying, setPaying] = useState(false);

  // Service Booking
  const [serviceType, setServiceType] = useState('RO Filter Replacement');
  const [preferredDate, setPreferredDate] = useState('2026-12-26');
  const [serviceNotes, setServiceNotes] = useState('');

  // Listen to Auth State
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const snap = await getDoc(doc(db, 'users', u.uid));
        if (snap.exists()) {
          setUserProfile(snap.data());
        }
      } else {
        setUserProfile(null);
      }
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // Real-time Profile Listener (for instant Dealer Approval sync!)
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid), (snap) => {
      if (snap.exists()) setUserProfile(snap.data());
    });
    return unsub;
  }, [user]);

  // Real-time Products & User Orders
  useEffect(() => {
    if (!user) return;
    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const ordersQ = query(collection(db, 'orders'), where('userId', '==', user.uid));
    const unsubOrders = onSnapshot(ordersQ, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setOrders(list);
    });

    return () => {
      unsubProducts();
      unsubOrders();
    };
  }, [user]);

  // Auth Handler
  const handleAuth = async () => {
    if (!email || !password) return Alert.alert('Error', 'Enter email and password');
    try {
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await setDoc(doc(db, 'users', cred.user.uid), {
          uid: cred.user.uid,
          name: name.trim() || 'User',
          email: email.trim(),
          role,
          dealerStatus: role === 'Dealer' ? 'pending' : 'approved',
          createdAt: new Date().toISOString(),
        });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      Alert.alert('Auth Error', err.message);
    }
  };

  const isApprovedDealer =
    userProfile?.role === 'Dealer' && userProfile?.dealerStatus === 'approved';

  const getPrice = (item) => {
    if (isApprovedDealer) {
      return Number(item.wholesalePrice || item.dealerPrice || Math.round((item.price || 1000) * 0.75));
    }
    return Number(item.retailPrice || item.price || 1000);
  };

  // Cart Helpers
  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) => (c.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { ...item, qty: 1 }];
    });
  };

  const updateQty = (id, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const cartTotal = cart.reduce((sum, item) => sum + getPrice(item) * item.qty, 0);

  // GPS Location Picker
  const fetchGPSAddress = async () => {
    try {
      setLocLoading(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Allow location permission to auto-fill address.');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({});
      const geo = await Location.reverseGeocodeAsync({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      });
      if (geo.length > 0) {
        const g = geo[0];
        setAddress(`${g.name || ''}, ${g.street || ''}, ${g.city || ''}, ${g.region || ''} - ${g.postalCode || ''}`);
      } else {
        setAddress(`Lat: ${loc.coords.latitude.toFixed(4)}, Lng: ${loc.coords.longitude.toFixed(4)}`);
      }
    } catch (err) {
      Alert.alert('Location Error', err.message);
    } finally {
      setLocLoading(false);
    }
  };

  // Start Razorpay Checkout
  const startCheckout = async () => {
    if (cart.length === 0) return Alert.alert('Cart Empty', 'Add products first.');
    if (!address.trim()) return Alert.alert('Address Required', 'Enter or pick your delivery address.');

    try {
      setPaying(true);
      const res = await fetch(`${BACKEND_URL}/api/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: cartTotal }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to create order');

      const html = `
        <!DOCTYPE html>
        <html>
          <head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
          <body style="background:#0f172a;display:flex;justify-content:center;align-items:center;height:100vh;color:white;font-family:sans-serif;">
            <p>Opening Razorpay Checkout...</p>
            <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
            <script>
              var options = {
                key: "${data.keyId}",
                amount: "${data.amount}",
                currency: "${data.currency}",
                name: "Califnco Water Purifiers",
                description: "Order Payment",
                order_id: "${data.orderId}",
                prefill: {
                  name: "${userProfile?.name || 'Customer'}",
                  email: "${user?.email || ''}"
                },
                theme: { color: "#06b6d4" },
                handler: function (response) {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ status: "success", response }));
                },
                modal: {
                  ondismiss: function () {
                    window.ReactNativeWebView.postMessage(JSON.stringify({ status: "cancelled" }));
                  }
                }
              };
              var rzp = new Razorpay(options);
              rzp.open();
            </script>
          </body>
        </html>
      `;
      setRazorpayHtml(html);
    } catch (err) {
      Alert.alert('Checkout Error', err.message);
    } finally {
      setPaying(false);
    }
  };

  // Handle Razorpay WebView Callback
  const handleWebViewMessage = async (event) => {
    const msg = JSON.parse(event.nativeEvent.data);
    setRazorpayHtml(null);

    if (msg.status === 'cancelled') {
      return Alert.alert('Payment Cancelled', 'You closed the payment window.');
    }

    if (msg.status === 'success') {
      try {
        const verifyRes = await fetch(`${BACKEND_URL}/api/payments/verify-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...msg.response,
            orderDetails: {
              userId: user.uid,
              userName: userProfile?.name || 'Customer',
              userEmail: user.email,
              role: userProfile?.role || 'Customer',
              items: cart.map((c) => ({
                id: c.id,
                name: c.name,
                qty: c.qty,
                price: getPrice(c),
              })),
              totalAmount: cartTotal,
              address: { fullAddress: address },
            },
          }),
        });
        const verifyData = await verifyRes.json();
        if (verifyData.success) {
          setCart([]);
          Alert.alert('Order Confirmed! 🎉', `Order ID: ${verifyData.orderId}`);
          setTab('orders');
        } else {
          Alert.alert('Verification Failed', verifyData.error || 'Try again.');
        }
      } catch (err) {
        Alert.alert('Error', err.message);
      }
    }
  };

  // Submit Service Booking
  const submitService = async () => {
    if (!address.trim()) return Alert.alert('Address Required', 'Enter your service address.');
    try {
      await addDoc(collection(db, 'service_bookings'), {
        userId: user.uid,
        userName: userProfile?.name || 'Customer',
        userEmail: user.email,
        serviceType,
        preferredDate,
        notes: `${serviceNotes} | Address: ${address}`,
        status: 'Pending',
        createdAt: new Date().toISOString(),
      });
      setServiceNotes('');
      Alert.alert('Service Booked ✅', 'Our technician will contact you soon!');
    } catch (err) {
      Alert.alert('Error', err.message);
    }
  };

  if (authLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#06b6d4" />
      </View>
    );
  }

  // AUTH SCREEN
  if (!user) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <ScrollView contentContainerStyle={styles.authBox}>
          <Text style={styles.brand}>Califnco</Text>
          <Text style={styles.subtitle}>Pure Water • Smart E-Commerce</Text>

          {isRegister && (
            <>
              <TextInput
                style={styles.input}
                placeholder="Full Name"
                placeholderTextColor="#64748b"
                value={name}
                onChangeText={setName}
              />
              <View style={styles.roleRow}>
                {['Customer', 'Dealer'].map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[styles.roleBtn, role === r && styles.roleBtnActive]}
                    onPress={() => setRole(r)}
                  >
                    <Text style={[styles.roleText, role === r && styles.roleTextActive]}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor="#64748b"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor="#64748b"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleAuth}>
            <Text style={styles.primaryBtnText}>{isRegister ? 'Create Account' : 'Sign In'}</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setIsRegister(!isRegister)} style={{ marginTop: 16 }}>
            <Text style={styles.linkText}>
              {isRegister ? 'Already have an account? Sign In' : "Don't have an account? Register"}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // DEALER PENDING APPROVAL SCREEN
  if (userProfile?.role === 'Dealer' && userProfile?.dealerStatus !== 'approved') {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.brand}>Dealer Approval Pending</Text>
        <Text style={[styles.subtitle, { textAlign: 'center', paddingHorizontal: 24, marginTop: 8 }]}>
          Status: {userProfile?.dealerStatus || 'pending'}. Ask Admin to approve your account in the Admin Panel to unlock wholesale pricing!
        </Text>
        <TouchableOpacity style={[styles.primaryBtn, { marginTop: 24, paddingHorizontal: 24 }]} onPress={() => signOut(auth)}>
          <Text style={styles.primaryBtnText}>Sign Out</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const filteredProducts = products.filter((p) =>
    (p.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.category || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Califnco</Text>
          <Text style={styles.headerSub}>
            {userProfile?.name} • {isApprovedDealer ? 'Dealer (Wholesale)' : 'Customer'}
          </Text>
        </View>
        <TouchableOpacity onPress={() => signOut(auth)}>
          <LogOut color="#f43f5e" size={20} />
        </TouchableOpacity>
      </View>

      {/* SHOP TAB */}
      {tab === 'shop' && (
        <View style={{ flex: 1 }}>
          <View style={styles.searchBox}>
            <Search color="#64748b" size={18} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search 52 purifiers & filters..."
              placeholderTextColor="#64748b"
              value={search}
              onChangeText={setSearch}
            />
          </View>
          <FlatList
            data={filteredProducts}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 14, paddingBottom: 80 }}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.catBadge}>{item.category || 'Purifier'}</Text>
                  <Text style={styles.prodName}>{item.name}</Text>
                  <Text style={styles.prodPrice}>₹{getPrice(item).toLocaleString('en-IN')}</Text>
                </View>
                <TouchableOpacity style={styles.addBtn} onPress={() => addToCart(item)}>
                  <Text style={styles.addBtnText}>+ Add</Text>
                </TouchableOpacity>
              </View>
            )}
          />
        </View>
      )}

      {/* CART TAB */}
      {tab === 'cart' && (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
          <Text style={styles.sectionTitle}>Your Cart ({cart.length})</Text>
          {cart.length === 0 ? (
            <Text style={styles.emptyText}>Cart is empty. Add items from Shop!</Text>
          ) : (
            cart.map((item) => (
              <View key={item.id} style={styles.card}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.prodName}>{item.name}</Text>
                  <Text style={styles.prodPrice}>₹{(getPrice(item) * item.qty).toLocaleString('en-IN')}</Text>
                </View>
                <View style={styles.qtyRow}>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(item.id, -1)}>
                    <Minus color="#fff" size={14} />
                  </TouchableOpacity>
                  <Text style={{ color: '#fff', fontWeight: 'bold', marginHorizontal: 10 }}>{item.qty}</Text>
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(item.id, 1)}>
                    <Plus color="#fff" size={14} />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}

          <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Delivery Address</Text>
          <TouchableOpacity style={styles.gpsBtn} onPress={fetchGPSAddress}>
            <MapPin color="#06b6d4" size={16} />
            <Text style={styles.gpsBtnText}>{locLoading ? 'Fetching GPS...' : 'Use Current GPS Location'}</Text>
          </TouchableOpacity>
          <TextInput
            style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
            multiline
            placeholder="Enter full delivery address..."
            placeholderTextColor="#64748b"
            value={address}
            onChangeText={setAddress}
          />

          <View style={styles.totalBox}>
            <Text style={{ color: '#94a3b8' }}>Total Payable</Text>
            <Text style={{ color: '#10b981', fontSize: 22, fontWeight: 'bold' }}>
              ₹{cartTotal.toLocaleString('en-IN')}
            </Text>
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={startCheckout} disabled={paying}>
            <Text style={styles.primaryBtnText}>
              {paying ? 'Initializing Razorpay...' : 'Pay with Razorpay (Test Mode)'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* ORDERS TAB */}
      {tab === 'orders' && (
        <FlatList
          data={orders}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 80 }}
          ListEmptyComponent={<Text style={styles.emptyText}>No orders yet.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.catBadge}>{item.orderId || item.id}</Text>
                <Text style={styles.prodName}>₹{Number(item.totalAmount || 0).toLocaleString('en-IN')}</Text>
                <Text style={{ color: '#94a3b8', fontSize: 12 }}>{item.items?.length || 0} item(s)</Text>
              </View>
              <View style={styles.statusBadge}>
                <Text style={{ color: '#10b981', fontSize: 12, fontWeight: '600' }}>{item.status || 'Confirmed'}</Text>
              </View>
            </View>
          )}
        />
      )}

      {/* SERVICE TAB */}
      {tab === 'service' && (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text style={styles.sectionTitle}>Book RO Service / Maintenance</Text>
          <TextInput
            style={styles.input}
            placeholder="Service Type (e.g. RO Filter Change)"
            placeholderTextColor="#64748b"
            value={serviceType}
            onChangeText={setServiceType}
          />
          <TextInput
            style={styles.input}
            placeholder="Preferred Date (YYYY-MM-DD)"
            placeholderTextColor="#64748b"
            value={preferredDate}
            onChangeText={setPreferredDate}
          />
          <TextInput
            style={styles.input}
            placeholder="Address"
            placeholderTextColor="#64748b"
            value={address}
            onChangeText={setAddress}
          />
          <TextInput
            style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
            multiline
            placeholder="Issue details / notes..."
            placeholderTextColor="#64748b"
            value={serviceNotes}
            onChangeText={setServiceNotes}
          />
          <TouchableOpacity style={styles.primaryBtn} onPress={submitService}>
            <Text style={styles.primaryBtnText}>Submit Service Request</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        <TabItem icon={<ShoppingBag color={tab === 'shop' ? '#06b6d4' : '#64748b'} size={20} />} label="Shop" active={tab === 'shop'} onPress={() => setTab('shop')} />
        <TabItem icon={<ShoppingCart color={tab === 'cart' ? '#06b6d4' : '#64748b'} size={20} />} label={`Cart (${cart.length})`} active={tab === 'cart'} onPress={() => setTab('cart')} />
        <TabItem icon={<Package color={tab === 'orders' ? '#06b6d4' : '#64748b'} size={20} />} label="Orders" active={tab === 'orders'} onPress={() => setTab('orders')} />
        <TabItem icon={<Wrench color={tab === 'service' ? '#06b6d4' : '#64748b'} size={20} />} label="Service" active={tab === 'service'} onPress={() => setTab('service')} />
      </View>

      {/* Razorpay WebView Modal */}
      <Modal visible={!!razorpayHtml} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0f172a' }}>
          <WebView source={{ html: razorpayHtml || '' }} onMessage={handleWebViewMessage} />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function TabItem({ icon, label, active, onPress }) {
  return (
    <TouchableOpacity style={styles.tabItem} onPress={onPress}>
      {icon}
      <Text style={{ color: active ? '#06b6d4' : '#64748b', fontSize: 11, marginTop: 4 }}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  center: { flex: 1, backgroundColor: '#020617', justifyContent: 'center', alignItems: 'center' },
  authBox: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  brand: { fontSize: 32, fontWeight: 'bold', color: '#06b6d4', textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#94a3b8', textAlign: 'center', marginBottom: 28 },
  input: { backgroundColor: '#0f172a', borderWidth: 1, borderColor: '#1e293b', borderRadius: 10, padding: 14, color: '#f8fafc', marginBottom: 12 },
  roleRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  roleBtn: { flex: 1, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#1e293b', alignItems: 'center' },
  roleBtnActive: { backgroundColor: '#06b6d4', borderColor: '#06b6d4' },
  roleText: { color: '#94a3b8', fontWeight: '600' },
  roleTextActive: { color: '#020617' },
  primaryBtn: { backgroundColor: '#06b6d4', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: '#020617', fontWeight: 'bold', fontSize: 15 },
  linkText: { color: '#38bdf8', textAlign: 'center', fontSize: 13 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#1e293b', backgroundColor: '#0f172a' },
  headerTitle: { color: '#06b6d4', fontSize: 20, fontWeight: 'bold' },
  headerSub: { color: '#94a3b8', fontSize: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0f172a', margin: 14, marginBottom: 4, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#1e293b' },
  searchInput: { flex: 1, color: '#fff', padding: 10 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0f172a', padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#1e293b' },
  catBadge: { color: '#38bdf8', fontSize: 11, fontWeight: '600', marginBottom: 2 },
  prodName: { color: '#f8fafc', fontSize: 15, fontWeight: '600' },
  prodPrice: { color: '#10b981', fontSize: 15, fontWeight: 'bold', marginTop: 4 },
  addBtn: { backgroundColor: '#06b6d4', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  addBtnText: { color: '#020617', fontWeight: 'bold', fontSize: 13 },
  sectionTitle: { color: '#f8fafc', fontSize: 18, fontWeight: 'bold', marginBottom: 12 },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 24 },
  qtyRow: { flexDirection: 'row', alignItems: 'center' },
  qtyBtn: { backgroundColor: '#1e293b', padding: 6, borderRadius: 6 },
  gpsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  gpsBtnText: { color: '#06b6d4', fontSize: 13, fontWeight: '600' },
  totalBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#0f172a', padding: 16, borderRadius: 10, marginVertical: 12, borderWidth: 1, borderColor: '#1e293b' },
  statusBadge: { backgroundColor: 'rgba(16,185,129,0.15)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#1e293b', backgroundColor: '#0f172a', paddingVertical: 10 },
  tabItem: { flex: 1, alignItems: 'center' },
});