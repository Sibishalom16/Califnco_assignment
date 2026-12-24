const { db } = require('../config/firebase');

const categories = [
  {
    name: 'RO Purifiers',
    image: 'https://images.unsplash.com/photo-1585832770485-e68a5dbfad52?w=600&q=80',
    items: [
      ['AquaPure Pro 12L RO+UV+UF', 14999],
      ['AquaPure Grand Plus 10L RO+TDS', 12499],
      ['Califnco Crystal RO+Copper 15L', 16999],
      ['Califnco Alkaline 8-Stage RO 12L', 18499],
      ['PureFlow Smart IoT RO Purifier', 21999],
      ['EcoDrop Under-Sink RO 10L', 15499],
      ['HydroShield Commercial 25 LPH RO', 24999],
      ['HydroShield Commercial 50 LPH RO', 34999],
      ['AquaSlim Wall-Mount RO+UV 8L', 10999],
      ['MineralRich RO+Zn+Cu Purifier', 17499],
      ['NovaWater Compact RO 7L', 9499],
      ['Califnco Platinum Stainless Tank RO', 22999],
    ],
  },
  {
    name: 'Water Dispensers',
    image: 'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=600&q=80',
    items: [
      ['Hot & Cold Standing Water Dispenser', 11999],
      ['Bottom-Loading Smart Water Dispenser', 15999],
      ['Tabletop Mini Hot & Normal Dispenser', 6499],
      ['Office 3-Tap Hot/Cold/Normal Dispenser', 13499],
      ['Califnco Cooling Cabinet Dispenser', 14299],
      ['Touchless Sensor Water Dispenser', 16999],
      ['Stainless Steel Commercial Cooler 40L', 28999],
      ['Portable USB Automatic Can Dispenser', 799],
      ['EcoChill Table Dispenser with Fridge', 9999],
      ['Califnco Glass-Front Luxury Dispenser', 18999],
    ],
  },
  {
    name: 'Booster Pumps',
    image: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=600&q=80',
    items: [
      ['75 GPD Heavy Duty RO Booster Pump', 1850],
      ['100 GPD High-Pressure Booster Pump', 2150],
      ['150 GPD Semi-Commercial RO Pump', 2899],
      ['300 GPD Commercial Diaphragm Pump', 4499],
      ['24V DC Copper Winding Booster Pump', 1999],
      ['SilentFlow 100 GPD Low-Noise Pump', 2399],
      ['48V DC Industrial RO Booster Pump', 5299],
      ['Auto-Cut 75 GPD Pump with SMPS', 2499],
      ['Califnco Kemflo-Grade 100 GPD Pump', 2650],
      ['Submersible Raw Water Feed Pump', 3199],
    ],
  },
  {
    name: 'Filters & Membranes',
    image: 'https://images.unsplash.com/photo-1615873968403-89e068629265?w=600&q=80',
    items: [
      ['80 GPD High-TDS RO Membrane', 1299],
      ['100 GPD Filmtec-Grade RO Membrane', 1599],
      ['10-Inch Spun PP Sediment Filter (Pack of 4)', 599],
      ['Inline Sediment Filter Cartridge 10"', 349],
      ['Activated Carbon Block Filter (CTO)', 449],
      ['Post-Carbon Taste Enhancer Filter', 399],
      ['Alkaline + Mineral Cartridge (pH 8.5)', 799],
      ['Copper + Zinc Bio-Filter Cartridge', 899],
      ['UF Hollow Fiber Membrane 0.01 Micron', 649],
      ['Complete Annual Service Filter Kit', 2299],
    ],
  },
  {
    name: 'Spares & Accessories',
    image: 'https://images.unsplash.com/photo-1581092335397-9583eb92d232?w=600&q=80',
    items: [
      ['24V 2.5A RO Power Supply SMPS Adapter', 549],
      ['11W Philips-Grade UV Lamp Tube', 499],
      ['Stainless Steel UV Chamber Barrel', 749],
      ['24V DC Solenoid Valve (SV) Brass/ABS', 399],
      ['Digital TDS Meter with Carry Case', 449],
      ['Auto Float Valve for Storage Tank', 249],
      ['1/4" Food-Grade RO Pipe (10 Meters)', 299],
      ['Push-Fit Quick Connector Kit (12 Pcs)', 349],
      ['Pre-Filter Housing Bowl with Spanner', 699],
      ['Low & High Pressure Switch Set (LPS/HPS)', 499],
    ],
  },
];

async function seedProducts() {
  const batch = db.batch();
  let count = 0;

  categories.forEach((cat) => {
    cat.items.forEach(([name, price]) => {
      count++;
      const id = `PROD_${String(count).padStart(3, '0')}`;
      const wholesalePrice = Math.round(price * 0.75); // 25% Dealer discount
      const docRef = db.collection('products').doc(id);

      batch.set(docRef, {
        id,
        name,
        category: cat.name,
        price,
        wholesalePrice,
        minBulkQty: 5,
        stock: Math.floor(Math.random() * 80) + 20,
        rating: Number((4.1 + Math.random() * 0.8).toFixed(1)),
        imageUrl: cat.image,
        description: `High-efficiency ${name} from Califnco. Built with food-grade components, low maintenance, and 1-year warranty.`,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
    });
  });

  await batch.commit();
  console.log(`✅ Successfully seeded ${count} products into Firestore!`);
  process.exit(0);
}

seedProducts().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});