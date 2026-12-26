import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, CaretDown, CheckCircle, Clock, CookingPot,
  EnvelopeSimple, Eye, EyeSlash, ForkKnife, House, Info, LockKey, MagnifyingGlass,
  MapPin, Microphone, Minus, Moon, PaperPlaneRight, Pepper, Plus, Receipt, ShieldCheck,
  ShoppingCart, SignOut, Sparkle, SpeakerHigh, Sun, Trash, User, UserCircle,
  WarningCircle, Wrench, X,
} from "@phosphor-icons/react";
import {
  Brand, CITIES, EmptyState, Feast, FoodFilters, Preferences, Rating, Rays, WelcomePanel,
  dietLabel, type DietFilter,
} from "./FoodUI";

/**
 * Twiggy Genie web app. Page flow:
 * Auth -> Home (restaurants + filters) -> Restaurant detail (menu, add to
 * cart) -> Cart (preview + confirm) -> Orders (status). Genie chat is its
 * own page and shares the same cart, because both go through the same
 * commerce service and guardrails.
 */
type Page = "home" | "restaurant" | "cart" | "orders" | "genie" | "profile";
interface CartItem { dish_id: string; name: string; price: number; quantity: number; line_total: number }
interface Cart { restaurant_id: string | null; items: CartItem[]; total: number; budget: number; over_budget: boolean }
interface Dish { id: string; name: string; price: number; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; rating: number; prep_minutes: number; safe_for_user: boolean; blocked_reason: string | null }
interface Restaurant { id: string; name: string; city?: string; cuisine: string; rating: number; eta_minutes: number; distance_km: number; matching_dishes?: Dish[] }
interface Order { order_id: string; restaurant_name: string; items: { dish_id: string; name: string; price: number; quantity: number }[]; total: number; status: string; eta_minutes: number; placed_at: string }
interface Msg { role: "user" | "assistant"; content: string; tools?: string[] }
interface Profile { profile?: { diet: string; allergens: string[]; city: string; budget: number } }

const CUISINES = ["All", "North Indian", "South Indian", "Chinese", "Biryani", "Street Food", "Healthy", "Seafood", "Desserts"];
const CITY_COORDS: Record<string, [number, number]> = {
  Bengaluru: [12.97, 77.59], Mumbai: [19.08, 72.88], Delhi: [28.61, 77.21],
  Hyderabad: [17.39, 78.49], Chennai: [13.08, 80.27], Pune: [18.52, 73.86],
};

function timeSuggestion(): string {
  const h = new Date().getHours();
  if (h < 11) return "A light breakfast near me, under 250";
  if (h < 16) return "A filling lunch near me, under 350";
  if (h < 19) return "Evening snacks and something spicy, under 300";
  return "Dinner near me, under 400";
}

const SUGGESTIONS = [
  "I want spicy paneer under 300, no peanuts",
  "Something nice",
  "Order 10 paneer biryanis for the office",
  "Mujhe kuch teekha khana hai, 400 ke andar",
];
const CUISINE_IMAGE: Record<string, string> = {
  "South Indian": "/images/south-indian.jpg",
  Biryani: "/images/biryani.jpg",
  "North Indian": "/images/north-indian.jpg",
  Chinese: "/images/chinese.jpg",
  "Street Food": "/images/street-food.jpg",
  Healthy: "/images/healthy.jpg",
  Seafood: "/images/seafood.jpg",
  Desserts: "/images/desserts.jpg",
};

