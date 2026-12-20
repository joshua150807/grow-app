-- Ernährungs-Tool (docs/nutrition/nutrition-tool-plan.md).
-- Additiv: keine bestehenden Tabellen werden verändert.
-- Alle Tabellen sind Backend-only: RLS an, keine Client-Policy, Zugriff nur über /v1 (service_role).
-- Ernährungsdaten sind Gesundheitsdaten: nur für das Tool selbst, nie für Werbung/Tracking.

-- Ziele pro Nutzer (Kalorien, Makros, Wasser) und Richtung für die Kalorienanpassung.
CREATE TABLE public.nutrition_goals (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kcal integer NOT NULL CHECK (kcal BETWEEN 800 AND 8000),
  protein_g integer NOT NULL CHECK (protein_g BETWEEN 0 AND 600),
  carbs_g integer NOT NULL CHECK (carbs_g BETWEEN 0 AND 1200),
  fat_g integer NOT NULL CHECK (fat_g BETWEEN 0 AND 400),
  fiber_g integer NOT NULL CHECK (fiber_g BETWEEN 0 AND 150),
  water_ml integer NOT NULL CHECK (water_ml BETWEEN 0 AND 10000),
  goal_type text NOT NULL DEFAULT 'maintain' CHECK (goal_type IN ('gain', 'maintain', 'lose')),
  adjust_mode text NOT NULL DEFAULT 'suggestion' CHECK (adjust_mode IN ('suggestion', 'manual')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_goals_pkey PRIMARY KEY (user_id)
);

-- Lebensmittel: Grow-Grundliste (owner_id null, source 'grow'), Cache von Open Food Facts
-- (owner_id null, source 'off') und eigene Lebensmittel (owner_id gesetzt, source 'custom').
-- Nährwerte immer pro 100 g.
CREATE TABLE public.nutrition_foods (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('grow', 'off', 'custom')),
  barcode text CHECK (barcode IS NULL OR barcode ~ '^[0-9]{6,14}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
  brand text CHECK (brand IS NULL OR char_length(brand) <= 120),
  image_url text CHECK (image_url IS NULL OR (image_url ~ '^https://' AND char_length(image_url) <= 500)),
  kcal_100g numeric(7,1) NOT NULL CHECK (kcal_100g BETWEEN 0 AND 950),
  protein_100g numeric(6,1) NOT NULL CHECK (protein_100g BETWEEN 0 AND 100),
  carbs_100g numeric(6,1) NOT NULL CHECK (carbs_100g BETWEEN 0 AND 100),
  fat_100g numeric(6,1) NOT NULL CHECK (fat_100g BETWEEN 0 AND 100),
  fiber_100g numeric(6,1) CHECK (fiber_100g IS NULL OR fiber_100g BETWEEN 0 AND 100),
  serving_g numeric(7,1) CHECK (serving_g IS NULL OR serving_g BETWEEN 1 AND 5000),
  serving_label text CHECK (serving_label IS NULL OR char_length(serving_label) <= 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_foods_pkey PRIMARY KEY (id),
  CONSTRAINT nutrition_foods_owner_source_check CHECK ((owner_id IS NULL) = (source <> 'custom'))
);

CREATE UNIQUE INDEX nutrition_foods_off_barcode_key
  ON public.nutrition_foods (barcode) WHERE source = 'off';
CREATE UNIQUE INDEX nutrition_foods_grow_name_key
  ON public.nutrition_foods (lower(name)) WHERE source = 'grow';
CREATE INDEX nutrition_foods_owner_idx ON public.nutrition_foods (owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX nutrition_foods_name_idx ON public.nutrition_foods (lower(name) text_pattern_ops);

-- Tagebuch. Nährwerte als Snapshot, damit sich alte Tage nicht ändern.
-- day ist der lokale Kalendertag des Nutzers (die App schickt ihn mit).
CREATE TABLE public.nutrition_entries (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  meal text NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id uuid REFERENCES public.nutrition_foods(id) ON DELETE SET NULL,
  recipe_id uuid,
  source text NOT NULL CHECK (source IN ('manual', 'food', 'recipe', 'photo', 'plan', 'copy')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
  amount_g numeric(7,1) CHECK (amount_g IS NULL OR amount_g BETWEEN 1 AND 5000),
  kcal numeric(7,1) NOT NULL CHECK (kcal BETWEEN 0 AND 10000),
  protein_g numeric(6,1) NOT NULL CHECK (protein_g BETWEEN 0 AND 1000),
  carbs_g numeric(6,1) NOT NULL CHECK (carbs_g BETWEEN 0 AND 1000),
  fat_g numeric(6,1) NOT NULL CHECK (fat_g BETWEEN 0 AND 1000),
  fiber_g numeric(6,1) NOT NULL DEFAULT 0 CHECK (fiber_g BETWEEN 0 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_entries_pkey PRIMARY KEY (id)
);

CREATE INDEX nutrition_entries_user_day_idx ON public.nutrition_entries (user_id, day);
CREATE INDEX nutrition_entries_user_food_idx ON public.nutrition_entries (user_id, food_id) WHERE food_id IS NOT NULL;

-- Wasser, Gewicht und (freiwillig) Körperfett pro Tag.
CREATE TABLE public.nutrition_day_logs (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  water_ml integer NOT NULL DEFAULT 0 CHECK (water_ml BETWEEN 0 AND 20000),
  weight_kg numeric(5,1) CHECK (weight_kg IS NULL OR weight_kg BETWEEN 25 AND 400),
  body_fat_pct numeric(4,1) CHECK (body_fat_pct IS NULL OR body_fat_pct BETWEEN 2 AND 70),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_day_logs_pkey PRIMARY KEY (user_id, day)
);

CREATE TABLE public.nutrition_favorites (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  food_id uuid NOT NULL REFERENCES public.nutrition_foods(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_favorites_pkey PRIMARY KEY (user_id, food_id)
);

-- "Deine gespeicherten Tage": Einträge eines Tages als Vorlage (Snapshot).
CREATE TABLE public.nutrition_saved_days (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 80),
  kcal integer NOT NULL CHECK (kcal BETWEEN 0 AND 30000),
  protein_g integer NOT NULL CHECK (protein_g BETWEEN 0 AND 3000),
  is_starred boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_saved_days_pkey PRIMARY KEY (id)
);

CREATE INDEX nutrition_saved_days_user_idx ON public.nutrition_saved_days (user_id, created_at DESC);

-- Grow-Rezepte (kuratiert, nicht von Nutzern anlegbar). Nährwerte pro Portion.
CREATE TABLE public.nutrition_recipes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,80}$'),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  image_url text CHECK (image_url IS NULL OR (image_url ~ '^https://' AND char_length(image_url) <= 500)),
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  kcal integer NOT NULL CHECK (kcal BETWEEN 0 AND 5000),
  protein_g integer NOT NULL CHECK (protein_g BETWEEN 0 AND 500),
  carbs_g integer NOT NULL CHECK (carbs_g BETWEEN 0 AND 1000),
  fat_g integer NOT NULL CHECK (fat_g BETWEEN 0 AND 500),
  tags text[] NOT NULL DEFAULT '{}' CHECK (tags <@ ARRAY['high_protein', 'quick', 'vegetarian']::text[]),
  meal_types text[] NOT NULL DEFAULT '{}' CHECK (meal_types <@ ARRAY['breakfast', 'lunch', 'dinner', 'snack']::text[]),
  ingredients jsonb NOT NULL CHECK (jsonb_typeof(ingredients) = 'array'),
  steps jsonb NOT NULL CHECK (jsonb_typeof(steps) = 'array'),
  sort_position integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_recipes_pkey PRIMARY KEY (id),
  CONSTRAINT nutrition_recipes_slug_key UNIQUE (slug)
);

ALTER TABLE public.nutrition_entries
  ADD CONSTRAINT nutrition_entries_recipe_id_fkey
  FOREIGN KEY (recipe_id) REFERENCES public.nutrition_recipes(id) ON DELETE SET NULL;

CREATE TABLE public.nutrition_recipe_bookmarks (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.nutrition_recipes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_recipe_bookmarks_pkey PRIMARY KEY (user_id, recipe_id)
);

-- Ernährungsplaner: geplante Mahlzeiten pro Tag (Rezept oder Freitext).
CREATE TABLE public.nutrition_plan_items (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  meal text NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid REFERENCES public.nutrition_recipes(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
  servings numeric(4,1) NOT NULL DEFAULT 1 CHECK (servings BETWEEN 0.5 AND 10),
  kcal numeric(7,1) NOT NULL CHECK (kcal BETWEEN 0 AND 10000),
  protein_g numeric(6,1) NOT NULL CHECK (protein_g BETWEEN 0 AND 1000),
  carbs_g numeric(6,1) NOT NULL CHECK (carbs_g BETWEEN 0 AND 1000),
  fat_g numeric(6,1) NOT NULL CHECK (fat_g BETWEEN 0 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_plan_items_pkey PRIMARY KEY (id)
);

CREATE INDEX nutrition_plan_items_user_day_idx ON public.nutrition_plan_items (user_id, day);

-- Zähler für die KI-Fotoerkennung (Tageslimit pro Nutzer). Das Foto selbst wird nie gespeichert.
CREATE TABLE public.nutrition_ai_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  photo_count integer NOT NULL DEFAULT 0 CHECK (photo_count >= 0),
  CONSTRAINT nutrition_ai_usage_pkey PRIMARY KEY (user_id, day)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'nutrition_goals', 'nutrition_foods', 'nutrition_entries', 'nutrition_day_logs',
    'nutrition_favorites', 'nutrition_saved_days', 'nutrition_recipes',
    'nutrition_recipe_bookmarks', 'nutrition_plan_items', 'nutrition_ai_usage'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- Grow-Grundliste: gängige Basis-Lebensmittel, Durchschnittswerte pro 100 g.
INSERT INTO public.nutrition_foods
  (source, name, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, serving_g, serving_label)
VALUES
  ('grow', 'Hähnchenbrust (roh)', 110, 24.0, 0.0, 1.5, 0, 150, '1 Stück'),
  ('grow', 'Hähnchenbrust (gebraten)', 150, 30.0, 0.0, 3.0, 0, 130, '1 Stück'),
  ('grow', 'Putenbrust (roh)', 105, 24.0, 0.0, 1.0, 0, 150, '1 Stück'),
  ('grow', 'Rinderhackfleisch (5 % Fett)', 125, 21.0, 0.0, 5.0, 0, 125, '1 Portion'),
  ('grow', 'Rinderhackfleisch (20 % Fett)', 250, 17.0, 0.0, 20.0, 0, 125, '1 Portion'),
  ('grow', 'Rindersteak (roh)', 125, 22.0, 0.0, 4.0, 0, 200, '1 Steak'),
  ('grow', 'Schweinefilet (roh)', 110, 21.0, 0.0, 2.5, 0, 150, '1 Portion'),
  ('grow', 'Lachs (roh)', 200, 20.0, 0.0, 13.0, 0, 125, '1 Filet'),
  ('grow', 'Thunfisch (Dose, im eigenen Saft)', 110, 25.0, 0.0, 1.0, 0, 130, '1 Dose'),
  ('grow', 'Garnelen (roh)', 85, 19.0, 0.5, 1.0, 0, 100, NULL),
  ('grow', 'Ei (Größe M)', 140, 12.5, 0.7, 9.5, 0, 60, '1 Ei'),
  ('grow', 'Eiklar', 50, 11.0, 0.7, 0.2, 0, 33, '1 Eiklar'),
  ('grow', 'Skyr (natur)', 62, 11.0, 4.0, 0.2, 0, 150, '1 Becher'),
  ('grow', 'Magerquark', 67, 12.0, 4.0, 0.3, 0, 250, '1 Becher'),
  ('grow', 'Griechischer Joghurt (10 %)', 120, 5.0, 4.0, 10.0, 0, 150, NULL),
  ('grow', 'Griechischer Joghurt (2 %)', 70, 9.0, 4.0, 2.0, 0, 150, NULL),
  ('grow', 'Naturjoghurt (3,5 %)', 64, 3.5, 4.5, 3.5, 0, 150, NULL),
  ('grow', 'Hüttenkäse', 98, 12.0, 3.0, 4.3, 0, 200, '1 Becher'),
  ('grow', 'Milch (1,5 %)', 47, 3.4, 4.9, 1.5, 0, 250, '1 Glas'),
  ('grow', 'Milch (3,5 %)', 64, 3.3, 4.8, 3.5, 0, 250, '1 Glas'),
  ('grow', 'Haferdrink', 45, 0.5, 7.0, 1.5, 0.8, 250, '1 Glas'),
  ('grow', 'Mozzarella', 250, 18.0, 1.0, 19.0, 0, 125, '1 Kugel'),
  ('grow', 'Feta', 265, 17.0, 0.5, 21.0, 0, 30, NULL),
  ('grow', 'Gouda', 360, 24.0, 0.0, 29.0, 0, 30, '1 Scheibe'),
  ('grow', 'Parmesan', 400, 33.0, 0.0, 29.0, 0, 10, NULL),
  ('grow', 'Tofu (natur)', 120, 13.0, 1.5, 7.0, 1.0, 100, NULL),
  ('grow', 'Tempeh', 190, 19.0, 9.0, 11.0, 5.0, 100, NULL),
  ('grow', 'Whey Protein (Pulver)', 380, 78.0, 6.0, 5.0, 0, 30, '1 Messlöffel'),
  ('grow', 'Haferflocken (roh)', 370, 13.0, 58.0, 7.0, 10.0, 60, '1 Portion'),
  ('grow', 'Reis (roh)', 350, 7.0, 78.0, 0.6, 1.4, 75, '1 Portion'),
  ('grow', 'Reis (gekocht)', 130, 2.7, 28.0, 0.3, 0.4, 200, '1 Portion'),
  ('grow', 'Basmatireis (gekocht)', 125, 2.8, 27.0, 0.3, 0.4, 200, '1 Portion'),
  ('grow', 'Nudeln (roh)', 355, 12.5, 71.0, 1.5, 3.0, 100, '1 Portion'),
  ('grow', 'Nudeln (gekocht)', 150, 5.5, 30.0, 0.9, 1.8, 220, '1 Portion'),
  ('grow', 'Vollkornnudeln (gekocht)', 140, 6.0, 26.0, 1.0, 4.0, 220, '1 Portion'),
  ('grow', 'Quinoa (gekocht)', 120, 4.4, 21.0, 1.9, 2.8, 150, '1 Portion'),
  ('grow', 'Kartoffeln (gekocht)', 72, 2.0, 15.0, 0.1, 1.8, 250, '1 Portion'),
  ('grow', 'Süßkartoffel (gekocht)', 86, 1.6, 20.0, 0.1, 3.0, 250, '1 Portion'),
  ('grow', 'Vollkornbrot', 220, 8.0, 38.0, 2.0, 7.0, 50, '1 Scheibe'),
  ('grow', 'Toastbrot', 265, 8.0, 48.0, 3.5, 3.0, 25, '1 Scheibe'),
  ('grow', 'Brötchen (Weizen)', 255, 8.5, 50.0, 1.5, 3.0, 60, '1 Brötchen'),
  ('grow', 'Reiswaffel', 385, 8.0, 81.0, 3.0, 3.0, 8, '1 Waffel'),
  ('grow', 'Wrap (Weizen)', 300, 8.5, 50.0, 7.0, 3.0, 60, '1 Wrap'),
  ('grow', 'Linsen (gekocht)', 115, 9.0, 20.0, 0.4, 8.0, 150, NULL),
  ('grow', 'Kichererbsen (gekocht)', 140, 7.5, 19.0, 2.5, 7.5, 150, NULL),
  ('grow', 'Kidneybohnen (gekocht)', 110, 8.0, 15.0, 0.5, 7.0, 150, NULL),
  ('grow', 'Banane', 90, 1.1, 20.0, 0.3, 2.0, 120, '1 Banane'),
  ('grow', 'Apfel', 54, 0.3, 12.0, 0.2, 2.4, 150, '1 Apfel'),
  ('grow', 'Heidelbeeren', 57, 0.7, 12.0, 0.3, 2.4, 100, NULL),
  ('grow', 'Himbeeren', 52, 1.2, 5.0, 0.7, 6.5, 100, NULL),
  ('grow', 'Erdbeeren', 32, 0.7, 5.5, 0.3, 2.0, 150, NULL),
  ('grow', 'Orange', 47, 0.9, 9.0, 0.1, 2.2, 180, '1 Orange'),
  ('grow', 'Mango', 60, 0.8, 13.0, 0.4, 1.6, 200, NULL),
  ('grow', 'Avocado', 160, 2.0, 8.5, 14.7, 6.7, 100, '½ Avocado'),
  ('grow', 'Brokkoli', 34, 2.8, 4.0, 0.4, 2.6, 200, NULL),
  ('grow', 'Zucchini', 17, 1.2, 2.5, 0.3, 1.0, 150, NULL),
  ('grow', 'Paprika (rot)', 31, 1.0, 5.0, 0.3, 2.1, 150, '1 Paprika'),
  ('grow', 'Tomate', 18, 0.9, 2.6, 0.2, 1.2, 100, '1 Tomate'),
  ('grow', 'Gurke', 15, 0.6, 2.2, 0.1, 0.5, 150, NULL),
  ('grow', 'Spinat (frisch)', 23, 2.9, 1.0, 0.4, 2.2, 100, NULL),
  ('grow', 'Rucola', 25, 2.6, 2.0, 0.7, 1.6, 50, NULL),
  ('grow', 'Karotte', 41, 0.9, 7.5, 0.2, 2.8, 80, '1 Karotte'),
  ('grow', 'Champignons', 22, 3.1, 0.5, 0.3, 1.0, 100, NULL),
  ('grow', 'Zwiebel', 40, 1.1, 8.0, 0.1, 1.7, 80, '1 Zwiebel'),
  ('grow', 'Mais (Dose)', 85, 3.0, 15.0, 1.2, 2.5, 140, NULL),
  ('grow', 'Erbsen (TK)', 80, 5.5, 11.0, 0.4, 5.0, 100, NULL),
  ('grow', 'Mandeln', 600, 21.0, 9.0, 52.0, 12.0, 30, '1 Handvoll'),
  ('grow', 'Walnüsse', 680, 15.0, 7.0, 65.0, 6.5, 30, '1 Handvoll'),
  ('grow', 'Cashewkerne', 580, 18.0, 30.0, 44.0, 3.3, 30, '1 Handvoll'),
  ('grow', 'Erdnussbutter', 600, 25.0, 13.0, 50.0, 6.0, 15, '1 EL'),
  ('grow', 'Chiasamen', 490, 17.0, 8.0, 31.0, 34.0, 15, '1 EL'),
  ('grow', 'Leinsamen', 530, 18.0, 2.0, 42.0, 27.0, 10, '1 EL'),
  ('grow', 'Olivenöl', 884, 0.0, 0.0, 100.0, 0, 10, '1 EL'),
  ('grow', 'Butter', 740, 0.7, 0.6, 82.0, 0, 10, NULL),
  ('grow', 'Honig', 305, 0.4, 76.0, 0.0, 0, 20, '1 TL'),
  ('grow', 'Granola', 450, 9.0, 62.0, 17.0, 7.0, 50, '1 Portion'),
  ('grow', 'Dunkle Schokolade (70 %)', 580, 8.0, 34.0, 42.0, 11.0, 20, '2 Stücke'),
  ('grow', 'Proteinriegel', 350, 30.0, 35.0, 10.0, 5.0, 60, '1 Riegel'),
  ('grow', 'Hummus', 240, 7.0, 14.0, 17.0, 6.0, 50, NULL),
  ('grow', 'Orangensaft', 45, 0.7, 10.0, 0.2, 0.2, 250, '1 Glas'),
  ('grow', 'Cola', 42, 0.0, 10.6, 0.0, 0, 330, '1 Dose'),
  ('grow', 'Bier', 43, 0.5, 3.5, 0.0, 0, 500, '1 Flasche'),
  ('grow', 'Pizza Margherita', 250, 10.0, 31.0, 9.0, 2.0, 350, '1 Pizza'),
  ('grow', 'Döner Kebab', 215, 12.0, 20.0, 10.0, 1.5, 400, '1 Döner');

-- Grow-Rezepte (Start-Set). Bilder folgen über die Admin-Pflege; ohne Bild zeigt die App ein Icon.
INSERT INTO public.nutrition_recipes
  (slug, title, description, minutes, kcal, protein_g, carbs_g, fat_g, tags, meal_types, ingredients, steps, sort_position)
VALUES
  ('goldene-chicken-bowl', 'Goldene Chicken Bowl', 'Hähnchen, Quinoa, Avocado und Tomaten mit Joghurt-Dressing.',
    15, 620, 54, 52, 20, ARRAY['high_protein', 'quick'], ARRAY['lunch', 'dinner'],
    '[{"name":"Hähnchenbrust","amount":"180 g"},{"name":"Quinoa (gekocht)","amount":"150 g"},{"name":"Avocado","amount":"50 g"},{"name":"Kirschtomaten","amount":"100 g"},{"name":"Rucola","amount":"30 g"},{"name":"Griechischer Joghurt (2 %)","amount":"50 g"}]',
    '["Hähnchen würzen und in der Pfanne 6–8 Minuten braten.","Quinoa nach Packung kochen oder fertig gekochte nehmen.","Tomaten halbieren, Avocado in Scheiben schneiden.","Joghurt mit Salz, Pfeffer und Zitrone verrühren.","Alles in einer Schüssel anrichten und mit Dressing toppen."]', 10),
  ('protein-pancakes', 'Protein-Pancakes', 'Fluffige Pancakes mit Haferflocken, Whey und Beeren.',
    10, 430, 38, 45, 10, ARRAY['high_protein', 'quick', 'vegetarian'], ARRAY['breakfast'],
    '[{"name":"Haferflocken","amount":"50 g"},{"name":"Whey Protein","amount":"30 g"},{"name":"Ei","amount":"1 Stück"},{"name":"Milch (1,5 %)","amount":"100 ml"},{"name":"Heidelbeeren","amount":"60 g"},{"name":"Banane","amount":"½ Stück"}]',
    '["Haferflocken, Whey, Ei und Milch zu einem Teig mixen.","Kleine Pancakes in einer beschichteten Pfanne von beiden Seiten goldbraun backen.","Mit Beeren und Bananenscheiben servieren."]', 20),
  ('lachs-mit-gemuese', 'Lachs mit Gemüse', 'Ofenlachs mit Brokkoli, Zucchini und Süßkartoffel.',
    20, 680, 46, 55, 28, ARRAY['high_protein'], ARRAY['lunch', 'dinner'],
    '[{"name":"Lachsfilet","amount":"180 g"},{"name":"Süßkartoffel","amount":"250 g"},{"name":"Brokkoli","amount":"150 g"},{"name":"Zucchini","amount":"100 g"},{"name":"Olivenöl","amount":"1 TL"},{"name":"Zitrone","amount":"½ Stück"}]',
    '["Ofen auf 200 °C vorheizen.","Süßkartoffel würfeln, mit Öl mischen und 10 Minuten vorbacken.","Gemüse und Lachs dazugeben, würzen und weitere 12 Minuten backen.","Mit Zitrone beträufeln."]', 30),
  ('overnight-oats-beeren', 'Overnight Oats mit Beeren', 'Am Vorabend vorbereitet, morgens fertig.',
    5, 520, 40, 62, 12, ARRAY['high_protein', 'quick', 'vegetarian'], ARRAY['breakfast'],
    '[{"name":"Haferflocken","amount":"60 g"},{"name":"Skyr (natur)","amount":"200 g"},{"name":"Milch (1,5 %)","amount":"100 ml"},{"name":"Whey Protein","amount":"15 g"},{"name":"Beeren","amount":"100 g"},{"name":"Chiasamen","amount":"10 g"}]',
    '["Haferflocken, Skyr, Milch, Whey und Chiasamen verrühren.","Über Nacht abgedeckt in den Kühlschrank stellen.","Morgens mit Beeren toppen."]', 40),
  ('rindersteak-bowl', 'Rindersteak-Bowl', 'Steak, Quinoa, Salat und Feta.',
    20, 720, 76, 40, 26, ARRAY['high_protein'], ARRAY['lunch', 'dinner'],
    '[{"name":"Rindersteak","amount":"200 g"},{"name":"Quinoa (gekocht)","amount":"100 g"},{"name":"Blattsalat","amount":"100 g"},{"name":"Feta","amount":"30 g"},{"name":"Kirschtomaten","amount":"80 g"}]',
    '["Steak trocken tupfen, salzen und scharf von beiden Seiten 3–4 Minuten braten.","5 Minuten ruhen lassen und in Streifen schneiden.","Salat, Quinoa und Tomaten in die Bowl geben, Steak und Feta darauf."]', 50),
  ('haehnchen-avocado-bowl', 'Hähnchen-Avocado-Bowl', 'Hähnchen, Quinoa, Avocado und Gemüse.',
    15, 700, 75, 45, 24, ARRAY['high_protein', 'quick'], ARRAY['lunch', 'dinner'],
    '[{"name":"Hähnchenbrust","amount":"180 g"},{"name":"Quinoa (gekocht)","amount":"120 g"},{"name":"Avocado","amount":"100 g"},{"name":"Gemüse nach Wahl","amount":"150 g"}]',
    '["Hähnchen in Streifen schneiden und braten.","Gemüse kurz mitbraten.","Mit Quinoa und Avocado anrichten."]', 60),
  ('haehnchen-reis-gemuese', 'Hähnchen, Reis & Gemüse', 'Der Klassiker für Trainingstage.',
    20, 850, 56, 98, 18, ARRAY['high_protein'], ARRAY['lunch', 'dinner'],
    '[{"name":"Hähnchenbrust","amount":"200 g"},{"name":"Reis (roh)","amount":"100 g"},{"name":"Brokkoli","amount":"200 g"},{"name":"Olivenöl","amount":"1 EL"}]',
    '["Reis nach Packung kochen.","Hähnchen würzen und braten.","Brokkoli dämpfen oder mitbraten.","Alles zusammen anrichten."]', 70),
  ('skyr-mit-beeren', 'Skyr mit Beeren', 'Schneller Protein-Snack.',
    3, 300, 35, 30, 4, ARRAY['high_protein', 'quick', 'vegetarian'], ARRAY['snack', 'breakfast'],
    '[{"name":"Skyr (natur)","amount":"300 g"},{"name":"Beeren","amount":"100 g"},{"name":"Granola","amount":"20 g"}]',
    '["Skyr in eine Schüssel geben.","Mit Beeren und Granola toppen."]', 80),
  ('tofu-gemuese-pfanne', 'Tofu-Gemüse-Pfanne', 'Knuspriger Tofu mit buntem Gemüse und Reis.',
    20, 560, 30, 62, 20, ARRAY['vegetarian'], ARRAY['lunch', 'dinner'],
    '[{"name":"Tofu (natur)","amount":"200 g"},{"name":"Reis (gekocht)","amount":"150 g"},{"name":"Paprika","amount":"100 g"},{"name":"Brokkoli","amount":"100 g"},{"name":"Sojasauce","amount":"1 EL"},{"name":"Olivenöl","amount":"1 TL"}]',
    '["Tofu würfeln, trocken tupfen und knusprig braten.","Gemüse dazugeben und 5 Minuten mitbraten.","Mit Sojasauce ablöschen und mit Reis servieren."]', 90),
  ('linsen-curry', 'Linsen-Curry', 'Rote Linsen in Kokos-Tomaten-Sauce.',
    25, 590, 28, 78, 16, ARRAY['vegetarian'], ARRAY['lunch', 'dinner'],
    '[{"name":"Rote Linsen (roh)","amount":"80 g"},{"name":"Gehackte Tomaten","amount":"200 g"},{"name":"Kokosmilch (light)","amount":"100 ml"},{"name":"Zwiebel","amount":"1 Stück"},{"name":"Currypulver","amount":"1 TL"},{"name":"Reis (gekocht)","amount":"100 g"}]',
    '["Zwiebel anschwitzen, Curry kurz mitrösten.","Linsen, Tomaten und Kokosmilch dazugeben.","15 Minuten köcheln lassen, mit Reis servieren."]', 100),
  ('ruehrei-vollkornbrot', 'Rührei auf Vollkornbrot', 'Schnelles Frühstück mit viel Eiweiß.',
    8, 450, 32, 34, 20, ARRAY['high_protein', 'quick', 'vegetarian'], ARRAY['breakfast'],
    '[{"name":"Eier","amount":"3 Stück"},{"name":"Eiklar","amount":"100 g"},{"name":"Vollkornbrot","amount":"1 Scheibe"},{"name":"Tomate","amount":"1 Stück"}]',
    '["Eier und Eiklar verquirlen, würzen.","In der Pfanne bei mittlerer Hitze stocken lassen.","Auf dem Brot mit Tomatenscheiben servieren."]', 110),
  ('thunfisch-wrap', 'Thunfisch-Wrap', 'Proteinreicher Wrap für unterwegs.',
    7, 480, 42, 45, 13, ARRAY['high_protein', 'quick'], ARRAY['lunch', 'snack'],
    '[{"name":"Wrap","amount":"1 Stück"},{"name":"Thunfisch (Dose)","amount":"130 g"},{"name":"Hüttenkäse","amount":"50 g"},{"name":"Mais","amount":"40 g"},{"name":"Salat","amount":"30 g"}]',
    '["Thunfisch abtropfen lassen und mit Hüttenkäse verrühren.","Wrap mit Salat, Mais und Thunfischcreme belegen.","Fest einrollen und halbieren."]', 120);
