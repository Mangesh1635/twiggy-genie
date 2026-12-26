import { useEffect, useRef, useState } from "react";
import {
  Sparkle, PaperPlaneRight, ShoppingCart, Moon, Sun, Star, Clock,
  ShieldCheck, Wrench, CheckCircle, House, Receipt, ArrowLeft, Plus, Minus, Microphone, SpeakerHigh, UserCircle,
} from "@phosphor-icons/react";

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

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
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

function Tile({ name, cuisine, tall }: { name: string; cuisine?: string; tall?: boolean }) {
  const src = (cuisine && CUISINE_IMAGE[cuisine]) || "/images/north-indian.jpg";
  return (
    <img src={src} alt={`${cuisine ?? "Food"} at ${name}`} loading="lazy"
      className={`${tall ? "h-40" : "h-28"} w-full rounded-2xl object-cover`} />
  );
}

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
  const [dietFilter, setDietFilter] = useState<"all" | "veg" | "nonveg" | "jain">("all");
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
  const [authError, setAuthError] = useState("");

  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);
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
    const { data } = await api(`/api/restaurants?${q}`);
    // Ignore stale responses: a slow earlier-city load must not overwrite.
    if (data.restaurants && cityRef.current === requestedCity) setRestaurants(data.restaurants);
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
    const { data } = await api(`/api/restaurants/${r.id}/menu`);
    if (data.dishes) setMenu(data.dishes);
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

  if (!token) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6">
        <p className="flex items-center gap-2 text-sm font-semibold text-teal-deep"><Sparkle size={18} weight="fill" /> Twiggy Genie</p>
        <h1 className="text-4xl font-semibold leading-tight">Order food by talking. Genie keeps it safe.</h1>
        <p className="text-base leading-6 opacity-80">Browse menus yourself or let Genie build the cart. Your diet and allergens are enforced in code either way, here and over MCP.</p>
        <div className="flex flex-col gap-3">
          <input aria-label="Name" placeholder="Name (for sign up)" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-black/15 bg-transparent px-4 py-3" />
          <input aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl border border-black/15 bg-transparent px-4 py-3" />
          <input aria-label="Password" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-xl border border-black/15 bg-transparent px-4 py-3" />
          <div className="rounded-2xl border border-black/10 p-4">
            <p className="pb-3 text-sm font-semibold">New here? Set your food profile</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">City
                <select aria-label="City" value={suCity} onChange={(e) => setSuCity(e.target.value)} className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2">
                  {Object.keys(CITY_COORDS).map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="text-sm">Food type
                <select aria-label="Food type" value={suDiet} onChange={(e) => setSuDiet(e.target.value)} className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2">
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-vegetarian</option>
                </select>
              </label>
              <label className="text-sm">Budget per order (₹)
                <input aria-label="Budget" type="number" min={100} step={50} value={suBudget} onChange={(e) => setSuBudget(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2" />
              </label>
            </div>
            <p className="pt-3 text-sm">Allergies</p>
            <div className="flex flex-wrap gap-2 pt-2">
              {["peanut", "dairy", "gluten", "soy", "egg", "tree_nut", "shellfish"].map((a) => (
                <button key={a} type="button" aria-pressed={suAllergens.includes(a)}
                  onClick={() => setSuAllergens(suAllergens.includes(a) ? suAllergens.filter((x) => x !== a) : [...suAllergens, a])}
                  className={`rounded-full px-3 py-1.5 text-sm transition ${suAllergens.includes(a) ? "bg-teal-deep text-white" : "border border-black/15"}`}>
                  {a.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>
          {authError && <p role="alert" className="text-sm text-red-700">{authError}</p>}
          <button onClick={() => auth("login")} className="rounded-full bg-teal-deep px-6 py-3 font-semibold text-white transition hover:opacity-90">Log in</button>
          <button onClick={() => auth("signup")} className="rounded-full bg-mint px-6 py-3 font-semibold text-ink transition hover:opacity-90">Create account</button>
          <button onClick={() => auth("demo")} className="rounded-full bg-mango px-6 py-3 font-semibold text-ink transition hover:opacity-90">Try the demo profile</button>
          <p className="text-sm opacity-70">Demo profile: vegetarian, peanut allergy, Bengaluru, budget ₹500.</p>
        </div>
      </main>
    );
  }

  const cartCount = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;
  const nav: { id: Page; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "Home", icon: <House size={18} /> },
    { id: "genie", label: "Genie", icon: <Sparkle size={18} /> },
    { id: "cart", label: `Cart${cartCount ? ` (${cartCount})` : ""}`, icon: <ShoppingCart size={18} /> },
    { id: "orders", label: "Orders", icon: <Receipt size={18} /> },
    { id: "profile", label: "Profile", icon: <UserCircle size={18} /> },
  ];
  const visibleMenu = menu.filter((d) =>
    dietFilter === "all" ? true
    : dietFilter === "veg" ? d.veg_type === "veg"
    : dietFilter === "nonveg" ? d.veg_type !== "veg"
    : d.jain_friendly);

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <p className="flex items-center gap-2 text-lg font-semibold text-teal-deep"><Sparkle size={22} weight="fill" /> Twiggy Genie</p>
        <nav className="flex flex-wrap items-center gap-2" aria-label="Main">
          {nav.map((n) => (
            <button key={n.id} onClick={() => setPage(n.id)}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${page === n.id || (page === "restaurant" && n.id === "home") ? "bg-teal-deep text-white" : "bg-black/5 hover:bg-mint/60 dark:bg-white/10"}`}>
              {n.icon}{n.label}
            </button>
          ))}
          {profile?.profile && (
            <span className="flex items-center gap-1 rounded-full bg-mint px-3 py-1.5 text-sm font-medium text-ink">
              <ShieldCheck size={16} /> {profile.profile.diet} · ₹{profile.profile.budget}
              {profile.profile.allergens.length > 0 && ` · no ${profile.profile.allergens.join(", ")}`}
            </span>
          )}
          <button aria-label="Toggle theme" onClick={() => setDark(!dark)} className="rounded-full p-2 transition hover:bg-black/5">{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
          <button onClick={() => { localStorage.removeItem("genie_token"); localStorage.removeItem("genie_city"); cityRef.current = null; setCityState(null); setToken(null); }} className="text-sm font-medium opacity-70 hover:opacity-100">Log out</button>
        </nav>
      </header>
      {notice && <p role="status" className="mb-4 rounded-2xl bg-mango/70 px-4 py-3 font-medium text-ink">{notice}</p>}

      {page === "home" && (
        <section aria-label="Restaurants">
          <h1 className="text-3xl font-semibold">What are you craving?</h1>
          <div className="flex flex-wrap gap-2 py-4">
            <select aria-label="City" value={city ?? ""} onChange={(e) => setCity(e.target.value)} className="rounded-full border border-black/15 bg-transparent px-4 py-2">
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select aria-label="Cuisine" value={cuisine} onChange={(e) => setCuisine(e.target.value)} className="rounded-full border border-black/15 bg-transparent px-4 py-2">
              {CUISINES.map((c) => <option key={c}>{c}</option>)}
            </select>
            {(["all", "veg", "nonveg", "jain"] as const).map((d) => (
              <button key={d} onClick={() => setDietFilter(d)}
                className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition ${dietFilter === d ? "bg-teal-deep text-white" : "bg-black/5 hover:bg-mint/60 dark:bg-white/10"}`}>
                {d === "all" ? "All food" : d === "nonveg" ? "Non veg" : d}
              </button>
            ))}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); loadRestaurants(); }}>
              <input aria-label="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a dish, like paneer" className="rounded-full border border-black/15 bg-transparent px-4 py-2" />
              <button className="rounded-full bg-mango px-4 py-2 font-semibold text-ink">Search</button>
            </form>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.length === 0 && <p className="opacity-70">No open restaurants match. Try another city or cuisine.</p>}
            {restaurants.map((r) => {
              const from = r.matching_dishes?.length ? Math.min(...r.matching_dishes.map((d) => d.price)) : null;
              return (
                <article key={r.id} className="rounded-3xl bg-white/70 p-3 shadow-sm dark:bg-[#181818]">
                  <button onClick={() => openRestaurant(r)} className="block w-full text-left">
                    <Tile name={r.name} cuisine={r.cuisine} />
                    <p className="pt-3 font-semibold">{r.name}</p>
                    <p className="flex flex-wrap gap-3 pt-1 text-sm opacity-80">
                      <span>{r.cuisine}</span>
                      <span className="flex items-center gap-1"><Star size={14} weight="fill" />{r.rating}</span>
                      <span className="flex items-center gap-1"><Clock size={14} />{r.eta_minutes} min · {r.distance_km} km</span>
                    </p>
                    <p className="pt-1 text-sm">{from ? `Dishes from ₹${from}` : "See the menu"}{r.matching_dishes?.[0] ? ` · Try ${r.matching_dishes[0].name}` : ""}</p>
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {page === "restaurant" && selected && (
        <section aria-label="Restaurant menu">
          <button onClick={() => setPage("home")} className="mb-4 flex items-center gap-1 font-medium text-teal-deep"><ArrowLeft size={18} /> All restaurants</button>
          <Tile name={selected.name} cuisine={selected.cuisine} tall />
          <h1 className="pt-4 text-3xl font-semibold">{selected.name}</h1>
          <p className="flex flex-wrap gap-3 pt-1 opacity-80">
            <span>{selected.cuisine}</span>
            <span className="flex items-center gap-1"><Star size={14} weight="fill" />{selected.rating}</span>
            <span className="flex items-center gap-1"><Clock size={14} />{selected.eta_minutes} min · {selected.distance_km} km</span>
          </p>
          <div className="flex flex-wrap gap-2 py-4">
            {(["all", "veg", "nonveg", "jain"] as const).map((d) => (
              <button key={d} onClick={() => setDietFilter(d)}
                className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition ${dietFilter === d ? "bg-teal-deep text-white" : "bg-black/5 hover:bg-mint/60 dark:bg-white/10"}`}>
                {d === "all" ? "All food" : d === "nonveg" ? "Non veg" : d}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleMenu.length === 0 && <p className="opacity-70">Loading menu, or nothing matches this filter.</p>}
            {visibleMenu.map((d) => (
              <article key={d.id} className="rounded-3xl bg-white/70 p-3 shadow-sm dark:bg-[#181818]">
                <Tile name={d.name} cuisine={selected.cuisine} />
                <p className="pt-3 font-semibold">{d.name}</p>
                <p className="pt-1 text-sm opacity-80">
                  {d.veg_type}{d.jain_friendly ? " · Jain friendly" : ""} · spice {d.spice_level}/5 · {d.prep_minutes} min · ★ {d.rating}
                </p>
                {d.allergens.length > 0 && <p className="pt-1 text-sm opacity-70">Contains {d.allergens.join(", ")}</p>}
                <div className="flex items-center justify-between pt-3">
                  <span className="font-semibold">₹{d.price}</span>
                  {d.safe_for_user
                    ? <button onClick={() => addToCart(d)} className="flex items-center gap-1 rounded-full bg-teal-deep px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"><Plus size={16} /> Add to cart</button>
                    : <span className="rounded-full bg-red-100 px-3 py-2 text-sm font-medium text-red-800">Blocked for you</span>}
                </div>
                {!d.safe_for_user && d.blocked_reason && <p className="pt-1 text-sm text-red-700">{d.blocked_reason}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {page === "cart" && (
        <section aria-label="Cart" className="mx-auto max-w-2xl rounded-3xl bg-white/70 p-6 shadow-sm dark:bg-[#181818]">
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><ShoppingCart size={24} /> Your cart</h1>
          {!cart || cart.items.length === 0 ? (
            <div className="pt-4">
              <p className="opacity-70">Nothing here yet.</p>
              <button onClick={() => setPage("home")} className="mt-3 rounded-full bg-teal-deep px-5 py-2.5 font-semibold text-white">Browse restaurants</button>
            </div>
          ) : (
            <div className="pt-4">
              {cart.items.map((i) => (
                <div key={i.dish_id} className="flex items-center justify-between py-2">
                  <span>{i.name} · ₹{i.price}</span>
                  <span className="flex items-center gap-2">
                    <button aria-label={`Remove one ${i.name}`} onClick={() => setQty(i, i.quantity - 1)} className="rounded-full bg-black/5 p-1.5 dark:bg-white/10"><Minus size={14} /></button>
                    <span className="w-6 text-center font-semibold">{i.quantity}</span>
                    <button aria-label={`Add one ${i.name}`} onClick={() => setQty(i, i.quantity + 1)} className="rounded-full bg-black/5 p-1.5 dark:bg-white/10"><Plus size={14} /></button>
                    <span className="w-16 text-right font-semibold">₹{i.line_total}</span>
                  </span>
                </div>
              ))}
              <p className="flex justify-between border-t border-black/10 pt-3 text-lg font-semibold"><span>Total</span><span>₹{cart.total}</span></p>
              {cart.over_budget && <p className="pt-1 font-medium text-red-700">Over your ₹{cart.budget} budget. You will be asked again before ordering.</p>}
              <button onClick={async () => { const { data } = await api("/api/cart", { method: "DELETE" }); setCart(data); setPreview(null); setNotice("Cart cleared."); }}
                className="mt-3 rounded-full border border-red-300 px-4 py-2 text-sm font-semibold text-red-700">Clear cart</button>
              {!preview
                ? <button onClick={doPreview} className="mt-4 w-full rounded-full bg-teal-deep px-6 py-3 font-semibold text-white transition hover:opacity-90">Preview order</button>
                : (
                  <div className="mt-4 rounded-2xl bg-mint/60 p-4 text-ink dark:bg-[#272727] dark:text-white">
                    <p className="font-semibold">Confirm this order · ₹{preview.total}</p>
                    {preview.over_budget && <p className="pt-1 text-red-700">This is over your budget.</p>}
                    {preview.requires_high_value_ack && <p className="pt-1 text-red-700">This is above ₹2000.</p>}
                    <button onClick={placeOrder} className="mt-3 w-full rounded-full bg-mango px-6 py-3 font-semibold text-ink transition hover:opacity-90">Place order · ₹{preview.total}</button>
                  </div>
                )}
            </div>
          )}
        </section>
      )}

      {page === "orders" && (
        <section aria-label="Orders" className="mx-auto max-w-2xl">
          <h1 className="text-2xl font-semibold">Your orders</h1>
          <div className="flex flex-col gap-4 pt-4">
            {orders.length === 0 && <p className="opacity-70">No orders yet. Your placed orders and live status will show here.</p>}
            {orders.map((o) => (
              <article key={o.order_id} className="rounded-3xl bg-white/70 p-5 shadow-sm dark:bg-[#181818]">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{o.restaurant_name}</span>
                  <span className="flex items-center gap-1 rounded-full bg-mango/70 px-3 py-1 text-sm font-semibold text-ink">
                    <CheckCircle size={16} weight="fill" /> {o.status.replaceAll("_", " ")}
                  </span>
                </p>
                {o.items.map((i) => <p key={i.dish_id} className="pt-1 text-sm">{i.quantity} × {i.name} · ₹{i.price * i.quantity}</p>)}
                <p className="pt-2 text-sm opacity-80">Total ₹{o.total} · ETA {o.eta_minutes} min · placed {new Date(o.placed_at).toLocaleTimeString()}</p>
                {(o.status === "PLACED" || o.status === "ACCEPTED") && (
                  <button onClick={() => cancelOrder(o.order_id)} className="mt-3 rounded-full border border-red-300 px-4 py-2 text-sm font-semibold text-red-700">Cancel order</button>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {page === "profile" && (
        <section aria-label="Edit profile" className="mx-auto max-w-xl">
          <h1 className="text-2xl font-semibold">Your food profile</h1>
          <p className="pt-2 text-sm opacity-80">Genie and the guardrails use this on every order, here and over MCP. Changing it re-checks your cart at preview.</p>
          <div className="mt-4 rounded-3xl bg-white/70 p-5 shadow-sm dark:bg-[#181818]">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">City
                <select aria-label="City" value={suCity} onChange={(e) => setSuCity(e.target.value)} className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2">
                  {Object.keys(CITY_COORDS).map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="text-sm">Food type
                <select aria-label="Food type" value={suDiet} onChange={(e) => setSuDiet(e.target.value)} className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2">
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-vegetarian</option>
                </select>
              </label>
              <label className="text-sm">Budget per order (₹)
                <input aria-label="Budget" type="number" min={100} step={50} value={suBudget} onChange={(e) => setSuBudget(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2" />
              </label>
            </div>
            <p className="pt-4 text-sm">Allergies</p>
            <div className="flex flex-wrap gap-2 pt-2">
              {["peanut", "dairy", "gluten", "soy", "egg", "tree_nut", "shellfish"].map((a) => (
                <button key={a} type="button" aria-pressed={suAllergens.includes(a)}
                  onClick={() => setSuAllergens(suAllergens.includes(a) ? suAllergens.filter((x) => x !== a) : [...suAllergens, a])}
                  className={`rounded-full px-3 py-1.5 text-sm transition ${suAllergens.includes(a) ? "bg-teal-deep text-white" : "border border-black/15"}`}>
                  {a.replace("_", " ")}
                </button>
              ))}
            </div>
            <button onClick={saveProfile} className="mt-5 rounded-full bg-teal-deep px-6 py-3 font-semibold text-white transition hover:opacity-90">Save profile</button>
          </div>
        </section>
      )}

      {page === "genie" && (
        <section aria-label="Genie chat" className="mx-auto flex min-h-[75vh] max-w-3xl flex-col rounded-3xl bg-white/70 p-4 shadow-sm dark:bg-[#181818] sm:p-6">
          <h1 className="flex items-center gap-2 pb-4 font-semibold text-teal-deep"><Sparkle size={20} weight="fill" /> Order with Genie</h1>
          <div ref={scrollRef} className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "self-end" : "self-start"}>
                {m.tools && m.tools.length > 0 && (
                  <p className="mb-1 flex flex-wrap gap-1 text-xs opacity-70">
                    {m.tools.map((t, j) => <span key={j} className="flex items-center gap-1 rounded-full bg-black/5 px-2 py-0.5 dark:bg-white/10"><Wrench size={12} />{t}</span>)}
                  </p>
                )}
                <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 leading-6 ${m.role === "user" ? "ml-auto bg-teal-deep text-white" : "bg-mint/60 text-ink dark:bg-[#272727] dark:text-white"}`}>
                  {m.content.replaceAll("**", "") || (busy ? "Genie is thinking…" : "")}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-4">
            {[timeSuggestion(), ...(weatherTip ? [`${weatherTip} Suggest something`] : []), ...SUGGESTIONS].map((s) => (
              <button key={s} onClick={() => send(s)} disabled={busy} className="rounded-full border border-teal-deep/30 px-3 py-1.5 text-sm transition hover:bg-mint/60 disabled:opacity-50">{s}</button>
            ))}
          </div>
          {pendingId && (
            <button onClick={() => send("yes")} disabled={busy} className="mt-3 rounded-full bg-mango px-6 py-3 font-semibold text-ink transition hover:opacity-90 disabled:opacity-50">
              Confirm order{cart ? ` · ₹${cart.total}` : ""}
            </button>
          )}
          <form className="flex gap-2 pt-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <button type="button" aria-label={listening ? "Stop voice input" : "Speak to Genie"} onClick={toggleVoice}
              className={`rounded-full p-3 transition ${listening ? "animate-pulse bg-red-500 text-white" : "bg-mint text-ink hover:opacity-90"}`}>
              <Microphone size={20} weight="fill" />
            </button>
            <input aria-label="Message Genie" value={input} onChange={(e) => setInput(e.target.value)} placeholder={listening ? "Listening… speak now" : "Tell Genie what you want, or tap the mic…"} className="flex-1 rounded-full border border-black/15 bg-transparent px-4 py-3" />
            <button type="button" aria-label="Toggle spoken replies" aria-pressed={speakReplies} onClick={() => setSpeakReplies(!speakReplies)}
              className={`rounded-full p-3 transition ${speakReplies ? "bg-mango text-ink" : "bg-black/5 dark:bg-white/10"}`}>
              <SpeakerHigh size={20} weight="fill" />
            </button>
            <button aria-label="Send" disabled={busy} className="rounded-full bg-teal-deep p-3 text-white transition hover:opacity-90 disabled:opacity-50"><PaperPlaneRight size={20} weight="fill" /></button>
          </form>
        </section>
      )}
    </main>
  );
}
