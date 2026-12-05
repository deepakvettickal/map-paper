/**
 * Name generators for the gallery: a style name like "Gilded Harbour", and a
 * Reddit-style handle like "FoggyCartographer_482" for people who leave their own
 * name blank. Words lean on maps, paper and cities.
 */
const ADJECTIVES = [
  "Amber", "Ashen", "Cobalt", "Copper", "Dusky", "Faded", "Foggy", "Gilded", "Inky", "Ivory",
  "Lantern", "Midnight", "Misty", "Mossy", "Neon", "Pastel", "Quiet", "Rusty", "Saffron", "Salted",
  "Sepia", "Smoky", "Sunlit", "Tidal", "Velvet", "Wandering", "Woodcut", "Wintry",
];
const PLACES = [
  "Alley", "Archipelago", "Avenue", "Boulevard", "Canal", "Causeway", "Harbour", "Lighthouse",
  "Meridian", "Orchard", "Quay", "Rooftops", "Skyline", "Tramline", "Viaduct", "Waterfront",
];
const PEOPLE = [
  "Cartographer", "Surveyor", "Wanderer", "Flaneur", "Navigator", "Inkwell", "Compass", "Atlas",
  "Pathfinder", "Mapmaker", "Draughtsman", "Stroller", "Ferryman", "Gazetteer",
];

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

export function styleName() {
  return `${pick(ADJECTIVES)} ${pick(PLACES)}`;
}

export function handle() {
  return `${pick(ADJECTIVES)}${pick(PEOPLE)}_${Math.floor(Math.random() * 900 + 100)}`;
}
