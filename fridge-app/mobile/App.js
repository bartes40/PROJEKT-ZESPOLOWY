import { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import ProductTilePicker from './ProductTilePicker';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.1.100:3001';
const EAS_PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID
  || Constants.expoConfig?.extra?.eas?.projectId
  || Constants.easConfig?.projectId;
const DIETS = [
  { id: 'vegetarian', label: 'Wegetariańska' },
  { id: 'vegan', label: 'Wegańska' },
  { id: 'gluten_free', label: 'Bez glutenu' },
  { id: 'lactose_free', label: 'Bez laktozy' },
  { id: 'high_protein', label: 'Wysokobiałkowa' },
];
const FAMILY_SIZE_OPTIONS = Array.from({ length: 10 }, (_, index) => {
  const size = index + 1;
  const suffix = size === 1 ? 'osoba' : size < 5 ? 'osoby' : 'osób';
  return { value: String(size), label: `${size} ${suffix}` };
});
const NOTIFICATION_TIME_OPTIONS = [
  { value: '', label: 'Wyłączone' },
  ...Array.from({ length: 48 }, (_, index) => {
    const hour = String(Math.floor(index / 2)).padStart(2, '0');
    const minute = index % 2 === 0 ? '00' : '30';
    const value = `${hour}:${minute}`;
    return { value, label: value };
  }),
];

const REQUEST_TIMEOUT_MS = 10_000;

async function fetchJson(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(`Serwer zwrócił niepoprawną odpowiedź (HTTP ${response.status})`);
    }
    if (!response.ok) throw new Error(data.error || 'Serwer zwrócił błąd');
    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Serwer nie odpowiada. Sprawdź adres, sieć Wi-Fi i czy backend jest uruchomiony.');
    }
    if (
      error.name === 'NetworkError'
      || /cancelled|canceled|network request failed/i.test(error.message || '')
    ) {
      throw new Error('Połączenie zostało przerwane. Sprawdź adres serwera i połączenie telefonu z tą samą siecią Wi-Fi.');
    }
    if (error instanceof TypeError) {
      throw new Error('Nie udało się połączyć z serwerem. Sprawdź adres IP, sieć Wi-Fi i czy backend jest uruchomiony.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function daysLabel(days) {
  if (days < 0) return `po terminie ${Math.abs(days)} dn.`;
  if (days === 0) return 'dziś';
  if (days === 1) return 'jutro';
  return `${days} dni`;
}

function quantityLabel(item) {
  if (item.unit === 'g') return `${item.qty} g`;
  if (item.unit === 'ml') return `${item.qty} ml`;
  return `${item.qty} szt.`;
}

function expiryLabel(item) {
  if (!item.expires) return 'bez daty';
  const [y, m, d] = item.expires.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return daysLabel(Math.round((target - today) / 86_400_000));
}

function formatAmount(amount) {
  return new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 }).format(amount);
}

