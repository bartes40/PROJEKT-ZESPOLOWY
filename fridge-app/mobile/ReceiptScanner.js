import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export default function ReceiptScanner({ loading, onParseImage, onCommit, onClose }) {
  const [rows, setRows] = useState(null);
  const [status, setStatus] = useState('');

  const pickImage = async (camera) => {
    const permission = camera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setStatus('Brak wymaganej zgody na dostęp do aparatu lub zdjęć.');
      return;
    }

    const result = camera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: 'images',
          base64: true,
          quality: 0.7,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: 'images',
          base64: true,
          quality: 0.7,
        });

    if (result.canceled || !result.assets?.[0]?.base64) return;
    setStatus('Rozpoznawanie tekstu z paragonu…');
    setRows(null);
    try {
      const data = await onParseImage(`data:image/jpeg;base64,${result.assets[0].base64}`);
      setRows((data.items || []).map((item) => ({ ...item, keep: true })));
      setStatus(data.items?.length ? 'Sprawdź rozpoznane produkty.' : 'Nie znaleziono pozycji na tym zdjęciu.');
    } catch (error) {
      setStatus(error.message);
    }
  };

  const patchRow = (index, fields) => {
    setRows((current) => current.map((row, rowIndex) => (
      rowIndex === index ? { ...row, ...fields } : row
    )));
  };

  const commit = async () => {
    const items = rows
      ?.filter((row) => row.keep && row.name.trim())
      .map((row) => ({
        name: row.name.trim(),
        qty: Number(row.qty) || 1,
        unit: 'pcs',
        cat: row.cat,
        days: row.days,
        emoji: row.emoji,
      })) || [];
    if (!items.length) return;
    const committed = await onCommit(items);
    if (committed) {
      setRows(null);
      setStatus('Produkty dodano do lodówki.');
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Dodaj ze zdjęcia paragonu</Text>
          <Text style={styles.subtitle}>Zdjęcie zostanie rozpoznane i sprawdzisz produkty przed dodaniem.</Text>
        </View>
        {onClose ? (
          <TouchableOpacity onPress={onClose} accessibilityLabel="Zamknij skaner">
            <Text style={styles.close}>×</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.button} onPress={() => pickImage(true)} disabled={loading}>
          <Text style={styles.buttonText}>📷 Zrób zdjęcie</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => pickImage(false)} disabled={loading}>
          <Text style={styles.secondaryButtonText}>🖼 Wybierz z galerii</Text>
        </TouchableOpacity>
      </View>

      {status ? <Text style={styles.status}>{status}</Text> : null}

      {rows?.length ? (
        <View style={styles.rows}>
          {rows.map((row, index) => (
            <View key={`${row.raw}-${index}`} style={styles.row}>
              <TouchableOpacity
                style={[styles.checkbox, row.keep && styles.checkboxSelected]}
                onPress={() => patchRow(index, { keep: !row.keep })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: row.keep }}
              >
                <Text style={styles.check}>{row.keep ? '✓' : ''}</Text>
              </TouchableOpacity>
              <TextInput
                value={row.name}
                onChangeText={(name) => patchRow(index, { name })}
                style={[styles.nameInput, !row.keep && styles.disabledInput]}
                editable={row.keep}
              />
              <TextInput
                value={String(row.qty)}
                onChangeText={(qty) => patchRow(index, { qty: Math.max(1, Number(qty) || 1) })}
                keyboardType="number-pad"
                style={[styles.qtyInput, !row.keep && styles.disabledInput]}
                editable={row.keep}
              />
            </View>
          ))}
          <TouchableOpacity
            style={[styles.commitButton, loading && styles.buttonDisabled]}
            onPress={commit}
            disabled={loading}
          >
            <Text style={styles.buttonText}>{loading ? 'Dodawanie…' : 'Dodaj zaznaczone do lodówki'}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#edf0ec' },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 18, fontWeight: '800', color: '#2f3834' },
  subtitle: { color: '#68766f', fontSize: 13, marginTop: 4, maxWidth: 300 },
  close: { fontSize: 28, lineHeight: 28, color: '#68766f', paddingHorizontal: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  button: { flex: 1, backgroundColor: '#6f9b78', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  secondaryButton: { flex: 1, backgroundColor: '#edf4ee', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: '#ffffff', fontWeight: '800', textAlign: 'center' },
  secondaryButtonText: { color: '#476451', fontWeight: '800', textAlign: 'center' },
  status: { color: '#68766f', marginTop: 10, fontSize: 13 },
  rows: { marginTop: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: { width: 28, height: 28, borderRadius: 7, borderWidth: 1, borderColor: '#b8c3bb', alignItems: 'center', justifyContent: 'center' },
  checkboxSelected: { backgroundColor: '#6f9b78', borderColor: '#6f9b78' },
  check: { color: '#ffffff', fontWeight: '900' },
  nameInput: { flex: 1, borderWidth: 1, borderColor: '#dde3de', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: '#2f3834' },
  qtyInput: { width: 64, borderWidth: 1, borderColor: '#dde3de', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 8, textAlign: 'center', color: '#2f3834' },
  disabledInput: { backgroundColor: '#f2f4f2', color: '#9aa49e' },
  commitButton: { backgroundColor: '#6f9b78', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  buttonDisabled: { opacity: 0.6 },
});