export default function App() {
  const [dark, setDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("genie_token"));
  const [page, setPage] = useState<Page>("home");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [city, setCityState] = useState<string | null>(() => localStorage.getItem("genie_city"));
  const [cuisine, setCuisine] = useState("All");
  const [dietFilter, setDietFilter] = useState<DietFilter>("all");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<{ confirmation_id: string; total: number; over_budget: boolean; requires_high_value_ack: boolean } | null>(null);

  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: "Hi, I am Genie. Tell me what you feel like eating and I will build a safe cart for you." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [suCity, setSuCity] = useState("Pune");
  const [suDiet, setSuDiet] = useState("veg");
  const [suBudget, setSuBudget] = useState(500);
  const [suAllergens, setSuAllergens] = useState<string[]>([]);
  const [signup, setSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authPending, setAuthPending] = useState<"login" | "signup" | "demo" | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [restaurantsLoading, setRestaurantsLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);
  useEffect(() => { window.scrollTo(0, 0); }, [page, token, signup]);
  useEffect(() => {
    if (!notice || !/added to cart\.|^Cart cleared\.|^Order placed\.|^Profile saved\./.test(notice)) return;
    const timer = window.setTimeout(() => setNotice(""), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [weatherTip, setWeatherTip] = useState<string | null>(null);
  useEffect(() => {
    const city = profile?.profile?.city;
    const coords = city ? CITY_COORDS[city] : undefined;
    if (!coords) return;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${coords[0]}&longitude=${coords[1]}&current=temperature_2m,weather_code`)
      .then((r) => r.json())
      .then((d) => {
        const code = d?.current?.weather_code ?? 0;
        const temp = Math.round(d?.current?.temperature_2m ?? 0);
        if (code >= 51) setWeatherTip(`Rainy in ${city} (${temp}°C) — something hot and spicy?`);
        else if (temp >= 33) setWeatherTip(`Hot in ${city} (${temp}°C) — something light and cool?`);
        else if (temp <= 18) setWeatherTip(`Cool in ${city} (${temp}°C) — something warm and filling?`);
        else setWeatherTip(`${temp}°C in ${city} right now`);
      })
      .catch(() => setWeatherTip(null));
  }, [profile?.profile?.city]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, busy, page]);

  const headers = (t: string | null = token) => ({ "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) });
  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(path, { ...init, headers: { ...headers(), ...(init?.headers ?? {}) } });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  };

  const cityRef = useRef<string | null>(city);
  function setCity(c: string) {
    cityRef.current = c;
    localStorage.setItem("genie_city", c);
    setCityState(c);
  }
  async function loadRestaurants() {
    if (!city) return;
    const requestedCity = city;
    const q = new URLSearchParams({ city, limit: "24" });
    if (cuisine !== "All") q.set("cuisine", cuisine);
    if (search.trim()) q.set("query", search.trim());
    setRestaurantsLoading(true);
    try {
      const { data } = await api(`/api/restaurants?${q}`);
      // Ignore stale responses: a slow earlier-city load must not overwrite.
      if (data.restaurants && cityRef.current === requestedCity) setRestaurants(data.restaurants);
    } finally {
      if (cityRef.current === requestedCity) setRestaurantsLoading(false);
    }
  }
  async function loadCart() { const { data } = await api("/api/cart"); if (data.items) setCart(data); }
  async function loadOrders() { const { data } = await api("/api/orders"); if (data.orders) setOrders(data.orders); }

  useEffect(() => {
    if (!token) return;
    api("/api/profile").then(({ data }) => { if (data.user) { setProfile(data.user); if (data.user.profile?.city) setCity(data.user.profile.city); } });
    loadCart();
  }, [token]);
  useEffect(() => { if (token) loadRestaurants(); }, [token, city, cuisine]);
  useEffect(() => { if (token && page === "orders") loadOrders(); }, [token, page]);
  useEffect(() => {
    if (page === "profile" && profile?.profile) {
      setSuCity(profile.profile.city); setSuDiet(profile.profile.diet);
      setSuBudget(profile.profile.budget); setSuAllergens(profile.profile.allergens);
    }
  }, [page]);
  useEffect(() => {
    if (page !== "orders" || !orders.some((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED")) return;
    const id = setInterval(loadOrders, 10000);
    return () => clearInterval(id);
  }, [page, orders]);

  function toggleVoice() {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const Ctor = (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    if (!Ctor) { setNotice("Voice input needs Chrome or Edge. You can still type to Genie."); return; }
    const rec = new (Ctor as new () => {
      lang: string; interimResults: boolean; continuous: boolean;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null; onerror: (() => void) | null;
      start: () => void; stop: () => void;
    })();
    rec.lang = "en-IN"; // understands Indian English and Hinglish phrases
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      const transcript = Array.from(e.results).map((r) => r[0].transcript).join("");
      setInput(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); setNotice("Voice input stopped. Check microphone permission and try again."); };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function auth(mode: "login" | "signup" | "demo") {
    setAuthError("");
    const { ok, data } = mode === "demo"
      ? await fetch("/api/eval/token", { method: "POST", headers: headers(null), body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }) }).then(async (r) => ({ ok: r.ok, data: await r.json() }))
      : await fetch(`/api/auth/${mode}`, { method: "POST", headers: headers(null), body: JSON.stringify(mode === "signup"
        ? { email, password, name, profile: { diet: suDiet, allergens: suAllergens, city: suCity, budget: suBudget } }
        : { email, password }) }).then(async (r) => ({ ok: r.ok, data: await r.json() }));
    if (!ok || !data.token) { setAuthError(String(data.error ?? "auth_failed").replaceAll("_", " ")); return; }
    localStorage.setItem("genie_token", data.token);
    setToken(data.token); setPage("home");
  }

  async function saveProfile() {
    const { ok, data } = await api("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ diet: suDiet, allergens: suAllergens, city: suCity, budget: suBudget }),
    });
    if (ok) {
      setProfile((prev) => ({ ...(prev ?? {}), profile: { diet: suDiet, allergens: suAllergens, city: suCity, budget: suBudget } }));
      setCity(suCity);
      setNotice("Profile saved. Guardrails now use your updated preferences.");
    } else setNotice(`Could not save: ${String(data.error ?? "error").replaceAll("_", " ")}`);
  }

  async function openRestaurant(r: Restaurant) {
    setSelected(r); setPage("restaurant"); setMenu([]);
    setMenuLoading(true);
    try {
      const { data } = await api(`/api/restaurants/${r.id}/menu`);
      if (data.dishes) setMenu(data.dishes);
    } finally {
      setMenuLoading(false);
    }
  }

  async function addToCart(dish: Dish) {
    const { ok, data } = await api("/api/cart/items", { method: "POST", body: JSON.stringify({ dish_id: dish.id, quantity: 1 }) });
    if (ok) { setCart(data); setPreview(null); setNotice(`${dish.name} added to cart.`); }
    else setNotice(data.error === "cart_restaurant_mismatch"
      ? "Your cart has dishes from another restaurant. Clear it from the cart page first."
      : `Could not add: ${String(data.error ?? "error").replaceAll("_", " ")}`);
  }

  async function setQty(item: CartItem, quantity: number) {
    const { ok, data } = await api(`/api/cart/items/${item.dish_id}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
    if (ok) { setCart(data); setPreview(null); }
  }

  async function doPreview() {
    const { ok, data } = await api("/api/orders/preview", { method: "POST", body: "{}" });
    if (ok) setPreview(data); else setNotice(`Preview failed: ${String(data.error ?? "").replaceAll("_", " ")}`);
  }
  async function placeOrder() {
    if (!preview) return;
    const { ok, data } = await api("/api/orders", { method: "POST", body: JSON.stringify({ confirmation_id: preview.confirmation_id, ack_high_value: true }) });
    if (ok) { setPreview(null); await loadCart(); setNotice("Order placed."); setPage("orders"); }
    else setNotice(`Could not place order: ${String(data.error ?? "").replaceAll("_", " ")}. Preview again.`);
  }
  async function cancelOrder(id: string) {
    await api(`/api/orders/${id}/cancel`, { method: "POST", body: "{}" });
    loadOrders();
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy || !token) return;
    setInput(""); setBusy(true);
    const history = [...messages.filter((m) => m.content), { role: "user" as const, content: trimmed }];
    setMessages([...history, { role: "assistant", content: "", tools: [] }]);
    try {
      const res = await fetch("/api/genie/chat", {
        method: "POST", headers: headers(),
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })), pending_confirmation_id: pendingId ?? undefined }),
      });
      if (!res.body) throw new Error("no_stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = ""; let reply = ""; const tools: string[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const ev = JSON.parse(line.slice(5).trim());
          if (ev.type === "text") reply += ev.delta;
          if (ev.type === "tool_call") tools.push(ev.name);
          if (ev.type === "cart") setCart(ev.cart);
          if (ev.type === "done") {
            reply = ev.reply || reply; setPendingId(ev.confirmation_id ?? null);
            if (speakReplies && reply && "speechSynthesis" in window) {
              const utter = new SpeechSynthesisUtterance(reply.replaceAll("**", ""));
              utter.lang = "en-IN";
              window.speechSynthesis.speak(utter);
            }
          }
          if (ev.type === "tool_result" && ev.name === "place_order" && ev.result?.order_id) setPendingId(null);
          if (ev.type === "error") reply = "Something went wrong on my side. Please try again.";
          setMessages([...history, { role: "assistant", content: reply, tools: [...tools] }]);
        }
      }
    } catch {
      setMessages([...history, { role: "assistant", content: "I could not reach the kitchen. Check your connection and try again." }]);
    } finally { setBusy(false); }
  }

  const themeSwitch = (
    <button className="icon-button theme-switch" aria-label="Toggle theme"
      title={dark ? "Use light mode" : "Use dark mode"} onClick={() => setDark(!dark)}>
      {dark ? <Sun size={21} /> : <Moon size={21} />}
    </button>
  );
  const preferences = (
    <Preferences city={suCity} diet={suDiet} budget={suBudget} allergens={suAllergens}
      onCity={setSuCity} onDiet={setSuDiet} onBudget={setSuBudget} onAllergens={setSuAllergens} />
  );

  async function submitAuth(mode: "login" | "signup" | "demo") {
    if (authPending) return;
    setAuthPending(mode);
    try {
      await auth(mode);
    } catch {
      setAuthError("Couldn’t connect. Check your connection and try again.");
    } finally {
      setAuthPending(null);
    }
  }

  if (!token) {
    return (
      <main className={signup ? "auth-page signing-up" : "auth-page"}>
        <WelcomePanel />
        {themeSwitch}
        <section className="auth-side">
          <div className="auth-box">
            <h1 className="display">{signup ? "Create account" : "Welcome back"}<Rays /></h1>
            <p className="subtitle">{signup ? "Set your food preferences to get started." : "Log in to find your next favourite meal."}</p>
            <form className="auth-form" noValidate onSubmit={(e) => { e.preventDefault(); submitAuth(signup ? "signup" : "login"); }}>
              {signup && (
                <label>Name
                  <span className="field">
                    <User size={20} />
                    <input aria-label="Name" autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
                  </span>
                </label>
              )}
              <label>Email address
                <span className="field">
                  <EnvelopeSimple size={21} />
                  <input aria-label="Email" type="email" autoComplete="email" placeholder="you@example.com"
                    value={email} onChange={(e) => setEmail(e.target.value)} required />
                </span>
              </label>
              <label>Password
                <span className="field">
                  <LockKey size={21} />
                  <input aria-label="Password" type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"}
                    placeholder={signup ? "Create a password" : "Enter your password"} value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <button type="button" className="icon-button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeSlash size={20} /> : <Eye size={20} />}
                  </button>
                </span>
              </label>
              {signup && preferences}
              {authError && <p role="alert" className="warning"><WarningCircle size={18} />{authError}</p>}
              <button className="btn primary" disabled={!!authPending}>
                {signup ? (authPending === "signup" ? "Creating account…" : "Create account") : (authPending === "login" ? "Logging in…" : "Log in")}
                <ArrowRight size={20} weight="bold" />
              </button>
            </form>
            {!signup && (
              <div className="demo">
                <div className="divider">or</div>
                <button type="button" onClick={() => submitAuth("demo")} disabled={!!authPending} className="btn mango">
                  <Sparkle size={19} weight="fill" />{authPending === "demo" ? "Opening demo…" : "Try the demo profile"}
                </button>
                <p>Vegetarian · No peanuts · Bengaluru · ₹500 budget</p>
              </div>
            )}
            <p className="auth-switch">
              {signup ? "Already have an account?" : "New to Twiggy Genie?"}{" "}
              <button type="button" disabled={!!authPending} className="text-action"
                onClick={() => { setSignup(!signup); setAuthError(""); setShowPassword(false); }}>
                {signup ? "Log in" : "Create account"}
              </button>
            </p>
          </div>
        </section>
      </main>
    );
  }

  const cartCount = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;
  const nav: { id: Page; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "Home", icon: <House /> },
    { id: "genie", label: "Genie", icon: <Sparkle /> },
    { id: "cart", label: "Cart", icon: <ShoppingCart /> },
    { id: "orders", label: "Orders", icon: <Receipt /> },
    { id: "profile", label: "Profile", icon: <UserCircle /> },
  ];
  const visibleMenu = menu.filter((d) =>
    dietFilter === "all" ? true
    : dietFilter === "veg" ? d.veg_type === "veg"
    : dietFilter === "nonveg" ? d.veg_type !== "veg"
    : d.jain_friendly);
  const foodFilters = <FoodFilters value={dietFilter} onChange={setDietFilter} />;
  const browse = () => setPage("home");
  const prefs = profile?.profile;
  const profileSummary = prefs && (
    <button className="profile-summary" onClick={() => setPage("profile")} title="Edit food preferences">
      <ShieldCheck size={18} weight="fill" />
      <span>{dietLabel(prefs.diet)} · ₹{prefs.budget} budget
        {prefs.allergens.length > 0 && ` · Avoids ${prefs.allergens.join(", ").replaceAll("_", " ")}`}
      </span>
    </button>
  );

  return (
    <div className="app">
      <header className="app-header">
        <div className="wrap toolbar">
          <button className="logo-link" onClick={browse} aria-label="Twiggy Genie home"><Brand /></button>
          {page === "home" && (
            <label className="city-picker">
              <MapPin weight="fill" size={19} />
              <select aria-label="City" value={city ?? ""} onChange={(e) => setCity(e.target.value)}>
                {!city && <option disabled value="">City</option>}
                {CITIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <CaretDown weight="bold" size={14} />
            </label>
          )}
          <nav aria-label="Main">
            {nav.map((n) => (
              <button key={n.id} onClick={() => setPage(n.id)}
                aria-current={page === n.id || (page === "restaurant" && n.id === "home") ? "page" : undefined}>
                {n.icon}{n.label}
                {n.id === "cart" && cartCount > 0 && <span className="counter">{cartCount}</span>}
              </button>
            ))}
          </nav>
          <div className="utilities">
            {themeSwitch}
            <button className="icon-button" aria-label="Log out" title="Log out" onClick={() => {
              localStorage.removeItem("genie_token"); localStorage.removeItem("genie_city");
              cityRef.current = null; setCityState(null); setToken(null);
              setSignup(false); setShowPassword(false); setPassword(""); setNotice("");
            }}><SignOut size={21} /></button>
          </div>
        </div>
      </header>

      <main className="wrap content">
        {notice && (
          <div role="status" className="notice">
            <Info size={20} /><span>{notice}</span>
            <button className="icon-button" aria-label="Dismiss notice" onClick={() => setNotice("")}><X size={17} /></button>
          </div>
        )}

        {page === "home" && (
          <section aria-label="Restaurants">
            <div className="search-banner evergreen">
              <div className="search-copy">
                <h1 className="display">What are you <em>craving?</em></h1>
                <form className="search-bar" role="search" onSubmit={(e) => { e.preventDefault(); loadRestaurants(); }}>
                  <MagnifyingGlass size={22} />
                  <input type="search" aria-label="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search for a dish or restaurant" />
                  <button className="btn mango" aria-label="Search">Search</button>
                </form>
                <div className="search-links">
                  <button className="ask-genie" onClick={() => setPage("genie")}>
                    <Sparkle weight="fill" size={18} />Ask Genie for ideas <ArrowRight size={17} weight="bold" />
                  </button>
                  {profileSummary}
                </div>
              </div>
              <Feast />
            </div>
            <div className="cuisine-row" role="group" aria-label="Cuisine">
              {CUISINES.map((c) => (
                <button className="cuisine" key={c} aria-pressed={cuisine === c} onClick={() => setCuisine(c)}>
                  <span>{c === "All" ? <ForkKnife size={33} weight="duotone" /> : <img src={CUISINE_IMAGE[c]} alt="" />}</span>
                  {c === "All" ? "All cuisines" : c}
                </button>
              ))}
            </div>
            <div className="section-row">
              <h2 className="display">{cuisine !== "All" ? cuisine : "Restaurants"}{city && ` in ${city}`}</h2>
              {foodFilters}
            </div>
            {dietFilter !== "all" && <p className="filter-hint">Menus will open with the selected food filter.</p>}
            <div className="restaurants" aria-busy={restaurantsLoading}>
              {restaurantsLoading && !restaurants.length
                ? [1, 2, 3].map((n) => <div key={n} aria-hidden="true" className="skeleton" />)
                : !restaurants.length && <EmptyState icon={<MagnifyingGlass />} title="No matches yet">Try another dish, city or cuisine.</EmptyState>}
              {restaurants.map((r) => {
                const from = r.matching_dishes?.length ? Math.min(...r.matching_dishes.map((d) => d.price)) : null;
                return (
                  <article key={r.id} className="surface restaurant">
                    <button onClick={() => openRestaurant(r)}>
                      <span className="restaurant-photo">
                        <img src={CUISINE_IMAGE[r.cuisine] ?? CUISINE_IMAGE["North Indian"]} alt="" loading="lazy" />
                        <Rating value={r.rating} />
                      </span>
                      <span className="restaurant-info">
                        <span className="split"><strong>{r.name}</strong><ArrowUpRight size={20} /></span>
                        <span className="detail-line">
                          <span>{r.cuisine}</span><span><Clock size={16} />{r.eta_minutes} min</span><span>{r.distance_km} km</span>
                        </span>
                        <span className="from">
                          {from != null ? `From ₹${from}` : "See the menu"}
                          {r.matching_dishes?.[0] && <span> · Try {r.matching_dishes[0].name}</span>}
                        </span>
                      </span>
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {page === "restaurant" && selected && (
          <section aria-label="Restaurant menu">
            <button className="back" onClick={browse}><ArrowLeft size={18} />All restaurants</button>
            <div className="menu-banner evergreen">
              <img src={CUISINE_IMAGE[selected.cuisine] ?? CUISINE_IMAGE["North Indian"]} alt="" />
              <div>
                <p>{selected.cuisine}</p>
                <h1 className="display">{selected.name}</h1>
                <div className="detail-line">
                  <Rating value={selected.rating} />
                  <span><Clock size={17} />{selected.eta_minutes} min</span>
                  <span><MapPin size={17} />{selected.distance_km} km</span>
                </div>
              </div>
            </div>
            <div className="section-row">
              <h2 className="display">Menu</h2>
              {foodFilters}
            </div>
            <div className="menu-grid" aria-busy={menuLoading}>
              {menuLoading ? [1, 2, 3, 4].map((n) => <div key={n} aria-hidden="true" className="skeleton" />)
                : !visibleMenu.length && <EmptyState icon={<CookingPot />} title="No dishes here">Try a different food filter or restaurant.</EmptyState>}
              {visibleMenu.map((d) => (
                <article key={d.id} className="surface dish">
                  <div className="split">
                    <h3><span className={`diet-symbol ${d.veg_type}`} />{d.name}</h3>
                    <strong>₹{d.price}</strong>
                  </div>
                  <div className="detail-line">
                    <span className="capitalize">{dietLabel(d.veg_type)}{d.jain_friendly && " · Jain friendly"}</span>
                    <span><Pepper size={17} />Spice {d.spice_level}/5</span>
                    <span><Clock size={16} />{d.prep_minutes} min</span>
                  </div>
                  {d.allergens.length > 0 && <p>Contains {d.allergens.join(", ").replaceAll("_", " ")}</p>}
                  <div className="split dish-footer">
                    <Rating value={d.rating} />
                    {d.safe_for_user
                      ? <button onClick={() => addToCart(d)} className="btn primary small"><Plus size={16} weight="bold" /> Add to cart</button>
                      : <span className="blocked"><ShieldCheck size={18} weight="fill" />Blocked for you</span>}
                  </div>
                  {!d.safe_for_user && d.blocked_reason && <p className="error">{d.blocked_reason}</p>}
                </article>
              ))}
            </div>
          </section>
        )}

        {page === "cart" && (
          <section aria-label="Cart" className="cart-page">
            <h1 className="display page-title">Your cart</h1>
            {!cart || !cart.items.length ? (
              <EmptyState icon={<ShoppingCart />} title="Your cart is empty" onBrowse={browse}>Find a dish you love or ask Genie for ideas.</EmptyState>
            ) : (
              <div className="cart-layout">
                <div className="surface cart-items">
                  <div className="split">
                    <h2>{cartCount} {cartCount === 1 ? "item" : "items"}</h2>
                    <button className="danger-link" onClick={async () => {
                      const { data } = await api("/api/cart", { method: "DELETE" });
                      setCart(data); setPreview(null); setNotice("Cart cleared.");
                    }}><Trash size={17} />Clear cart</button>
                  </div>
                  {cart.items.map((i) => (
                    <div key={i.dish_id} className="cart-row">
                      <div><h3>{i.name}</h3><p className="muted">₹{i.price} each</p></div>
                      <div className="stepper">
                        <button aria-label={`Remove one ${i.name}`} onClick={() => setQty(i, i.quantity - 1)}><Minus size={15} weight="bold" /></button>
                        <strong>{i.quantity}</strong>
                        <button aria-label={`Add one ${i.name}`} onClick={() => setQty(i, i.quantity + 1)}><Plus size={15} weight="bold" /></button>
                      </div>
                      <strong>₹{i.line_total}</strong>
                    </div>
                  ))}
                </div>
                <aside className="surface summary">
                  <h2>Order summary</h2>
                  {profileSummary}
                  <div className="split total"><span>Total</span><span>₹{cart.total}</span></div>
                  {cart.over_budget && !preview && <p className="warning"><WarningCircle size={18} />Over your ₹{cart.budget} budget. Review the total before ordering.</p>}
                  {!preview
                    ? <button onClick={doPreview} className="btn primary">Preview order <ArrowRight /></button>
                    : (
                      <div className="confirm">
                        <h3>Confirm this order · ₹{preview.total}</h3>
                        {preview.over_budget && <p className="warning"><WarningCircle size={18} />This is over your budget.</p>}
                        {preview.requires_high_value_ack && <p className="warning"><WarningCircle size={18} />This order is above ₹2,000.</p>}
                        <button onClick={placeOrder} className="btn mango">Place order · ₹{preview.total}</button>
                      </div>
                    )}
                </aside>
              </div>
            )}
          </section>
        )}

        {page === "orders" && (
          <section aria-label="Orders" className="narrow">
            <h1 className="display page-title">Your orders</h1>
            {!orders.length && <EmptyState icon={<Receipt />} title="No orders yet" onBrowse={browse}>Your orders and their live status will appear here.</EmptyState>}
            {orders.map((o) => (
              <article key={o.order_id} className="surface order">
                <div className="split">
                  <h2>{o.restaurant_name}</h2>
                  <span className={`order-status ${o.status.toLowerCase()}`}>
                    {o.status === "DELIVERED" ? <CheckCircle weight="fill" /> : o.status === "CANCELLED" ? <X /> : <Clock />}
                    {o.status.replaceAll("_", " ").toLowerCase()}
                  </span>
                </div>
                <p className="order-time">
                  {new Date(o.placed_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                  {o.status !== "CANCELLED" && o.status !== "DELIVERED" && ` · ETA ${o.eta_minutes} min`}
                </p>
                {o.items.map((i) => (
                  <p key={i.dish_id} className="split"><span>{i.quantity} × {i.name}</span><span>₹{i.price * i.quantity}</span></p>
                ))}
                {o.status !== "CANCELLED" && (
                  <ol className="track" aria-label={`Order status: ${o.status.replaceAll("_", " ").toLowerCase()}`}>
                    {["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].map((step, idx, steps) => {
                      const current = steps.indexOf(o.status);
                      const state = idx < current ? "done" : idx === current ? "current" : "todo";
                      return (
                        <li key={step} className={`track-step ${state}`}>
                          <span className="track-dot" aria-hidden />
                          <span className="track-label">{step.replaceAll("_", " ").toLowerCase()}</span>
                        </li>
                      );
                    })}
                  </ol>
                )}
                <div className="split order-footer">
                  <strong>Total ₹{o.total}</strong>
                  {(o.status === "PLACED" || o.status === "ACCEPTED") &&
                    <button onClick={() => cancelOrder(o.order_id)} className="danger-link">Cancel order</button>}
                </div>
              </article>
            ))}
          </section>
        )}

        {page === "profile" && (
          <section aria-label="Edit profile" className="narrow">
            <h1 className="display page-title">Your food profile</h1>
            <div className="surface profile-editor">
              <p className="profile-note"><ShieldCheck size={24} weight="fill" />Genie checks these preferences on every order. Changes apply when you preview your cart.</p>
              {preferences}
              <button onClick={saveProfile} className="btn primary">Save profile <CheckCircle size={20} /></button>
            </div>
          </section>
        )}

        {page === "genie" && (
          <section aria-label="Genie chat" className="surface chat">
            <div className="chat-head">
              <img alt="" width="48" height="48" src="/genie.svg" />
              <div>
                <h1>Order with Genie</h1>
                {profileSummary}
              </div>
              <button type="button" className="icon-button" aria-label="Toggle spoken replies" aria-pressed={speakReplies}
                title={speakReplies ? "Mute spoken replies" : "Read replies aloud"} onClick={() => setSpeakReplies(!speakReplies)}>
                <SpeakerHigh size={22} weight={speakReplies ? "fill" : "regular"} />
              </button>
            </div>
            <div ref={scrollRef} className="messages" aria-live="polite">
              {messages.map((m, i) => (
                <div key={i} className={`message ${m.role}`}>
                  {!!m.tools?.length && (
                    <div className="tools">
                      {m.tools.map((t, j) => <span key={j}><Wrench size={13} />{t}</span>)}
                    </div>
                  )}
                  <div className="bubble">{m.content.replaceAll("**", "") || (busy ? "Genie is thinking…" : "")}</div>
                </div>
              ))}
            </div>
            <div className="chat-input">
              <div className="suggestions" role="group" aria-label="Suggestions">
                {[timeSuggestion(), ...(weatherTip ? [`${weatherTip} Suggest something`] : []), ...SUGGESTIONS].map((s) => (
                  <button key={s} onClick={() => send(s)} disabled={busy}>{s}</button>
                ))}
              </div>
              {pendingId && (
                <button onClick={() => send("yes")} disabled={busy} className="btn mango">
                  Confirm order{cart ? ` · ₹${cart.total}` : ""}
                </button>
              )}
              <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
                <button type="button" className="icon-button mic" aria-pressed={listening}
                  aria-label={listening ? "Stop voice input" : "Speak to Genie"} onClick={toggleVoice}>
                  <Microphone size={21} weight="fill" />
                </button>
                <input aria-label="Message Genie" value={input} onChange={(e) => setInput(e.target.value)}
                  placeholder={listening ? "Listening… speak now" : "What would you like to eat?"} />
                <button aria-label="Send" disabled={busy || !input.trim()} className="icon-button primary"><PaperPlaneRight size={21} weight="fill" /></button>
              </form>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
