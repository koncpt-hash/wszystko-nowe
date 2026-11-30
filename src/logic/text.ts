// Porównywanie tekstu bez wielkości liter i polskich znaków (SPEC: Wyszukiwarka, KA-S2).
// „Łochów” → „lochow”. Litera ł nie rozkłada się w Unicode, więc zamieniamy ją osobno.

export function fold(text: string | null | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const collator = new Intl.Collator("pl", { sensitivity: "base", numeric: true });

/** Porządek alfabetyczny z polskimi znakami (Ł po L, Ś po S). */
export function comparePl(a: string, b: string): number {
  return collator.compare(a, b);
}

/** Pierwsza litera wielka: „mazowieckie” → „Mazowieckie” (etykiety filtrów). */
export function capitalize(text: string): string {
  return text ? text[0].toLocaleUpperCase("pl") + text.slice(1) : text;
}