function SelectionField({ label, value, options, onChange }) {
  const [visible, setVisible] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View>
      <Text style={[styles.label, styles.fieldLabel]}>{label}</Text>
      <TouchableOpacity style={styles.selectInput} onPress={() => setVisible(true)} accessibilityRole="button">
        <Text style={styles.selectText}>{selected?.label || 'Wybierz'}</Text>
        <Text style={styles.selectChevron}>⌄</Text>
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>{label}</Text>
            <ScrollView style={styles.optionList}>
              {options.map((option) => (
                <TouchableOpacity
                  key={option.value || 'disabled'}
                  style={[styles.option, option.value === value && styles.optionSelected]}
                  onPress={() => {
                    onChange(option.value);
                    setVisible(false);
                  }}
                >
                  <Text style={styles.optionText}>{option.label}</Text>
                </TouchableOpacity>
              ))}
              </ScrollView>
            <TouchableOpacity style={styles.linkButton} onPress={() => setVisible(false)}>
              <Text style={styles.linkText}>Anuluj</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL.replace(/\/$/, ''));
  const [token, setToken] = useState(null);
  const [profile, setProfile] = useState(null);
  const [catalog, setCatalog] = useState({ categories: [], products: [], popular: [] });
  const [fridge, setFridge] = useState([]);
  const [cart, setCart] = useState({});
  const [recommendations, setRecommendations] = useState([]);
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [addingProducts, setAddingProducts] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [familySize, setFamilySize] = useState('1');
  const [diet, setDiet] = useState([]);
  const [notificationTime, setNotificationTime] = useState('');
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');

  const request = useCallback(async (path, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body) headers['Content-Type'] = 'application/json';
    return fetchJson(`${apiUrl.replace(/\/$/, '')}/api${path}`, {
      ...options,
      headers,
    });
  }, [apiUrl, token]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [fridgeData, recommendationData, catalogData] = await Promise.all([
        request('/fridge'),
        request('/recommendations'),
        request('/catalog'),
      ]);
      setFridge(fridgeData.items || []);
      setRecommendations(recommendationData.recommendations || []);
      setCatalog(catalogData);
    } catch (e) {
      setError(`Nie udało się pobrać danych.\n${e.message}`);
      setFridge([]);
      setRecommendations([]);
    } finally {
      setLoading(false);
    }
  }, [request, token]);

  useEffect(() => {
    Promise.all([
      SecureStore.getItemAsync('sessionToken'),
      SecureStore.getItemAsync('apiUrl'),
    ])
      .then(([savedToken, savedApiUrl]) => {
        if (savedApiUrl?.trim()) setApiUrl(savedApiUrl.replace(/\/$/, '').trim());
        if (savedToken) setToken(savedToken);
        else setBooting(false);
      })
      .catch((e) => {
        setError(`Nie udało się odczytać zapisanej sesji.\n${e.message}`);
        setBooting(false);
      });
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    request('/auth/me')
      .then((userProfile) => {
        if (!active) return;
        setProfile(userProfile);
        setFamilySize(String(userProfile.familySize));
        setDiet(userProfile.diet || []);
        setNotificationTime(userProfile.notificationTime || '');
        setTimezone(userProfile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
        return load();
      })
      .catch(async (e) => {
        if (!active) return;
        setError(`Nie udało się przywrócić sesji.\n${e.message}`);
        await SecureStore.deleteItemAsync('sessionToken');
        setToken(null);
        setProfile(null);
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [load, request, token]);

  const authenticate = async () => {
    setError('');
    setLoading(true);
    try {
      const normalizedApiUrl = apiUrl.replace(/\/$/, '').trim();
      await SecureStore.setItemAsync('apiUrl', normalizedApiUrl);
      setApiUrl(normalizedApiUrl);
      const data = await fetchJson(`${normalizedApiUrl}/api/auth/${authMode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      await SecureStore.setItemAsync('sessionToken', data.token);
      setProfile(data.profile);
      setToken(data.token);
      setFamilySize(String(data.profile.familySize));
      setDiet(data.profile.diet || []);
      setNotificationTime(data.profile.notificationTime || '');
      setTimezone(data.profile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
      setPassword('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const saveProfile = async () => {
    setError('');
    setLoading(true);
    try {
      const size = Number(familySize);
      if (!Number.isInteger(size) || size < 1 || size > 10) {
        throw new Error('Liczba domowników musi wynosić od 1 do 10.');
      }

      const update = {
        familySize: size,
        diet,
        notificationTime: notificationTime.trim() || null,
        timezone,
      };
      let pushSetupError = '';
      if (update.notificationTime) {
        if (!/^([01]\d|2[0-3]):(00|30)$/.test(update.notificationTime)) {
          throw new Error('Wybierz pełną godzinę lub pół godziny.');
        }
        if (!EAS_PROJECT_ID) {
          pushSetupError = 'Aby włączyć push, ustaw EXPO_PUBLIC_EAS_PROJECT_ID i użyj development build.';
        } else {
          try {
            const permission = await Notifications.requestPermissionsAsync();
            if (permission.status !== 'granted') {
              pushSetupError = 'Brak zgody na powiadomienia w ustawieniach telefonu.';
            } else {
              if (Platform.OS === 'android') {
                await Notifications.setNotificationChannelAsync('default', {
                  name: 'Przypomnienia o obiedzie',
                  importance: Notifications.AndroidImportance.DEFAULT,
                });
              }
              const pushToken = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
              update.expoPushToken = pushToken.data;
            }
          } catch (e) {
            pushSetupError = e.message;
          }
        }
      } else {
        update.expoPushToken = null;
      }
      const saved = await request('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(update),
      });
      setProfile(saved);
      await load();
      setSettingsOpen(false);
      if (pushSetupError) {
        setError(`Profil zapisany, ale powiadomienia push nie są aktywne.\n${pushSetupError}`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    setError('');
    try {
      await request('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
      await SecureStore.deleteItemAsync('sessionToken');
      setToken(null);
      setProfile(null);
      setFridge([]);
      setRecommendations([]);
      setCatalog({ categories: [], products: [], popular: [] });
      setCart({});
      setSelectedRecipe(null);
      setSettingsOpen(false);
      setAddingProducts(false);
    } catch (e) {
      setError(`Nie udało się wylogować.\n${e.message}`);
    }
  };

  const toggleDiet = (id) => {
    setDiet((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  };

  const commitCart = async () => {
    const items = Object.entries(cart).map(([name, entry]) => ({
      name,
      qty: entry.qty,
      unit: entry.unit,
    }));
    if (!items.length) return;
    setError('');
    setLoading(true);
    try {
      await request('/fridge/items', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setCart({});
      setAddingProducts(false);
      await load();
    } catch (e) {
      setError(`Nie udało się dodać produktów.\n${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <Text style={styles.empty}>Ładowanie profilu…</Text>
      </SafeAreaView>
    );
  }

  if (!token) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.container}>
            <Text style={styles.title}>Moja lodówka</Text>
            <Text style={styles.subtitle}>Zaloguj się, aby zobaczyć obiady dopasowane do Twojego domu.</Text>
            <View style={styles.card}>
              <Text style={styles.label}>Adres serwera</Text>
              <TextInput value={apiUrl} onChangeText={setApiUrl} style={styles.input} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.20:3001" />
              <Text style={[styles.label, styles.fieldLabel]}>E-mail</Text>
              <TextInput value={email} onChangeText={setEmail} style={styles.input} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
              <Text style={[styles.label, styles.fieldLabel]}>Hasło</Text>
              <TextInput value={password} onChangeText={setPassword} style={styles.input} secureTextEntry />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <TouchableOpacity style={styles.button} onPress={authenticate} disabled={loading}>
                <Text style={styles.buttonText}>{loading ? 'Chwila…' : authMode === 'register' ? 'Utwórz konto' : 'Zaloguj się'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setAuthMode(authMode === 'login' ? 'register' : 'login')} style={styles.linkButton}>
                <Text style={styles.linkText}>{authMode === 'login' ? 'Nie masz konta? Zarejestruj się' : 'Masz już konto? Zaloguj się'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.container,
            addingProducts && Object.keys(cart).length > 0 && styles.containerWithStickyFooter,
          ]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        >
        {settingsOpen ? (
          <View>
            <TouchableOpacity style={styles.backButton} onPress={() => setSettingsOpen(false)}>
              <Text style={styles.linkText}>‹ Wróć do obiadów</Text>
            </TouchableOpacity>
            <Text style={styles.title}>Ustawienia</Text>
            <Text style={styles.subtitle}>Edytuj profil i preferencje</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.card}>
              <Text style={styles.muted}>{profile?.email}</Text>
              <SelectionField
                label="Liczba domowników"
                value={familySize}
                options={FAMILY_SIZE_OPTIONS}
                onChange={setFamilySize}
              />
              <Text style={[styles.label, styles.fieldLabel]}>Dieta (możesz wybrać kilka)</Text>
              <View style={styles.chips}>
                {DIETS.map((option) => (
                  <TouchableOpacity
                    key={option.id}
                    onPress={() => toggleDiet(option.id)}
                    style={[styles.chip, diet.includes(option.id) && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, diet.includes(option.id) && styles.chipTextSelected]}>{option.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <SelectionField
                label="Codzienne przypomnienie o obiedzie"
                value={notificationTime}
                options={NOTIFICATION_TIME_OPTIONS}
                onChange={setNotificationTime}
              />
              <Text style={styles.muted}>Strefa czasowa: {timezone}</Text>
              <Text style={styles.muted}>Powiadomienia push: {profile?.notificationsEnabled ? 'aktywne' : 'nieaktywne — zapisz profil, aby włączyć'}</Text>
              <TouchableOpacity style={styles.button} onPress={saveProfile} disabled={loading}>
                <Text style={styles.buttonText}>{loading ? 'Zapisywanie…' : 'Zapisz profil'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : addingProducts ? (
          <ProductTilePicker
            catalog={catalog}
            cart={cart}
            error={error}
            loading={loading}
            onBack={() => setAddingProducts(false)}
            onAdd={(name, qty, unit) => setCart((current) => ({
              ...current,
              [name]: {
                qty: current[name]?.unit === unit ? current[name].qty + qty : qty,
                unit,
              },
            }))}
            onRemove={(name) => setCart((current) => {
              const remaining = { ...current };
              delete remaining[name];
              return remaining;
            })}
            onQuantityChange={(name, delta) => setCart((current) => {
              const entry = current[name];
              if (!entry) return current;
              const nextQty = entry.qty + delta;
              if (nextQty <= 0) {
                const remaining = { ...current };
                delete remaining[name];
                return remaining;
              }
              if (entry.unit !== 'pcs' && nextQty < 10) return current;
              return {
                ...current,
                [name]: { ...entry, qty: nextQty },
              };
            })}
            onClear={() => setCart({})}
            onParseReceiptImage={async (image) => request('/receipts/ocr', {
              method: 'POST',
              body: JSON.stringify({ image }),
            })}
            onCommitReceipt={async (items) => {
              setError('');
              setLoading(true);
              try {
                await request('/fridge/items', {
                  method: 'POST',
                  body: JSON.stringify({ items }),
                });
                await load();
                return true;
              } catch (e) {
                setError(`Nie udało się dodać produktów z paragonu.\n${e.message}`);
                return false;
              } finally {
                setLoading(false);
              }
            }}
            onCommit={commitCart}
            onCreateProduct={async (name, cat) => {
              setError('');
              setLoading(true);
              try {
                await request('/catalog/custom', {
                  method: 'POST',
                  body: JSON.stringify({ name, cat }),
                });
                setCatalog(await request('/catalog'));
                return true;
              } catch (e) {
                setError(e.message);
                return false;
              } finally {
                setLoading(false);
              }
            }}
          />
        ) : selectedRecipe ? (
          <View>
            <TouchableOpacity style={styles.backButton} onPress={() => setSelectedRecipe(null)}>
              <Text style={styles.linkText}>‹ Wróć do obiadów</Text>
            </TouchableOpacity>
            <View style={styles.recipeCard}>
              <Text style={styles.detailEmoji}>{selectedRecipe.emoji}</Text>
              <Text style={styles.title}>{selectedRecipe.name}</Text>
              <Text style={styles.subtitle}>{selectedRecipe.time} min · {selectedRecipe.difficulty} · dla {profile?.familySize || 1} osób</Text>
              <Text style={[styles.sectionTitle, styles.instructionsTitle]}>Makroskładniki na porcję</Text>
              <Text style={styles.detailLine}>Energia: {selectedRecipe.macros.kcal} kcal</Text>
              <Text style={styles.detailLine}>Białko: {selectedRecipe.macros.protein} g</Text>
              <Text style={styles.detailLine}>Węglowodany: {selectedRecipe.macros.carbs} g</Text>
              <Text style={styles.detailLine}>Tłuszcze: {selectedRecipe.macros.fat} g</Text>
              <Text style={styles.muted}>Wartości są szacunkowe.</Text>
              <Text style={styles.sectionTitle}>Składniki</Text>
              {selectedRecipe.ingredients.map((ingredient) => (
                <Text key={ingredient.name} style={styles.detailLine}>
                  • {ingredient.name} — {formatAmount(ingredient.amount * (profile?.familySize || 1) / selectedRecipe.servings)} {ingredient.unit}
                </Text>
              ))}
              <Text style={[styles.sectionTitle, styles.instructionsTitle]}>Przygotowanie</Text>
              {selectedRecipe.steps.map((step, index) => (
                <View key={`${selectedRecipe.id}-${index}`} style={styles.instructionRow}>
                  <Text style={styles.instructionNumber}>{index + 1}.</Text>
                  <Text style={styles.instructionText}>{step}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.title}>Obiad na dziś</Text>
            <Text style={styles.subtitle}>Propozycje dopasowane do lodówki i preferencji domowników</Text>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.card}>
              <View style={styles.profileHeader}>
                <View style={styles.profileText}>
                  <Text style={styles.sectionTitle}>Moje konto</Text>
                  <Text style={styles.muted}>{profile?.email}</Text>
                </View>
              </View>
              <TouchableOpacity style={styles.secondaryButton} onPress={() => setSettingsOpen(true)}>
                <Text style={styles.secondaryButtonText}>Ustawienia — edytuj profil</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.linkButton} onPress={signOut}>
                <Text style={styles.linkText}>Wyloguj</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.button}
              onPress={() => {
                setError('');
                setAddingProducts(true);
              }}
            >
              <Text style={styles.buttonText}>＋ Uzupełnij lodówkę</Text>
            </TouchableOpacity>

            {fridge.length === 0 && !loading ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Twoja lodówka jest pusta</Text>
                <Text style={styles.muted}>Dodaj produkty do lodówki, a pokażemy obiady dopasowane do tego, co masz.</Text>
              </View>
            ) : recommendations.map((recipe, index) => (
              <TouchableOpacity key={recipe.id} style={styles.recipeCard} onPress={() => setSelectedRecipe(recipe)} activeOpacity={0.85}>
                <View style={styles.recipeHeader}>
                  <Text style={styles.emoji}>{recipe.emoji}</Text>
                  <View style={styles.recipeTitleBlock}>
                    <Text style={styles.recipeNumber}>#{index + 1}</Text>
                    <Text style={styles.recipeTitle}>{recipe.name}</Text>
                    <Text style={styles.meta}>{recipe.time} min · {recipe.difficulty} · dopasowanie {recipe.coverage}%</Text>
                    <Text style={styles.meta}>{recipe.macros.kcal} kcal · B {recipe.macros.protein} g · W {recipe.macros.carbs} g · T {recipe.macros.fat} g / porcja</Text>
                  </View>
                </View>
                {recipe.matched.length > 0 && <Text style={styles.sectionText}>Masz: {recipe.matched.join(', ')}</Text>}
                {recipe.missing.length > 0 && <Text style={styles.missingText}>Brakuje: {recipe.missing.join(', ')}</Text>}
                {recipe.urgentDays < 365 && <Text style={styles.urgentText}>Najpilniejszy składnik: {daysLabel(recipe.urgentDays)}</Text>}
                <Text style={styles.linkText}>Zobacz składniki i przygotowanie ›</Text>
              </TouchableOpacity>
            ))}

            {fridge.length > 0 && !loading && !error && recommendations.length === 0 && (
              <Text style={styles.empty}>Brak obiadów pasujących do wybranej diety. Zmień preferencje w profilu.</Text>
            )}

            {fridge.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Co jest w lodówce</Text>
                {fridge.map((item) => (
                  <View key={item.id} style={styles.fridgeItem}>
                    <Text style={styles.fridgeEmoji}>{item.emoji}</Text>
                    <View style={styles.fridgeText}>
                      <Text style={styles.fridgeName}>{item.name}</Text>
                      <Text style={styles.fridgeMeta}>{quantityLabel(item)} · {expiryLabel(item)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
        </ScrollView>
        {addingProducts && Object.keys(cart).length > 0 ? (
          <View style={styles.stickyCartFooter}>
            <View style={styles.stickyCartInfo}>
              <Text style={styles.stickyCartCount}>Wybrano: {Object.keys(cart).length}</Text>
              <TouchableOpacity onPress={() => setCart({})} disabled={loading}>
                <Text style={styles.stickyClearText}>Wyczyść</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={[styles.stickyAddButton, loading && styles.buttonDisabled]}
              onPress={commitCart}
              disabled={loading}
            >
              <Text style={styles.buttonText}>{loading ? 'Dodawanie…' : 'Dodaj do lodówki'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f4f6f1' },
  flex: { flex: 1 },
  container: { padding: 16, paddingBottom: 40 },
  containerWithStickyFooter: { paddingBottom: 150 },
  stickyCartFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#dce3dc',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  stickyCartInfo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  stickyCartCount: { color: '#18342a', fontWeight: '800' },
  stickyClearText: { color: '#9c3d32', fontWeight: '700' },
  stickyAddButton: { backgroundColor: '#2f7d5b', borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  buttonDisabled: { opacity: 0.5 },
  title: { fontSize: 28, fontWeight: '800', color: '#18342a', marginTop: 8 },
  subtitle: { color: '#68766f', marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 12 },
  label: { color: '#68766f', marginBottom: 6, fontSize: 13 },
  fieldLabel: { marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#dce3dc', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff', color: '#18342a' },
  selectInput: { borderWidth: 1, borderColor: '#dce3dc', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, backgroundColor: '#fff', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  selectText: { color: '#18342a' },
  selectChevron: { color: '#68766f', fontSize: 18 },
  button: { backgroundColor: '#2f7d5b', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 12 },
  buttonText: { color: '#fff', fontWeight: '700' },
  secondaryButton: { backgroundColor: '#eaf2ec', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 12 },
  secondaryButtonText: { color: '#2f7d5b', fontWeight: '700' },
  linkButton: { alignItems: 'center', paddingTop: 16 },
  linkText: { color: '#2f7d5b', fontWeight: '700', marginTop: 8 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '80%' },
  optionList: { maxHeight: 420 },
  option: { borderBottomWidth: 1, borderBottomColor: '#edf0ec', paddingVertical: 13, paddingHorizontal: 8 },
  optionSelected: { backgroundColor: '#eaf2ec' },
  optionText: { color: '#18342a' },
  error: { backgroundColor: '#fff0ee', color: '#9c3d32', borderRadius: 12, padding: 12, marginBottom: 12 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profileText: { flex: 1 },
  muted: { color: '#68766f', fontSize: 12, marginTop: 4 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#18342a', marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#dce3dc', borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7 },
  chipSelected: { backgroundColor: '#2f7d5b', borderColor: '#2f7d5b' },
  chipText: { color: '#38443f', fontSize: 12 },
  chipTextSelected: { color: '#fff', fontWeight: '700' },
  recipeCard: { backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 12, borderLeftWidth: 5, borderLeftColor: '#63a87f' },
  recipeHeader: { flexDirection: 'row', alignItems: 'center' },
  emoji: { fontSize: 42, marginRight: 12 },
  recipeTitleBlock: { flex: 1 },
  recipeNumber: { color: '#2f7d5b', fontWeight: '800', fontSize: 12 },
  recipeTitle: { fontSize: 20, fontWeight: '800', color: '#18342a' },
  meta: { color: '#68766f', fontSize: 12, marginTop: 2 },
  sectionText: { color: '#35634f', marginTop: 10 },
  missingText: { color: '#9a6722', marginTop: 4 },
  urgentText: { color: '#b04a3d', marginTop: 4, fontWeight: '700' },
  detailEmoji: { fontSize: 56, textAlign: 'center' },
  detailLine: { color: '#38443f', marginBottom: 8, fontSize: 15 },
  instructionsTitle: { marginTop: 18 },
  instructionRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8 },
  instructionNumber: { width: 28, color: '#2f7d5b', fontWeight: '800' },
  instructionText: { flex: 1, color: '#38443f', lineHeight: 21 },
  backButton: { paddingVertical: 8 },
  empty: { textAlign: 'center', color: '#68766f', padding: 20 },
  fridgeItem: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#edf0ec', paddingVertical: 8 },
  fridgeEmoji: { fontSize: 24, width: 36 },
  fridgeText: { flex: 1 },
  fridgeName: { fontWeight: '700', color: '#2f3834' },
  fridgeMeta: { color: '#68766f', fontSize: 12 },
});
