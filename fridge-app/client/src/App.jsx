import { useCallback, useEffect, useRef, useState } from 'react';
import { api, clearSessionToken, getSessionToken, setSessionToken } from './api.js';
import TilePicker from './components/TilePicker.jsx';
import ReceiptScanner from './components/ReceiptScanner.jsx';
import FridgeList from './components/FridgeList.jsx';

const TABS = [
  ['tiles', 'Kafelki'],
  ['receipt', 'Paragon'],
  ['fridge', 'Lodówka'],
];

export default function App() {
  const [tab, setTab] = useState('tiles');
  const [catalog, setCatalog] = useState({ categories: [], products: [] });
  const [fridge, setFridge] = useState([]);
  const [cart, setCart] = useState({}); // { nazwaProduktu: { qty, unit } }
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const toastTimer = useRef();

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2000);
  }, []);

  const loadCatalog = useCallback(async () => setCatalog(await api.catalog()), []);
  const loadFridge = useCallback(async () => setFridge((await api.fridge()).items), []);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      if (!getSessionToken()) {
        setAuthChecking(false);
        return;
      }

      try {
        const userProfile = await api.me();
        if (!active) return;
        setProfile(userProfile);
        try {
          await Promise.all([loadCatalog(), loadFridge()]);
        } catch (e) {
          if (active) setError(`Nie można pobrać danych lodówki (${e.message}).`);
        }
      } catch (e) {
        if (active) {
          clearSessionToken();
          setAuthError(`Nie udało się przywrócić sesji (${e.message}). Zaloguj się ponownie.`);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    restoreSession();
    return () => {
      active = false;
    };
  }, [loadCatalog, loadFridge]);

  const signIn = async (event) => {
    event.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const session = await api.login(authEmail, authPassword);
      setSessionToken(session.token);
      setProfile(session.profile);
      setAuthPassword('');
      try {
        await Promise.all([loadCatalog(), loadFridge()]);
      } catch (e) {
        setError(`Zalogowano, ale nie udało się pobrać danych lodówki (${e.message}).`);
      }
    } catch (e) {
      setAuthError(e.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const signOut = async () => {
    try {
      await api.logout();
      clearSessionToken();
      setProfile(null);
      setCatalog({ categories: [], products: [] });
      setFridge([]);
      setCart({});
      setError('');
    } catch (e) {
      setError(`Nie udało się wylogować (${e.message}).`);
    }
  };

  // Wspólna akcja: wyślij pozycje do lodówki i odśwież widok
  const addToFridge = useCallback(
    async (items, okMessage) => {
      try {
        await api.addItems(items);
        await loadFridge();
        notify(okMessage);
        return true;
      } catch (e) {
        notify(`Błąd: ${e.message}`);
        return false;
      }
    },
    [loadFridge, notify],
  );

  const cartCount = Object.keys(cart).length;

  if (authChecking) {
    return (
      <>
        <header className="wrap"><h1>🧲 Moja lodówka</h1></header>
        <main className="wrap"><div className="card muted">Sprawdzanie sesji…</div></main>
      </>
    );
  }

  if (!profile) {
    return (
      <>
        <header className="wrap"><h1>🧲 Moja lodówka</h1></header>
        <main className="wrap">
          <div className="card auth-card">
            <h2>Zaloguj się</h2>
            <p className="muted">Użyj tego samego konta co w aplikacji mobilnej, aby telefon i panel korzystały z jednej lodówki.</p>
            {authError && <div className="card error">{authError}</div>}
            <form className="auth-form" onSubmit={signIn}>
              <label htmlFor="client-email">E-mail</label>
              <input
                id="client-email"
                type="email"
                autoComplete="email"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                required
              />
              <label htmlFor="client-password">Hasło</label>
              <input
                id="client-password"
                type="password"
                autoComplete="current-password"
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                required
              />
              <button className="btn" type="submit" disabled={authLoading}>
                {authLoading ? 'Logowanie…' : 'Zaloguj się'}
              </button>
            </form>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <header className="wrap headerRow">
        <h1>🧲 Moja lodówka</h1>
        <div className="headerSession">
          <span className="muted">{profile.email}</span>
          <button className="btn sec" onClick={signOut}>Wyloguj</button>
        </div>
      </header>

      <nav className="tabs">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
            {id === 'fridge' && fridge.length > 0 ? ` (${fridge.length})` : ''}
          </button>
        ))}
      </nav>

      <main className="wrap">
        {error && <div className="card error">{error}</div>}

        {tab === 'tiles' && (
          <TilePicker
            catalog={catalog}
            cart={cart}
            onAdd={(name, qty, unit) =>
              setCart((c) => ({
                ...c,
                [name]: { qty: c[name] ? c[name].qty + qty : qty, unit },
              }))
            }
            onRemove={(name) =>
              setCart((c) => {
                const entry = c[name];
                if (!entry) return c;
                const nextQty = entry.qty - 1;
                if (nextQty <= 0) {
                  const { [name]: removed, ...rest } = c;
                  return rest;
                }
                return { ...c, [name]: { ...entry, qty: nextQty } };
              })
            }
            onClear={() => setCart({})}
            onCommit={async () => {
              const items = Object.entries(cart).map(([name, entry]) => ({
                name,
                qty: entry.qty,
                unit: entry.unit,
              }));
              if (await addToFridge(items, `Dodano ${items.length} produktów do lodówki`)) setCart({});
            }}
            onCreateProduct={async (name, cat) => {
              try {
                await api.addCustomProduct(name, cat);
                await loadCatalog();
                notify('Dodano własny kafelek');
                return true;
              } catch (e) {
                notify(`Błąd: ${e.message}`);
                return false;
              }
            }}
          />
        )}

        {tab === 'receipt' && (
          <ReceiptScanner
            categories={catalog.categories}
            onCommit={(items) => addToFridge(items, `Dodano ${items.length} produktów z paragonu`)}
          />
        )}

        {tab === 'fridge' && (
          <FridgeList
            items={fridge}
            categories={catalog.categories}
            onSetQty={async (id, qty) => {
              await api.setQty(id, qty).catch((e) => notify(`Błąd: ${e.message}`));
              loadFridge();
            }}
            onRemove={async (id) => {
              await api.remove(id).catch((e) => notify(`Błąd: ${e.message}`));
              loadFridge();
            }}
            onClear={async () => {
              if (!window.confirm('Na pewno usunąć wszystko z lodówki?')) return;
              await api.clearFridge();
              loadFridge();
            }}
          />
        )}
      </main>

      {tab === 'tiles' && cartCount > 0 && <div className="spacer" />}
      <div className={`toast ${toast ? 'on' : ''}`}>{toast}</div>
    </>
  );
}
