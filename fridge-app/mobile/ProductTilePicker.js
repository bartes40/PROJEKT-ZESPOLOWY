import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import ReceiptScanner from './ReceiptScanner';

const normalize = (value) => value
  .toLowerCase()
  .replace(/ł/g, 'l')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

export default function ProductTilePicker({
  catalog,
  cart,
  error,
  loading,
  onAdd,
  onBack,
  onClear,
  onCommit,
  onCreateProduct,
  onRemove,
  onQuantityChange,
  onParseReceiptImage,
  onCommitReceipt,
}) {
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState('other');
  const [amountProduct, setAmountProduct] = useState(null);
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState('pcs');

  const products = useMemo(() => {
    const normalizedQuery = normalize(query.trim());
    return catalog.products.filter((product) => (
      (category === 'all' || product.cat === category)
      && (!normalizedQuery || normalize(product.name).includes(normalizedQuery))
    ));
  }, [catalog.products, category, query]);

  const popular = (catalog.popular || [])
    .map((name) => catalog.products.find((product) => product.name === name))
    .filter(Boolean);

  const openAmount = (product) => {
    const selected = cart[product.name];
    setAmountProduct(product);
    setAmount('1');
    setUnit(selected ? selected.unit : 'pcs');
  };

  const confirmAmount = () => {
    const quantity = Number(amount);
    if (!amountProduct || !Number.isFinite(quantity) || quantity <= 0) return;
    if (unit === 'pcs' && !Number.isInteger(quantity)) return;
    onAdd(amountProduct.name, quantity, unit);
    setAmountProduct(null);
  };

  const stepAmount = (delta) => {
    const step = unit === 'pcs' ? 1 : 10;
    const current = Number(amount);
    const next = (Number.isFinite(current) ? current : 0) + (delta * step);
    if (next < step) {
      setAmount(String(step));
      return;
    }
    setAmount(unit === 'pcs' ? String(Math.round(next)) : String(Number(next.toFixed(1))));
  };

  const renderTile = (product) => {
    const selected = cart[product.name];
    return (
      <TouchableOpacity
        key={product.name}
        style={[styles.tile, selected && styles.tileSelected]}
        onPress={() => openAmount(product)}
        accessibilityRole="button"
        accessibilityLabel={`${product.name}${selected ? `, wybrano ${selected.qty}` : ''}`}
      >
        {selected ? (
          <View style={styles.tileBadge}>
            <Text style={styles.tileBadgeText}>
              {selected.qty}{selected.unit === 'pcs' ? ' szt.' : ` ${selected.unit}`}
            </Text>
          </View>
        ) : null}
        <Text style={styles.productEmoji}>{product.emoji}</Text>
        <Text style={styles.productName}>{product.name}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View>
      <TouchableOpacity style={styles.backButton} onPress={onBack}>
        <Text style={styles.linkText}>‹ Wróć do obiadów</Text>
      </TouchableOpacity>
      <Text style={styles.title}>Uzupełnij lodówkę</Text>
      <Text style={styles.subtitle}>Wybierz produkty, które masz w domu</Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ReceiptScanner
        loading={loading}
        onParseImage={onParseReceiptImage}
        onCommit={onCommitReceipt}
      />

      <TextInput
        value={query}
        onChangeText={setQuery}
        style={styles.search}
        placeholder="Szukaj produktu…"
        placeholderTextColor="#87928c"
        autoCorrect={false}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
        <TouchableOpacity
          style={[styles.chip, category === 'all' && styles.chipSelected]}
          onPress={() => setCategory('all')}
        >
          <Text style={[styles.chipText, category === 'all' && styles.chipTextSelected]}>⭐ Wszystkie</Text>
        </TouchableOpacity>
        {catalog.categories.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[styles.chip, category === item.id && styles.chipSelected]}
            onPress={() => setCategory(item.id)}
          >
            <Text style={[styles.chipText, category === item.id && styles.chipTextSelected]}>
              {item.emoji} {item.name}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {popular.length > 0 && category === 'all' && !query.trim() ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Najczęściej wybierane</Text>
          <View style={styles.grid}>{popular.map(renderTile)}</View>
        </View>
      ) : null}

      <View style={styles.grid}>{products.map(renderTile)}</View>
      {products.length === 0 ? <Text style={styles.muted}>Brak wyników. Dodaj własny produkt poniżej.</Text> : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Nie ma na liście?</Text>
        <TextInput
          value={customName}
          onChangeText={setCustomName}
          style={styles.search}
          placeholder="Nazwa produktu"
          placeholderTextColor="#87928c"
          maxLength={80}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
          {catalog.categories.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={[styles.chip, customCategory === item.id && styles.chipSelected]}
              onPress={() => setCustomCategory(item.id)}
            >
              <Text style={[styles.chipText, customCategory === item.id && styles.chipTextSelected]}>
                {item.emoji} {item.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <TouchableOpacity
          style={[styles.secondaryButton, (!customName.trim() || loading) && styles.buttonDisabled]}
          onPress={async () => {
            if (customName.trim() && !loading && await onCreateProduct(customName.trim(), customCategory)) {
              setCustomName('');
              setCategory(customCategory);
            }
          }}
          disabled={!customName.trim() || loading}
        >
          <Text style={styles.secondaryButtonText}>＋ Dodaj własny kafelek</Text>
        </TouchableOpacity>
      </View>

      {Object.keys(cart).length > 0 ? (
        <View style={styles.cart}>
          <Text style={styles.sectionTitle}>Wybrane produkty: {Object.keys(cart).length}</Text>
          {Object.entries(cart).map(([name, entry]) => (
            <View key={name} style={styles.cartRow}>
              <Text style={styles.cartItem}>{name}</Text>
              <View style={styles.cartStepper}>
                <TouchableOpacity
                  style={styles.stepButton}
                  onPress={() => onQuantityChange(name, -((entry.unit === 'pcs') ? 1 : 10))}
                  accessibilityLabel={`Zmniejsz ilość ${name}`}
                >
                  <Text style={styles.stepButtonText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.cartQuantity}>
                  {entry.qty}{entry.unit === 'pcs' ? ' szt.' : ` ${entry.unit}`}
                </Text>
                <TouchableOpacity
                  style={styles.stepButton}
                  onPress={() => onQuantityChange(name, (entry.unit === 'pcs') ? 1 : 10)}
                  accessibilityLabel={`Zwiększ ilość ${name}`}
                >
                  <Text style={styles.stepButtonText}>+</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity onPress={() => onRemove(name)} accessibilityLabel={`Usuń ${name}`}>
                <Text style={styles.removeText}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
          <TouchableOpacity style={styles.linkButton} onPress={onClear} disabled={loading}>
            <Text style={styles.linkText}>Wyczyść wybór</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Modal
        visible={Boolean(amountProduct)}
        transparent
        animationType="fade"
        onRequestClose={() => setAmountProduct(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.amountTitle}>
              {amountProduct?.emoji} {amountProduct?.name}
            </Text>
            <Text style={styles.label}>Ile dodać?</Text>
            <View style={styles.amountStepper}>
              <TouchableOpacity
                style={styles.stepButtonLarge}
                onPress={() => stepAmount(-1)}
                accessibilityLabel="Zmniejsz ilość"
              >
                <Text style={styles.stepButtonText}>−</Text>
              </TouchableOpacity>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                style={[styles.search, styles.amountInput]}
                keyboardType="decimal-pad"
                selectTextOnFocus
              />
              <TouchableOpacity
                style={styles.stepButtonLarge}
                onPress={() => stepAmount(1)}
                accessibilityLabel="Zwiększ ilość"
              >
                <Text style={styles.stepButtonText}>+</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.unitRow}>
              {[
                ['pcs', 'Sztuki'],
                ['g', 'Gramy'],
                ['ml', 'Mililitry'],
              ].map(([value, label]) => {
                const selectedUnit = amountProduct ? cart[amountProduct.name]?.unit : null;
                const disabled = Boolean(selectedUnit && selectedUnit !== value);
                return (
                  <TouchableOpacity
                    key={value}
                    style={[styles.chip, unit === value && styles.chipSelected, disabled && styles.buttonDisabled]}
                    onPress={() => setUnit(value)}
                    disabled={disabled}
                  >
                    <Text style={[styles.chipText, unit === value && styles.chipTextSelected]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={() => setAmountProduct(null)}>
                <Text style={styles.linkText}>Anuluj</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.button} onPress={confirmAmount}>
                <Text style={styles.buttonText}>Dodaj</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: '#18342a', marginTop: 8 },
  subtitle: { color: '#68766f', marginBottom: 16 },
  backButton: { paddingVertical: 8 },
  linkText: { color: '#2f7d5b', fontWeight: '700' },
  search: { borderWidth: 1, borderColor: '#dce3dc', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff', color: '#18342a', marginBottom: 10 },
  categories: { gap: 8, paddingVertical: 4, paddingRight: 16 },
  chip: { borderWidth: 1, borderColor: '#dce3dc', borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8 },
  chipSelected: { backgroundColor: '#2f7d5b', borderColor: '#2f7d5b' },
  chipText: { color: '#38443f', fontSize: 12 },
  chipTextSelected: { color: '#fff', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginTop: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: '#18342a', marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  tile: { width: '47%', minHeight: 100, borderWidth: 1, borderColor: '#dce3dc', borderRadius: 14, padding: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  tileSelected: { backgroundColor: '#eaf2ec', borderColor: '#63a87f' },
  tileBadge: { position: 'absolute', top: 6, right: 6, backgroundColor: '#2f7d5b', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 3 },
  tileBadgeText: { color: '#fff', fontWeight: '700', fontSize: 10 },
  productEmoji: { fontSize: 30, marginBottom: 4 },
  productName: { color: '#18342a', textAlign: 'center', fontWeight: '600', fontSize: 13 },
  muted: { color: '#68766f', marginTop: 12 },
  secondaryButton: { backgroundColor: '#eaf2ec', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  secondaryButtonText: { color: '#2f7d5b', fontWeight: '700' },
  buttonDisabled: { opacity: 0.5 },
  cart: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginTop: 12, marginBottom: 16 },
  cartRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#edf0ec', paddingVertical: 7 },
  cartItem: { color: '#38443f', flex: 1 },
  cartStepper: { flexDirection: 'row', alignItems: 'center', marginRight: 4 },
  cartQuantity: { minWidth: 70, textAlign: 'center', color: '#38443f', fontWeight: '700', fontSize: 12 },
  stepButton: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: '#b8c7bd', backgroundColor: '#edf4ee', alignItems: 'center', justifyContent: 'center' },
  stepButtonLarge: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#b8c7bd', backgroundColor: '#edf4ee', alignItems: 'center', justifyContent: 'center' },
  stepButtonText: { color: '#2f7d5b', fontSize: 22, lineHeight: 24, fontWeight: '800' },
  removeText: { color: '#9c3d32', fontSize: 24, paddingHorizontal: 8 },
  linkButton: { alignItems: 'center', paddingTop: 10 },
  button: { backgroundColor: '#2f7d5b', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', marginTop: 8 },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { backgroundColor: '#fff0ee', color: '#9c3d32', borderRadius: 12, padding: 12, marginBottom: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  amountTitle: { color: '#18342a', fontSize: 18, fontWeight: '800', marginBottom: 16 },
  label: { color: '#68766f', marginBottom: 6, fontSize: 13 },
  amountStepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 10 },
  amountInput: { width: 110, marginBottom: 0, textAlign: 'center', fontSize: 18, fontWeight: '800' },
  unitRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  modalActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 12, gap: 12 },
  cancelButton: { padding: 12 },
});
