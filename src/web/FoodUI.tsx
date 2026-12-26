import type { ReactNode } from "react";
import { ArrowRight, CaretDown, Check, Plus, Sparkle, Star } from "@phosphor-icons/react";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const FOODS: Record<string, string> = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Non-vegetarian" };
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "tree_nut", "shellfish"];
const FILTERS = { all: "All food", veg: "Veg", nonveg: "Non-veg", jain: "Jain" };
export type DietFilter = keyof typeof FILTERS;

export function dietLabel(diet: string) {
  return FOODS[diet] ?? diet;
}

export function Brand() {
  return <span className="brand"><img alt="" src="/genie.svg" width="44" height="44" />Twiggy Genie</span>;
}

export function Rays() {
  return (
    <svg className="rays" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" aria-hidden="true">
      <path d="M6 17Q10 8 10 4M16 23Q25 13 30 11M21 33Q30 30 36 31" />
    </svg>
  );
}

export function Feast() {
  return (
    <div className="feast" aria-hidden="true">
      <div className="orbit" />
      <img src="/images/paneer.webp" alt="" width="1536" height="1024" fetchPriority="high" />
      <Sparkle className="glint first" weight="fill" />
      <Sparkle className="glint second" weight="fill" />
      <Sparkle className="glint third" weight="fill" />
    </div>
  );
}

export function WelcomePanel() {
  return (
    <aside className="welcome-panel evergreen">
      <Brand />
      <div className="pitch">
        <p className="display">You crave it.<br /><em>Genie finds it.</em></p>
        <p>Tell Genie what you’re in the mood for. Find meals that fit your diet, allergies and budget.</p>
      </div>
      <Feast />
    </aside>
  );
}

interface PreferencesProps {
  city: string;
  diet: string;
  budget: number;
  allergens: string[];
  onCity: (city: string) => void;
  onDiet: (diet: string) => void;
  onBudget: (budget: number) => void;
  onAllergens: (allergens: string[]) => void;
}

export function Preferences({ city, diet, budget, allergens, onCity, onDiet, onBudget, onAllergens }: PreferencesProps) {
  return (
    <div className="preferences">
      <div className="preference-fields">
        <label>City
          <span className="field">
            <select aria-label="City" value={city} onChange={(e) => onCity(e.target.value)}>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <CaretDown size={16} />
          </span>
        </label>
        <label>Food type
          <span className="field">
            <select aria-label="Food type" value={diet} onChange={(e) => onDiet(e.target.value)}>
              {Object.entries(FOODS).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
            </select>
            <CaretDown size={16} />
          </span>
        </label>
        <label>Budget per order
          <span className="field"><span className="rupee">₹</span>
            <input aria-label="Budget" type="number" min={100} step={50} value={budget || ""} onChange={(e) => onBudget(Number(e.target.value))} />
          </span>
        </label>
      </div>
      <fieldset>
        <legend>Allergies <span className="muted">(select all that apply)</span></legend>
        <div className="chips">
          {ALLERGENS.map((a) => {
            const active = allergens.includes(a);
            return (
              <button key={a} type="button" className="chip" aria-pressed={active}
                onClick={() => onAllergens(active ? allergens.filter((x) => x !== a) : [...allergens, a])}>
                {active ? <Check size={14} weight="bold" /> : <Plus size={14} />}
                {a.replace("_", " ")}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

export function FoodFilters({ value, onChange }: { value: DietFilter; onChange: (value: DietFilter) => void }) {
  return (
    <div className="chips" role="group" aria-label="Filter menu by diet">
      {(Object.keys(FILTERS) as DietFilter[]).map((d) => (
        <button key={d} className="chip" aria-pressed={value === d} onClick={() => onChange(d)}>
          {(d === "veg" || d === "nonveg") && <span className={`diet-symbol ${d}`} />}{FILTERS[d]}
        </button>
      ))}
    </div>
  );
}

export function Rating({ value }: { value: number }) {
  return <span className="rating"><Star weight="fill" size={15} aria-label="Rating" />{value}</span>;
}

export function EmptyState({ icon, title, children, onBrowse }: {
  icon: ReactNode; title: string; children: ReactNode; onBrowse?: () => void;
}) {
  return (
    <div className="surface empty">
      <span className="medallion">{icon}</span>
      <h2>{title}</h2>
      <p>{children}</p>
      {onBrowse && <button className="btn primary" onClick={onBrowse}>Browse restaurants <ArrowRight size={19} /></button>}
    </div>
  );
}
